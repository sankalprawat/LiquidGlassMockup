import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play, Radio, SkipBack, SkipForward } from 'lucide-react';
import { LiquidGlassEngine } from '../engine/LiquidGlassEngine';
import { Spring1D } from '../physics/spring';
import { Track } from '../types/glass';

interface GlassMediaDockProps {
  engine: LiquidGlassEngine | null;
  track: Track;
  isPlaying: boolean;
  spatialMode: boolean;
  onPrev: () => void;
  onTogglePlay: () => void;
  onNext: () => void;
  onScrub: (nextProgress: number) => void;
  onToggleSpatial: () => void;
}

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
}

export const GlassMediaDock: React.FC<GlassMediaDockProps> = ({
  engine,
  track,
  isPlaying,
  spatialMode,
  onPrev,
  onTogglePlay,
  onNext,
  onScrub,
  onToggleSpatial,
}) => {
  const [vw, setVw] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280,
  );
  const compact = vw < 640;
  const ultraCompact = vw < 380;

  const footerRef = useRef<HTMLElement | null>(null);
  const prevBtnRef = useRef<HTMLButtonElement | null>(null);
  const playBtnRef = useRef<HTMLButtonElement | null>(null);
  const nextBtnRef = useRef<HTMLButtonElement | null>(null);
  const dockCapsuleRef = useRef<HTMLDivElement | null>(null);
  const sliderTrackRef = useRef<HTMLDivElement | null>(null);
  const progressFillRef = useRef<HTMLDivElement | null>(null);
  const timeTextRef = useRef<HTMLDivElement | null>(null);
  const switchRef = useRef<HTMLButtonElement | null>(null);

  const prevPress = useRef(new Spring1D(0, 360, 22));
  const playPress = useRef(new Spring1D(0, 340, 20));
  const nextPress = useRef(new Spring1D(0, 360, 22));
  const scrubPress = useRef(new Spring1D(0, 320, 22));
  const scrubSpring = useRef(new Spring1D(0.24, 340, 28));
  const toggleSpring = useRef(new Spring1D(spatialMode ? 1 : 0, 320, 24));
  const scrubbing = useRef(false);
  const lastSecondRef = useRef(-1);

  useEffect(() => {
    const onResize = () => setVw(window.innerWidth);
    window.addEventListener('resize', onResize, { passive: true });
    window.visualViewport?.addEventListener('resize', onResize, { passive: true });
    return () => {
      window.removeEventListener('resize', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
    };
  }, []);

  useEffect(() => {
    engine?.invalidateLayout();
  }, [engine, compact, ultraCompact, track.id]);

  useEffect(() => {
    toggleSpring.current.target = spatialMode ? 1 : 0;
  }, [spatialMode]);

  useEffect(() => {
    if (!engine) return;

    const unregisterInk = engine.registerInkTarget('dock', footerRef.current);

    const unregPrev = engine.registerShape({
      id: 'dock-prev-orb',
      getElement: () => prevBtnRef.current,
      cornerRadius: 'circle',
      layer: 'primary',
      elevation: 1.05,
      morphWeight: 1.0,
      getPressAmount: () => prevPress.current.value,
      getScale: () => 1.0 - prevPress.current.value * 0.1,
    });

    const unregPlay = engine.registerShape({
      id: 'dock-play-orb',
      getElement: () => playBtnRef.current,
      cornerRadius: 'circle',
      layer: 'primary',
      elevation: 1.15,
      morphWeight: 1.05,
      getPressAmount: () => playPress.current.value,
      getScale: () => 1.0 - playPress.current.value * 0.1,
    });

    const unregNext = engine.registerShape({
      id: 'dock-next-orb',
      getElement: () => nextBtnRef.current,
      cornerRadius: 'circle',
      layer: 'primary',
      elevation: 1.05,
      morphWeight: 1.0,
      getPressAmount: () => nextPress.current.value,
      getScale: () => 1.0 - nextPress.current.value * 0.1,
    });

    const unregCapsule = engine.registerShape({
      id: 'dock-capsule',
      getElement: () => dockCapsuleRef.current,
      cornerRadius: 'pill',
      layer: 'primary',
      elevation: 1.05,
      morphWeight: 1.0,
      getPressAmount: () => scrubPress.current.value * 0.35,
    });

    const unregScrubThumb = engine.registerShape({
      id: 'dock-scrub-thumb',
      getElement: () => sliderTrackRef.current,
      cornerRadius: 'pill',
      layer: 'inner',
      elevation: 1.25,
      getPressAmount: () => scrubPress.current.value,
      getOverrideRect: () => {
        const cached = engine.getCachedRect('dock-scrub-thumb');
        let left = 0;
        let width = 0;
        let cy = 0;
        if (cached) {
          left = cached.cx - cached.halfW;
          width = cached.halfW * 2;
          cy = cached.cy;
        } else {
          const el = sliderTrackRef.current;
          if (!el) return null;
          const r = el.getBoundingClientRect();
          left = r.left;
          width = r.width;
          cy = r.top + r.height * 0.5;
        }
        if (width <= 1) return null;
        const p = Math.min(Math.max(scrubSpring.current.value, 0), 1);
        const press = scrubPress.current.value;
        const halfW = (compact ? 10 : 13) + press * 4;
        const halfH = (compact ? 8 : 9) + press * 2;
        return {
          cx: left + halfW + p * Math.max(0, width - halfW * 2),
          cy,
          halfW,
          halfH,
        };
      },
    });

    const unregToggleBead = engine.registerShape({
      id: 'dock-toggle-bead',
      getElement: () => switchRef.current,
      cornerRadius: 'pill',
      layer: 'inner',
      elevation: 1.2,
      getPressAmount: () => toggleSpring.current.velocity * 0.04,
      getOverrideRect: () => {
        const cached = engine.getCachedRect('dock-toggle-bead');
        let left = 0;
        let width = 0;
        let cy = 0;
        if (cached) {
          left = cached.cx - cached.halfW;
          width = cached.halfW * 2;
          cy = cached.cy;
        } else {
          const el = switchRef.current;
          if (!el) return null;
          const r = el.getBoundingClientRect();
          left = r.left;
          width = r.width;
          cy = r.top + r.height * 0.5;
        }
        if (width <= 1) return null;
        const t = Math.min(Math.max(toggleSpring.current.value, 0), 1);
        const stretch = Math.min(Math.abs(toggleSpring.current.velocity) * 0.6, 5);
        const halfW = 11 + stretch;
        const halfH = 10 - Math.min(stretch * 0.25, 1.5);
        return {
          cx: left + 13 + t * Math.max(0, width - 26),
          cy,
          halfW,
          halfH,
        };
      },
    });

    const removeHook = engine.addFrameHook((dt) => {
      const liveProgress = engine.getPlayProgress();
      scrubSpring.current.target = liveProgress;

      prevPress.current.step(dt);
      playPress.current.step(dt);
      nextPress.current.step(dt);
      scrubPress.current.step(dt);
      scrubSpring.current.step(dt);
      toggleSpring.current.step(dt);

      if (prevBtnRef.current) {
        prevBtnRef.current.style.transform = `scale(${(1 - prevPress.current.value * 0.1).toFixed(4)})`;
      }
      if (playBtnRef.current) {
        playBtnRef.current.style.transform = `scale(${(1 - playPress.current.value * 0.1).toFixed(4)})`;
      }
      if (nextBtnRef.current) {
        nextBtnRef.current.style.transform = `scale(${(1 - nextPress.current.value * 0.1).toFixed(4)})`;
      }
      if (progressFillRef.current) {
        progressFillRef.current.style.width = `${(liveProgress * 100).toFixed(2)}%`;
      }

      const sec = Math.floor(liveProgress * track.durationSec);
      if (sec !== lastSecondRef.current) {
        lastSecondRef.current = sec;
        if (timeTextRef.current) {
          timeTextRef.current.textContent = `${formatTime(sec)} / ${formatTime(track.durationSec)}`;
        }
        if (sliderTrackRef.current) {
          sliderTrackRef.current.setAttribute('aria-valuenow', String(Math.round(liveProgress * 100)));
        }
      }
    });

    return () => {
      unregisterInk();
      unregPrev();
      unregPlay();
      unregNext();
      unregCapsule();
      unregScrubThumb();
      unregToggleBead();
      removeHook();
    };
  }, [engine, track.durationSec, compact]);

  const computeScrubFromClientX = (clientX: number) => {
    const el = sliderTrackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const next = Math.min(Math.max((clientX - rect.left) / Math.max(rect.width, 1), 0), 1);
    onScrub(next);
  };

  const orbSize = ultraCompact ? 32 : compact ? 36 : 42;
  const playOrbSize = ultraCompact ? 38 : compact ? 42 : 50;

  return (
    <footer
      ref={footerRef}
      aria-label="Acoustic Media Dock"
      className="glass-overlay-layer"
      style={{
        position: 'fixed',
        bottom: `calc(env(safe-area-inset-bottom, 0px) + ${compact ? 10 : 20}px)`,
        left: 0,
        right: 0,
        zIndex: 30,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: ultraCompact ? 5 : compact ? 6 : 10,
        padding: compact ? '0 8px' : '0 18px',
        pointerEvents: 'none',
        color: 'var(--ink-dock)',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: ultraCompact ? 3 : compact ? 4 : 8,
          pointerEvents: 'auto',
          flexShrink: 0,
        }}
      >
        <button
          ref={prevBtnRef}
          type="button"
          aria-label="Previous acoustic study"
          onClick={onPrev}
          onPointerDown={() => (prevPress.current.target = 1)}
          onPointerUp={() => (prevPress.current.target = 0)}
          onPointerLeave={() => (prevPress.current.target = 0)}
          style={{
            width: orbSize,
            height: orbSize,
            borderRadius: 999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <SkipBack size={compact ? 13 : 16} strokeWidth={2.1} />
        </button>

        <button
          ref={playBtnRef}
          type="button"
          aria-label={isPlaying ? 'Pause playback' : 'Play playback'}
          aria-pressed={isPlaying}
          onClick={onTogglePlay}
          onPointerDown={() => (playPress.current.target = 1)}
          onPointerUp={() => (playPress.current.target = 0)}
          onPointerLeave={() => (playPress.current.target = 0)}
          style={{
            width: playOrbSize,
            height: playOrbSize,
            borderRadius: 999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {isPlaying ? (
            <Pause size={compact ? 15 : 19} strokeWidth={2.2} />
          ) : (
            <Play size={compact ? 15 : 19} strokeWidth={2.2} style={{ marginLeft: 2 }} />
          )}
        </button>

        <button
          ref={nextBtnRef}
          type="button"
          aria-label="Next acoustic study"
          onClick={onNext}
          onPointerDown={() => (nextPress.current.target = 1)}
          onPointerUp={() => (nextPress.current.target = 0)}
          onPointerLeave={() => (nextPress.current.target = 0)}
          style={{
            width: orbSize,
            height: orbSize,
            borderRadius: 999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <SkipForward size={compact ? 13 : 16} strokeWidth={2.1} />
        </button>
      </div>

      <div
        ref={dockCapsuleRef}
        style={{
          pointerEvents: 'auto',
          height: compact ? 46 : 56,
          padding: ultraCompact ? '0 10px' : compact ? '0 12px' : '0 22px',
          borderRadius: 999,
          display: 'flex',
          alignItems: 'center',
          gap: ultraCompact ? 8 : compact ? 10 : 18,
          minWidth: compact ? 0 : 280,
          flex: compact ? '1 1 auto' : '0 1 auto',
          maxWidth: compact ? 'calc(100vw - 134px)' : 'min(540px, 68vw)',
        }}
      >
        {/* Track title & time */}
        <div
          style={{
            minWidth: ultraCompact ? 56 : compact ? 68 : 118,
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              fontSize: compact ? 11 : 12.5,
              fontWeight: 600,
              letterSpacing: '-0.01em',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {track.indexLabel} · {track.title}
          </div>
          <div
            ref={timeTextRef}
            className="tabular-nums"
            style={{
              fontSize: compact ? 9.5 : 10.5,
              fontFamily: 'var(--font-mono)',
              color: 'var(--ink-dock-muted)',
              whiteSpace: 'nowrap',
            }}
          >
            0:51 / {formatTime(track.durationSec)}
          </div>
        </div>

        {/* Liquid Glass Scrubbing Slider */}
        <div
          ref={sliderTrackRef}
          role="slider"
          tabIndex={0}
          aria-label="Track playback scrubber"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={24}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            scrubbing.current = true;
            scrubPress.current.target = 1;
            computeScrubFromClientX(e.clientX);
          }}
          onPointerMove={(e) => {
            if (!scrubbing.current) return;
            computeScrubFromClientX(e.clientX);
          }}
          onPointerUp={() => {
            scrubbing.current = false;
            scrubPress.current.target = 0;
          }}
          onPointerCancel={() => {
            scrubbing.current = false;
            scrubPress.current.target = 0;
          }}
          onKeyDown={(e) => {
            const cur = engine?.getPlayProgress() ?? 0;
            if (e.key === 'ArrowRight') onScrub(Math.min(1, cur + 0.05));
            else if (e.key === 'ArrowLeft') onScrub(Math.max(0, cur - 0.05));
          }}
          style={{
            flex: 1,
            minWidth: ultraCompact ? 34 : compact ? 42 : 96,
            height: 24,
            display: 'flex',
            alignItems: 'center',
            cursor: 'ew-resize',
            touchAction: 'none',
            position: 'relative',
          }}
        >
          <div
            style={{
              width: '100%',
              height: 2,
              borderRadius: 1,
              background: 'currentColor',
              opacity: 0.25,
            }}
          />
          <div
            ref={progressFillRef}
            style={{
              position: 'absolute',
              left: 0,
              width: '24%',
              height: 2,
              borderRadius: 1,
              background: 'currentColor',
              opacity: 0.72,
            }}
          />
        </div>

        {/* Spatial Mode Toggle Switch */}
        <div style={{ display: 'flex', alignItems: 'center', gap: compact ? 4 : 8, flexShrink: 0 }}>
          {!compact && (
            <Radio
              size={14}
              strokeWidth={2.1}
              style={{ opacity: spatialMode ? 1 : 0.45, transition: 'opacity 180ms ease' }}
            />
          )}
          <button
            ref={switchRef}
            type="button"
            role="switch"
            aria-checked={spatialMode}
            aria-label="Toggle 360 degree spatial acoustic field"
            onClick={onToggleSpatial}
            style={{
              width: 48,
              height: 26,
              borderRadius: 999,
              border: '1px solid currentColor',
              borderColor: 'var(--ink-dock-muted)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <span
              style={{
                fontSize: 9.5,
                fontFamily: 'var(--font-mono)',
                fontWeight: 500,
                letterSpacing: '0.04em',
                opacity: 0.75,
                paddingLeft: spatialMode ? 0 : 18,
                paddingRight: spatialMode ? 18 : 0,
              }}
            >
              {spatialMode ? '360' : '2D'}
            </span>
          </button>
        </div>
      </div>
    </footer>
  );
};
