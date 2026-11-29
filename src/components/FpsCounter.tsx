import React, { useEffect, useRef, useState } from 'react';
import { FpsStats, LiquidGlassEngine } from '../engine/LiquidGlassEngine';

interface FpsCounterProps {
  engine: LiquidGlassEngine | null;
}

export const FpsCounter: React.FC<FpsCounterProps> = ({ engine }) => {
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window === 'undefined' ? true : window.innerWidth >= 860,
  );
  const rootRef = useRef<HTMLDivElement | null>(null);
  const dotRef = useRef<HTMLSpanElement | null>(null);
  const textRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const onResize = () => setIsDesktop(window.innerWidth >= 860);
    window.addEventListener('resize', onResize, { passive: true });
    window.visualViewport?.addEventListener('resize', onResize, { passive: true });
    return () => {
      window.removeEventListener('resize', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
    };
  }, []);

  useEffect(() => {
    if (!engine) return;
    const unregisterInk = engine.registerInkTarget('fps', rootRef.current);
    const handleStats = (stats: FpsStats) => {
      if (textRef.current) {
        textRef.current.textContent = `${stats.fps} FPS · ${stats.frameMs.toFixed(1)}ms · ${stats.passes}P`;
      }
      if (dotRef.current) {
        const color =
          stats.fps >= 90 ? '#10B981' : stats.fps >= 55 ? '#F59E0B' : '#EF4444';
        dotRef.current.style.backgroundColor = color;
      }
    };
    const unregisterFps = engine.addFpsListener(handleStats);
    return () => {
      unregisterInk();
      unregisterFps();
    };
  }, [engine]);

  return (
    <div
      ref={rootRef}
      role="status"
      aria-label="Live WebGL2 Frame Rate Counter"
      className="glass-overlay-layer tabular-nums"
      style={{
        position: 'fixed',
        ...(isDesktop
          ? {
              bottom: 'calc(env(safe-area-inset-bottom, 0px) + 28px)',
              left: 'calc(env(safe-area-inset-left, 0px) + 18px)',
            }
          : {
              top: 'calc(env(safe-area-inset-top, 0px) + 56px)',
              left: 'calc(env(safe-area-inset-left, 0px) + 12px)',
            }),
        zIndex: 29,
        pointerEvents: 'none',
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        fontFamily: 'var(--font-mono)',
        fontSize: isDesktop ? 10.5 : 9.5,
        fontWeight: 500,
        letterSpacing: '0.02em',
        color: 'var(--ink-fps)',
      }}
    >
      <span
        ref={dotRef}
        aria-hidden="true"
        style={{
          width: 6,
          height: 6,
          borderRadius: 999,
          backgroundColor: '#10B981',
          flexShrink: 0,
        }}
      />
      <span ref={textRef}>120 FPS · 8.3ms · 2P</span>
    </div>
  );
};
