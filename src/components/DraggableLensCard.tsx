import React, { useEffect, useRef, useState } from 'react';
import { Move, RotateCcw } from 'lucide-react';
import { LiquidGlassEngine } from '../engine/LiquidGlassEngine';
import { Spring1D, Spring2D } from '../physics/spring';

interface DraggableLensCardProps {
  engine: LiquidGlassEngine | null;
  ior: number;
  resetSignal: number;
  hiddenOnMobileInspector?: boolean;
}

function getCardDims(): { w: number; h: number } {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  return {
    w: Math.min(310, Math.max(240, vw - 28)),
    h: vw < 480 ? 168 : 196,
  };
}

function getDefaultPos(cardW: number, cardH: number): { x: number; y: number } {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const maxRightClearOfInspector = vw >= 768 ? vw - cardW - 324 : vw - cardW - 14;
  return {
    x: Math.round(Math.min(Math.max(vw * 0.44 - cardW * 0.5, 14), Math.max(14, maxRightClearOfInspector))),
    y: Math.round(Math.min(Math.max(vh * 0.43 - cardH * 0.5, 84), vh - cardH - 96)),
  };
}

export const DraggableLensCard: React.FC<DraggableLensCardProps> = ({
  engine,
  ior,
  resetSignal,
  hiddenOnMobileInspector = false,
}) => {
  const [dims, setDims] = useState(getCardDims);
  const dimsRef = useRef(dims);
  dimsRef.current = dims;
  const hiddenRef = useRef(hiddenOnMobileInspector);
  hiddenRef.current = hiddenOnMobileInspector;

  const cardRef = useRef<HTMLDivElement | null>(null);
  const coordRef = useRef<HTMLSpanElement | null>(null);

  const initial = getDefaultPos(dims.w, dims.h);
  const cardPos = useRef(new Spring2D(initial.x, initial.y, 260, 22));
  const dropletPos = useRef(new Spring2D(initial.x + dims.w * 0.5, initial.y + dims.h * 0.5, 130, 15));
  const pressSpring = useRef(new Spring1D(0, 320, 22));

  const dragState = useRef<{
    active: boolean;
    pointerId: number;
    offsetX: number;
    offsetY: number;
  }>({ active: false, pointerId: -1, offsetX: 0, offsetY: 0 });

  const resetPosition = () => {
    const d = dimsRef.current;
    const def = getDefaultPos(d.w, d.h);
    cardPos.current.setTarget(def.x, def.y);
  };

  useEffect(() => {
    if (resetSignal > 0) {
      resetPosition();
    }
  }, [resetSignal]);

  useEffect(() => {
    const onResize = () => {
      const nextDims = getCardDims();
      setDims(nextDims);
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const clampedX = Math.min(Math.max(cardPos.current.x.target, 12), vw - nextDims.w - 12);
      const clampedY = Math.min(Math.max(cardPos.current.y.target, 64), vh - nextDims.h - 84);
      cardPos.current.setTarget(clampedX, clampedY);
    };
    window.addEventListener('resize', onResize, { passive: true });
    window.visualViewport?.addEventListener('resize', onResize, { passive: true });
    return () => {
      window.removeEventListener('resize', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
    };
  }, []);

  useEffect(() => {
    if (!engine) return;

    const unregisterInk = engine.registerInkTarget('lens', cardRef.current);

    const unregisterCard = engine.registerShape({
      id: 'lens-card',
      getElement: () => cardRef.current,
      cornerRadius: 30,
      layer: 'primary',
      elevation: 1.45,
      morphWeight: 1.2,
      getPressAmount: () => pressSpring.current.value,
      getScale: () => 1.0 - pressSpring.current.value * 0.025,
      getOverrideRect: () => {
        if (hiddenRef.current) return null;
        const d = dimsRef.current;
        return {
          cx: cardPos.current.x.value + d.w * 0.5,
          cy: cardPos.current.y.value + d.h * 0.5,
          halfW: d.w * 0.5,
          halfH: d.h * 0.5,
        };
      },
    });

    const unregisterDroplet = engine.registerShape({
      id: 'lens-droplet',
      getElement: () => cardRef.current,
      cornerRadius: 'circle',
      layer: 'primary',
      elevation: 1.35,
      morphWeight: 1.35,
      getPressAmount: () => pressSpring.current.value * 0.8,
      getOverrideRect: () => {
        if (hiddenRef.current) return null;
        const d = dimsRef.current;
        const cardCx = cardPos.current.x.value + d.w * 0.5;
        const cardCy = cardPos.current.y.value + d.h * 0.5;
        const dx = dropletPos.current.x.value - cardCx;
        const dy = dropletPos.current.y.value - cardCy;
        const dist = Math.hypot(dx, dy);
        const r = Math.min(22, 6 + dist * 0.24);
        return {
          cx: dropletPos.current.x.value,
          cy: dropletPos.current.y.value,
          halfW: r,
          halfH: r,
        };
      },
    });

    let lastCoordText = '';
    const removeHook = engine.addFrameHook((dt) => {
      const d = dimsRef.current;
      const state = cardPos.current.step(dt);
      const cardCx = state.x + d.w * 0.5;
      const cardCy = state.y + d.h * 0.5;

      dropletPos.current.setTarget(
        cardCx - state.vx * 0.045,
        cardCy - state.vy * 0.045,
      );
      dropletPos.current.step(dt);
      const press = pressSpring.current.step(dt);

      if (cardRef.current) {
        const s = 1.0 - press * 0.025;
        cardRef.current.style.transform = `translate3d(${state.x.toFixed(2)}px, ${state.y.toFixed(2)}px, 0) scale(${s.toFixed(4)})`;
        cardRef.current.style.visibility = hiddenRef.current ? 'hidden' : 'visible';
        cardRef.current.style.pointerEvents = hiddenRef.current ? 'none' : 'auto';
      }
      if (coordRef.current) {
        const nextText = `${Math.round(cardCx)}, ${Math.round(cardCy)}`;
        if (nextText !== lastCoordText) {
          lastCoordText = nextText;
          coordRef.current.textContent = nextText;
        }
      }
    });

    return () => {
      unregisterInk();
      unregisterCard();
      unregisterDroplet();
      removeHook();
    };
  }, [engine]);

  useEffect(() => {
    const onWindowMove = (e: PointerEvent) => {
      if (!dragState.current.active || dragState.current.pointerId !== e.pointerId) return;
      const d = dimsRef.current;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const nextX = Math.min(Math.max(e.clientX - dragState.current.offsetX, 12), vw - d.w - 12);
      const nextY = Math.min(Math.max(e.clientY - dragState.current.offsetY, 18), vh - d.h - 18);
      cardPos.current.setTarget(nextX, nextY);
    };

    const onWindowUp = (e: PointerEvent) => {
      if (!dragState.current.active || dragState.current.pointerId !== e.pointerId) return;
      dragState.current.active = false;
      pressSpring.current.target = 0;
    };

    window.addEventListener('pointermove', onWindowMove, { passive: true });
    window.addEventListener('pointerup', onWindowUp, { passive: true });
    window.addEventListener('pointercancel', onWindowUp, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onWindowMove);
      window.removeEventListener('pointerup', onWindowUp);
      window.removeEventListener('pointercancel', onWindowUp);
    };
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer events without active capture
    }
    dragState.current = {
      active: true,
      pointerId: e.pointerId,
      offsetX: e.clientX - cardPos.current.x.value,
      offsetY: e.clientY - cardPos.current.y.value,
    };
    pressSpring.current.target = 1;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragState.current.active || dragState.current.pointerId !== e.pointerId) return;
    const d = dimsRef.current;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const nextX = Math.min(Math.max(e.clientX - dragState.current.offsetX, 12), vw - d.w - 12);
    const nextY = Math.min(Math.max(e.clientY - dragState.current.offsetY, 18), vh - d.h - 18);
    cardPos.current.setTarget(nextX, nextY);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragState.current.pointerId !== e.pointerId) return;
    dragState.current.active = false;
    pressSpring.current.target = 0;
  };

  return (
    <div
      ref={cardRef}
      role="region"
      aria-label="Draggable Liquid Glass Optical Lens"
      aria-hidden={hiddenOnMobileInspector}
      className="glass-overlay-layer"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onDoubleClick={resetPosition}
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: dims.w,
        height: dims.h,
        borderRadius: 30,
        zIndex: 25,
        cursor: 'grab',
        touchAction: 'none',
        userSelect: 'none',
        padding: '18px 20px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        color: 'var(--ink-lens)',
        transformOrigin: 'center center',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 7,
            fontSize: 10.5,
            fontFamily: 'var(--font-mono)',
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
            color: 'var(--ink-lens-muted)',
          }}
        >
          <Move size={12} strokeWidth={2.2} />
          <span>Optical Lens</span>
        </div>

        <button
          type="button"
          onClick={resetPosition}
          aria-label="Reset lens position"
          title="Reset lens position (or double-click)"
          style={{
            width: 26,
            height: 26,
            borderRadius: 999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--ink-lens-muted)',
          }}
        >
          <RotateCcw size={13} strokeWidth={2} />
        </button>
      </div>

      <div>
        <div
          style={{
            fontSize: 16.5,
            fontWeight: 700,
            letterSpacing: '-0.02em',
            lineHeight: 1.2,
          }}
        >
          Drag across type &amp; edges
        </div>
        <div
          style={{
            marginTop: 5,
            fontSize: 12,
            lineHeight: 1.4,
            color: 'var(--ink-lens-muted)',
          }}
        >
          Approach the navbar or dock to observe live <code style={{ fontFamily: 'var(--font-mono)' }}>smin</code> liquid bridging.
        </div>
      </div>

      <div
        className="tabular-nums"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontFamily: 'var(--font-mono)',
          fontSize: 11,
          color: 'var(--ink-lens-muted)',
        }}
      >
        <span>nD {ior.toFixed(2)}</span>
        <span ref={coordRef}>560, 344</span>
      </div>
    </div>
  );
};
