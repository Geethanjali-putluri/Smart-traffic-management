import { useEffect, useRef, useState } from 'react';
import { Bot, Send, User } from 'lucide-react';
import { answerWithRuleBasedEngine, buildContextPromptSummary } from '../engine/assistantEngine';
import type { SimulationSnapshot } from '../engine/simulationManager';

interface AssistantViewProps {
  snapshot: SimulationSnapshot;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  source?: 'gemini' | 'rule_based';
  timestamp: string;
}

const SUGGESTED_QUESTIONS = [
  'Which road currently has the highest traffic density?',
  'Which road has the longest waiting time?',
  'How many vehicles are currently waiting?',
  'Is an emergency vehicle active?',
  'Which intersection is congested?',
  'What is the current signal status?',
  'What action did the traffic controller take?',
];

export function AssistantView({ snapshot }: AssistantViewProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'I read live telemetry directly from the running traffic simulation. Ask about road density, waiting times, active signals, controller decisions, emergencies, or incidents.',
      source: 'rule_based',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [geminiAvailable, setGeminiAvailable] = useState<boolean | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    fetch('/api/assistant/status')
      .then((res) => (res.ok ? res.json() : { geminiConfigured: false }))
      .then((data) => setGeminiAvailable(Boolean(data?.geminiConfigured)))
      .catch(() => setGeminiAvailable(false));
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, loading]);

  const askQuestion = async (questionText: string) => {
    const q = questionText.trim();
    if (!q || loading) return;

    const nowLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: 'user', text: q, timestamp: nowLabel },
    ]);
    setInput('');
    setLoading(true);

    const ctxObj = {
      activeIntersection: snapshot.activeIntersection,
      allIntersections: snapshot.intersections,
      corridor: snapshot.corridor,
      running: snapshot.running,
    };
    const contextSummary = buildContextPromptSummary(ctxObj);

    try {
      const res = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: q, context: contextSummary }),
      });

      if (res.ok) {
        const data = await res.json();
        if (data?.answer) {
          setMessages((prev) => [
            ...prev,
            {
              id: `a-${Date.now()}`,
              role: 'assistant',
              text: String(data.answer).replace(/\*\*/g, ''),
              source: 'gemini',
              timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            },
          ]);
          setGeminiAvailable(true);
          setLoading(false);
          return;
        }
      }
    } catch {
      // Fall through cleanly to local rule-based engine
    }

    const ruleAnswer = answerWithRuleBasedEngine(q, ctxObj);
    setMessages((prev) => [
      ...prev,
      {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: ruleAnswer.replace(/\*\*/g, ''),
        source: 'rule_based',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
    setLoading(false);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <div className="lg:col-span-8 rounded-xl border border-[#1e2640] bg-[#101423] flex flex-col h-[580px]">
        <div className="px-5 py-3.5 border-b border-[#1e2640] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Bot className="h-4 w-4 text-violet-400" />
            <div>
              <h2 className="text-sm font-semibold text-slate-100">AI Traffic Assistant</h2>
              <p className="text-[11px] text-slate-400">
                Grounded in live state of {snapshot.activeIntersection.name} ({snapshot.activeIntersection.id})
              </p>
            </div>
          </div>
          <span className="text-[11px] font-medium text-slate-400">
            {geminiAvailable === null
              ? 'Checking engine…'
              : geminiAvailable
              ? 'Gemini API connected'
              : 'Local Rule-Based Engine'}
          </span>
        </div>

        <div ref={scrollRef} className="flex-1 overflow-y-auto p-5 space-y-4">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex items-start gap-3 ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              {m.role === 'assistant' && (
                <div className="h-7 w-7 rounded-lg bg-violet-500/15 border border-violet-500/30 flex items-center justify-center shrink-0">
                  <Bot className="h-3.5 w-3.5 text-violet-300" />
                </div>
              )}

              <div
                className={`max-w-[82%] rounded-xl px-4 py-2.5 text-xs leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-cyan-500/15 border border-cyan-500/30 text-cyan-50'
                    : 'bg-[#0b0f1b] border border-[#1e2640] text-slate-200'
                }`}
              >
                <p>{m.text}</p>
                <p className="mt-1.5 text-[10px] text-slate-500 font-mono tabular-nums">
                  {m.timestamp}
                  {m.source && (
                    <>
                      <span className="mx-1">·</span>
                      <span>{m.source === 'gemini' ? 'Gemini API' : 'Rule-based engine'}</span>
                    </>
                  )}
                </p>
              </div>

              {m.role === 'user' && (
                <div className="h-7 w-7 rounded-lg bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center shrink-0">
                  <User className="h-3.5 w-3.5 text-cyan-300" />
                </div>
              )}
            </div>
          ))}

          {loading && (
            <div className="text-xs text-slate-400 pl-10">Analyzing live traffic telemetry…</div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void askQuestion(input);
          }}
          className="border-t border-[#1e2640] p-3.5 flex items-center gap-2.5"
        >
          <label htmlFor="assistant-input" className="sr-only">
            Ask a question about live traffic
          </label>
          <input
            id="assistant-input"
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask which road is congested, waiting counts, or signal actions…"
            className="flex-1 rounded-lg border border-[#243050] bg-[#0b0f1b] px-3.5 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="flex items-center gap-1.5 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-45 cursor-pointer"
          >
            <Send className="h-3.5 w-3.5" />
            <span>Ask</span>
          </button>
        </form>
      </div>

      {/* Quick Prompts */}
      <div className="lg:col-span-4 rounded-xl border border-[#1e2640] bg-[#101423] p-5 space-y-3">
        <h3 className="text-sm font-semibold text-slate-100">Suggested Operator Queries</h3>
        <p className="text-xs text-slate-400">
          Every answer pulls directly from current vehicle queues, signal phases, incidents, and corridor states.
        </p>
        <div className="space-y-2 pt-1">
          {SUGGESTED_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => void askQuestion(q)}
              className="w-full text-left rounded-lg border border-[#1e2640] bg-[#0b0f1b] px-3 py-2 text-xs text-slate-300 hover:border-cyan-500/40 hover:text-cyan-200 transition-colors cursor-pointer"
            >
              {q}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
