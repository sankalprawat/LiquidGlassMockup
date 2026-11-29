import React, { useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { FpsStats, LiquidGlassEngine } from '../engine/LiquidGlassEngine';
import { Spring1D } from '../physics/spring';
import { DEFAULT_OPTICAL_PARAMS, OpticalParams } from '../types/glass';

interface OpticalInspectorProps {
  engine: LiquidGlassEngine | null;
  open: boolean;
  params: OpticalParams;
  onChange: (next: OpticalParams) => void;
}

interface SliderSpec {
  key: keyof OpticalParams;
  label: string;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
}

const SLIDERS: SliderSpec[] = [
  {
    key: 'ior',
    label: 'Index of Refraction (IOR)',
    min: 1.0,
    max: 2.0,
    step: 0.01,
    format: (v) => v.toFixed(2),
  },
  {
    key: 'bevelWidth',
    label: 'Bevel Thickness',
    min: 6,
    max: 52,
    step: 1,
    format: (v) => `${Math.round(v)} px`,
  },
  {
    key: 'bevelCurvature',
    label: 'Bevel Curvature',
    min: 0.3,
    max: 2.4,
    step: 0.05,
    format: (v) => v.toFixed(2),
  },
  {
    key: 'dispersion',
    label: 'Chromatic Dispersion',
    min: 0.0,
    max: 1.5,
    step: 0.02,
    format: (v) => v.toFixed(2),
  },
  {
    key: 'frost',
    label: 'Optical Frost / Blur',
    min: 0.0,
    max: 1.0,
    step: 0.01,
    format: (v) => `${Math.round(v * 100)}%`,
  },
  {
    key: 'sminRadius',
    label: 'Liquid Merge (smin)',
    min: 0,
    max: 64,
    step: 1,
    format: (v) => `${Math.round(v)} px`,
  },
];

export const OpticalInspector: React.FC<OpticalInspectorProps> = ({
  engine,
  open,
  params,
  onChange,
}) => {
  const [compact, setCompact] = useState<boolean>(() =>
    typeof window !== 'undefined' && window.innerWidth < 520,
  );
  const panelRef = useRef<HTMLElement | null>(null);
  const badgeRef = useRef<HTMLDivElement | null>(null);
  const openSpring = useRef(new Spring1D(open ? 1 : 0, 300, 26));
  const panelMetricsRef = useRef({ left: 1134, top: 76, width: 286, height: 349 });

  useEffect(() => {
    const onResize = () => setCompact(window.innerWidth < 520);
    window.addEventListener('resize', onResize, { passive: true });
    window.visualViewport?.addEventListener('resize', onResize, { passive: true });
    return () => {
      window.removeEventListener('resize', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
    };
  }, []);

  useEffect(() => {
    openSpring.current.target = open ? 1 : 0;
    const measure = () => {
      const el = panelRef.current;
      if (!el) return;
      panelMetricsRef.current = {
        left: el.offsetLeft,
        top: el.offsetTop,
        width: el.offsetWidth || 286,
        height: el.offsetHeight || 349,
      };
      engine?.invalidateLayout();
    };
    measure();
    window.addEventListener('resize', measure, { passive: true });
    window.visualViewport?.addEventListener('resize', measure, { passive: true });
    return () => {
      window.removeEventListener('resize', measure);
      window.visualViewport?.removeEventListener('resize', measure);
    };
  }, [engine, open, compact]);

  useEffect(() => {
    if (!engine) return;

    const unregisterInk = engine.registerInkTarget('inspector', panelRef.current);

    const unregisterFps = engine.addFpsListener((stats: FpsStats) => {
      if (badgeRef.current) {
        badgeRef.current.textContent = `${stats.webgl2 ? 'WEBGL2 GLSL3' : 'WEBGL'} · ${stats.fps} FPS`;
      }
    });

    const unregister = engine.registerShape({
      id: 'optical-inspector',
      getElement: () => panelRef.current,
      cornerRadius: 24,
      layer: 'primary',
      elevation: 1.25,
      morphWeight: 1.0,
      getOverrideRect: () => {
        const t = openSpring.current.value;
        if (t <= 0.02) return null;
        const m = panelMetricsRef.current;
        const halfW = m.width * 0.5;
        const halfH = m.height * 0.5;
        const cx = m.left + halfW;
        const cy = m.top + halfH + (1 - t) * -14;
        return {
          cx,
          cy,
          halfW: halfW * (0.94 + 0.06 * t),
          halfH: halfH * t,
        };
      },
    });

    const removeHook = engine.addFrameHook((dt) => {
      const t = openSpring.current.step(dt);
      if (panelRef.current) {
        panelRef.current.style.opacity = Math.min(Math.max((t - 0.15) / 0.85, 0), 1).toFixed(3);
        panelRef.current.style.transform = `translate3d(0, ${((1 - t) * -14).toFixed(2)}px, 0) scale(${(0.94 + 0.06 * t).toFixed(4)})`;
        panelRef.current.style.pointerEvents = open && t > 0.4 ? 'auto' : 'none';
        panelRef.current.style.visibility = t <= 0.02 ? 'hidden' : 'visible';
      }
    });

    return () => {
      unregisterInk();
      unregisterFps();
      unregister();
      removeHook();
    };
  }, [engine, open]);

  return (
    <aside
      ref={panelRef}
      aria-label="Live GPU Optical Inspector"
      aria-hidden={!open}
      className="glass-overlay-layer"
      style={{
        position: 'fixed',
        top: `calc(env(safe-area-inset-top, 0px) + ${compact ? 58 : 76}px)`,
        right: `calc(env(safe-area-inset-right, 0px) + ${compact ? 12 : 20}px)`,
        width: 'min(286px, calc(100vw - 24px))',
        zIndex: 28,
        borderRadius: 24,
        padding: compact ? '16px 16px' : '18px 20px',
        color: 'var(--ink-inspector)',
        transformOrigin: 'top right',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 14,
        }}
      >
        <div>
          <div style={{ fontSize: 13, fontWeight: 700, letterSpacing: '-0.01em' }}>
            Optical Inspector
          </div>
          <div
            ref={badgeRef}
            className="tabular-nums"
            style={{
              marginTop: 2,
              fontSize: 10,
              fontFamily: 'var(--font-mono)',
              color: 'var(--ink-inspector-muted)',
            }}
          >
            WEBGL2 GLSL3 · 120 FPS
          </div>
        </div>

        <button
          type="button"
          onClick={() => onChange({ ...DEFAULT_OPTICAL_PARAMS })}
          aria-label="Reset optical shader parameters"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 5,
            padding: '5px 9px',
            borderRadius: 999,
            border: '1px solid currentColor',
            borderColor: 'var(--ink-inspector-muted)',
            fontSize: 11,
            fontWeight: 500,
          }}
        >
          <RotateCcw size={11} />
          <span>Reset</span>
        </button>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
        {SLIDERS.map((s) => (
          <label
            key={s.key}
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 3,
              fontSize: 11.5,
              fontWeight: 500,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <span>{s.label}</span>
              <span
                className="tabular-nums"
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: 11,
                  color: 'var(--ink-inspector-muted)',
                }}
              >
                {s.format(params[s.key])}
              </span>
            </div>
            <input
              className="optical-slider"
              type="range"
              min={s.min}
              max={s.max}
              step={s.step}
              value={params[s.key]}
              onChange={(e) =>
                onChange({
                  ...params,
                  [s.key]: parseFloat(e.target.value),
                })
              }
            />
          </label>
        ))}
      </div>
    </aside>
  );
};
