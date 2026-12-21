import { useEffect, useRef, useState } from 'react';
import { SimulationManager, type SimulationSnapshot } from '../engine/simulationManager';

export function useSimulation() {
  const managerRef = useRef<SimulationManager | null>(null);
  if (!managerRef.current) {
    managerRef.current = new SimulationManager();
  }
  const manager = managerRef.current;

  const [snapshot, setSnapshot] = useState<SimulationSnapshot>(() => manager.getSnapshot());

  useEffect(() => {
    const unsubscribe = manager.subscribe(() => {
      setSnapshot(manager.getSnapshot());
    });

    let rafId = 0;
    let lastTime = performance.now();
    let uiAccum = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;

      manager.step(dt);

      // Update React UI snapshots at ~6 Hz to avoid 60Hz React re-renders while canvas stays 60fps
      uiAccum += dt;
      if (uiAccum >= 0.16 && manager.running) {
        uiAccum = 0;
        setSnapshot(manager.getSnapshot());
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      unsubscribe();
    };
  }, [manager]);

  return { manager, snapshot };
}
