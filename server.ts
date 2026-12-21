import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const hasGeminiKey = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim() !== '' && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY');

const ai = hasGeminiKey
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/assistant/status', (_req, res) => {
    res.json({
      geminiConfigured: Boolean(ai),
      model: ai ? 'gemini-helium' : null,
    });
  });

  app.post('/api/assistant', async (req, res) => {
    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    const context = typeof req.body?.context === 'string' ? req.body.context.trim() : '';

    if (!question) {
      res.status(400).json({ error: 'Question is required.' });
      return;
    }

    if (!ai) {
      res.status(503).json({
        error: 'Gemini API is not configured on this server.',
        fallbackRequired: true,
      });
      return;
    }

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          'You are the SMARTFLOW AI Traffic Control Operations Assistant for Innovision AP 2026. Answer operator questions concisely (2-4 sentences) in plain text without markdown formatting or asterisks, using ONLY the exact live simulation telemetry provided below. Never invent numbers, statistics, or predictions not supported by the context. If a metric is absent, state it clearly.',
        input: `Live simulation snapshot:\n${context}\n\nOperator question: ${question}`,
        generation_config: {
          thinking_level: 'low',
        },
        store: false,
      });

      const answer = interaction.output_text?.trim();
      if (!answer) {
        res.status(502).json({ error: 'Empty response from Gemini API.', fallbackRequired: true });
        return;
      }

      res.json({ answer, source: 'gemini', model: 'gemini-helium' });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Upstream Gemini API error';
      res.status(502).json({ error: message, fallbackRequired: true });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found' });
        return;
      }
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(500).send('Build output missing. Run npm run build.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SMARTFLOW AI server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
