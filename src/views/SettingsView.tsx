import { useState } from 'react';
import { RotateCcw, Save } from 'lucide-react';
import type { SimulationManager, SimulationSnapshot } from '../engine/simulationManager';
import { DEFAULT_CONFIG, DIRECTIONS, DIRECTION_LABELS } from '../engine/types';

interface SettingsViewProps {
  manager: SimulationManager;
  snapshot: SimulationSnapshot;
}

export function SettingsView({ manager, snapshot }: SettingsViewProps) {
  const [savedNote, setSavedNote] = useState(false);

  const flashSaved = () => {
    setSavedNote(true);
    setTimeout(() => setSavedNote(false), 2000);
  };

  const handleResetDefaults = () => {
    manager.updateConfig({
      ...DEFAULT_CONFIG,
      arrivalRates: { ...DEFAULT_CONFIG.arrivalRates },
    });
    flashSaved();
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div className="rounded-xl border border-[#1e2640] bg-[#101423] p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1e2640] pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">System & Simulation Settings</h2>
            <p className="text-xs text-slate-400">
              All changes apply live and persist automatically in browser storage.
            </p>
          </div>
          {savedNote && (
            <span className="text-xs font-medium text-emerald-400">Settings saved</span>
          )}
        </div>

        {/* Signal controller timings */}
        <div className="space-y-4">
          <h3 className="text-xs font-semibold text-slate-300">Signal Timing Intervals</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label htmlFor="set-min-green" className="text-xs text-slate-300 flex justify-between">
                <span>Minimum Green (s)</span>
                <span className="font-mono tabular-nums text-cyan-400">{snapshot.config.minGreen}s</span>
              </label>
              <input
                id="set-min-green"
                type="number"
                min={5}
                max={20}
                value={snapshot.config.minGreen}
                onChange={(e) => manager.updateConfig({ minGreen: Math.max(5, Math.min(20, Number(e.target.value) || 8)) })}
                className="w-full rounded-lg border border-[#243050] bg-[#0b0f1b] px-3 py-2 text-xs font-mono text-slate-100"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="set-max-green" className="text-xs text-slate-300 flex justify-between">
                <span>Maximum Green (s)</span>
                <span className="font-mono tabular-nums text-cyan-400">{snapshot.config.maxGreen}s</span>
              </label>
              <input
                id="set-max-green"
                type="number"
                min={15}
                max={60}
                value={snapshot.config.maxGreen}
                onChange={(e) => manager.updateConfig({ maxGreen: Math.max(15, Math.min(60, Number(e.target.value) || 28)) })}
                className="w-full rounded-lg border border-[#243050] bg-[#0b0f1b] px-3 py-2 text-xs font-mono text-slate-100"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="set-yellow" className="text-xs text-slate-300">Yellow Transition (s)</label>
              <input
                id="set-yellow"
                type="number"
                step={0.5}
                min={1.5}
                max={5}
                value={snapshot.config.yellowDuration}
                onChange={(e) => manager.updateConfig({ yellowDuration: Math.max(1.5, Math.min(5, Number(e.target.value) || 2.5)) })}
                className="w-full rounded-lg border border-[#243050] bg-[#0b0f1b] px-3 py-2 text-xs font-mono text-slate-100"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="set-allred" className="text-xs text-slate-300">All-Red Safety Interval (s)</label>
              <input
                id="set-allred"
                type="number"
                step={0.5}
                min={0.5}
                max={4}
                value={snapshot.config.allRedDuration}
                onChange={(e) => manager.updateConfig({ allRedDuration: Math.max(0.5, Math.min(4, Number(e.target.value) || 1.5)) })}
                className="w-full rounded-lg border border-[#243050] bg-[#0b0f1b] px-3 py-2 text-xs font-mono text-slate-100"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="set-fixed-green" className="text-xs text-slate-300">Fixed-Time Benchmark Green (s)</label>
              <input
                id="set-fixed-green"
                type="number"
                min={8}
                max={35}
                value={snapshot.config.fixedGreenDuration}
                onChange={(e) => manager.updateConfig({ fixedGreenDuration: Math.max(8, Math.min(35, Number(e.target.value) || 15)) })}
                className="w-full rounded-lg border border-[#243050] bg-[#0b0f1b] px-3 py-2 text-xs font-mono text-slate-100"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="set-wait-weight" className="text-xs text-slate-300">Wait-Time Fairness Weight</label>
              <input
                id="set-wait-weight"
                type="number"
                step={0.05}
                min={0.1}
                max={1.0}
                value={snapshot.config.waitWeight}
                onChange={(e) => manager.updateConfig({ waitWeight: Math.max(0.1, Math.min(1, Number(e.target.value) || 0.45)) })}
                className="w-full rounded-lg border border-[#243050] bg-[#0b0f1b] px-3 py-2 text-xs font-mono text-slate-100"
              />
            </div>
          </div>
        </div>

        {/* Default arrival rates */}
        <div className="space-y-3 border-t border-[#1e2640] pt-5">
          <h3 className="text-xs font-semibold text-slate-300">Base Vehicle Arrival Rates (vehicles / min)</h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {DIRECTIONS.map((dir) => (
              <div key={dir} className="space-y-1">
                <label htmlFor={`set-rate-${dir}`} className="text-xs text-slate-400">
                  {DIRECTION_LABELS[dir]}
                </label>
                <input
                  id={`set-rate-${dir}`}
                  type="number"
                  min={0}
                  max={45}
                  value={snapshot.config.arrivalRates[dir]}
                  onChange={(e) =>
                    manager.updateConfig({
                      arrivalRates: {
                        ...snapshot.config.arrivalRates,
                        [dir]: Math.max(0, Math.min(45, Number(e.target.value) || 0)),
                      },
                    })
                  }
                  className="w-full rounded-lg border border-[#243050] bg-[#0b0f1b] px-3 py-2 text-xs font-mono text-slate-100"
                />
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#1e2640] pt-5">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleResetDefaults}
              className="flex items-center gap-1.5 rounded-lg border border-[#243050] bg-[#141a2d] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-[#1b243f] cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Restore Defaults</span>
            </button>
            <button
              type="button"
              onClick={() => manager.reset(true)}
              className="rounded-lg border border-red-500/35 bg-red-500/10 px-3.5 py-2 text-xs font-medium text-red-300 hover:bg-red-500/20 cursor-pointer"
            >
              Reset Simulation History
            </button>
          </div>

          <button
            type="button"
            onClick={flashSaved}
            className="flex items-center gap-1.5 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" />
            <span>Save Configuration</span>
          </button>
        </div>
      </div>
    </div>
  );
}
