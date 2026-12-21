import { useEffect, useState } from 'react';
import { Camera, FileVideo, Info, Upload } from 'lucide-react';

export function VideoMonitoringView() {
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (videoUrl) {
        URL.revokeObjectURL(videoUrl);
      }
    };
  }, [videoUrl]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (videoUrl) {
      URL.revokeObjectURL(videoUrl);
    }
    const url = URL.createObjectURL(file);
    setVideoUrl(url);
    setFileName(file.name);
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 flex items-start gap-2.5 text-xs text-amber-200">
        <Info className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
        <p>
          <strong>Awaiting Model Integration:</strong> Real-time computer vision detection (OpenCV / YOLO) is not yet attached in this browser runtime. Uploading a video lets operators preview camera footage and stage the ingestion pipeline — no fabricated vehicle counts or bounding boxes are displayed. The live four-way simulation continues operating independently.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-8 rounded-xl border border-[#1e2640] bg-[#101423] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Camera className="h-4 w-4 text-cyan-400" />
              <h2 className="text-sm font-semibold text-slate-100">Traffic Camera Feed Preview</h2>
            </div>

            <label className="flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 cursor-pointer">
              <Upload className="h-3.5 w-3.5" />
              <span>Upload Traffic Video</span>
              <input
                type="file"
                accept="video/*"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>
          </div>

          {videoUrl ? (
            <div className="space-y-2">
              <video
                src={videoUrl}
                controls
                muted
                className="w-full rounded-lg border border-[#243050] bg-black max-h-[420px]"
              />
              <p className="text-xs text-slate-400">
                Loaded file: <span className="font-mono text-slate-200">{fileName}</span> · Detection engine: Awaiting OpenCV / YOLO backend
              </p>
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-[#2a3659] bg-[#0b0f1b] py-20 px-6 text-center space-y-3">
              <FileVideo className="h-10 w-10 text-slate-500 mx-auto" />
              <div className="space-y-1">
                <p className="text-sm font-medium text-slate-200">No camera video uploaded</p>
                <p className="text-xs text-slate-400 max-w-md mx-auto">
                  Select an MP4, WebM, or MOV traffic clip to stage the camera feed for future YOLO / OpenCV vehicle detection and classification.
                </p>
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-4 rounded-xl border border-[#1e2640] bg-[#101423] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-100">Planned Detection Pipeline</h3>
          <ul className="divide-y divide-[#1b233a] text-xs">
            {[
              { name: 'OpenCV Frame Ingestion', status: 'Awaiting integration' },
              { name: 'YOLO Object Detection', status: 'Awaiting integration' },
              { name: 'Multi-Lane Vehicle Counting', status: 'Awaiting integration' },
              { name: 'Vehicle Classification', status: 'Awaiting integration' },
              { name: 'Density & Queue Estimation', status: 'Awaiting integration' },
            ].map((stage) => (
              <li key={stage.name} className="py-2.5 flex items-center justify-between gap-2">
                <span className="text-slate-200">{stage.name}</span>
                <span className="text-[11px] text-amber-400">{stage.status}</span>
              </li>
            ))}
          </ul>
          <p className="text-[11px] text-slate-400 leading-relaxed pt-1 border-t border-[#1e2640]">
            Ready to accept JSON telemetry streams matching <code className="font-mono text-cyan-300">RoadMetrics</code> from an external Python/FastAPI inference service.
          </p>
        </div>
      </div>
    </div>
  );
}
