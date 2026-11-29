import React, { useEffect, useRef, useState } from 'react';
import { AudioLines, SlidersHorizontal, X } from 'lucide-react';
import { LiquidGlassEngine } from '../engine/LiquidGlassEngine';
import { Spring1D } from '../physics/spring';
import { NAV_SECTIONS, NavSectionId } from '../types/glass';

interface GlassNavbarProps {
  engine: LiquidGlassEngine | null;
  activeSection: NavSectionId;
  onSelectSection: (section: NavSectionId) => void;
  onBrandClick: () => void;
  inspectorOpen: boolean;
  onToggleInspector: () => void;
}

interface CachedNavItemRect {
  cx: number;
  halfW: number;
  halfH: number;
}

export const GlassNavbar: React.FC<GlassNavbarProps> = ({
  engine,
  activeSection,
  onSelectSection,
  onBrandClick,
  inspectorOpen,
  onToggleInspector,
}) => {
  const [vw, setVw] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280,
  );
  const compact = vw < 520;
  const ultraCompact = vw < 380;

  const headerRef = useRef<HTMLElement | null>(null);
  const brandRef = useRef<HTMLButtonElement | null>(null);
  const pillRef = useRef<HTMLElement | null>(null);
  const inspectorOrbRef = useRef<HTMLButtonElement | null>(null);
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const itemRectsRef = useRef<Record<string, CachedNavItemRect>>({});
  const activeSectionRef = useRef<NavSectionId>(activeSection);

  const brandPress = useRef(new Spring1D(0, 340, 22));
  const pillPress = useRef(new Spring1D(0, 320, 24));
  const inspPress = useRef(new Spring1D(0, 340, 22));
  const activeCx = useRef(new Spring1D(0, 290, 24));
  const activeHalfW = useRef(new Spring1D(44, 290, 24));
  const activeHalfH = useRef(18);
  const activeInitialized = useRef(false);

  useEffect(() => {
    const onResize = () => setVw(window.innerWidth);
    window.addEventListener('resize', onResize, { passive: true });
    window.visualViewport?.addEventListener('resize', onResize, { passive: true });
    return () => {
      window.removeEventListener('resize', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
    };
  }, []);

  // Measure and cache all 4 nav item horizontal metrics on mount, resize, or font readiness (never on scroll)
  useEffect(() => {
    const measureAllNavItems = () => {
      for (const sec of NAV_SECTIONS) {
        const btn = itemRefs.current[sec.id];
        if (!btn) continue;
        const rect = btn.getBoundingClientRect();
        if (rect.width <= 1) continue;
        itemRectsRef.current[sec.id] = {
          cx: rect.left + rect.width * 0.5,
          halfW: rect.width * 0.5,
          halfH: rect.height * 0.5,
        };
      }
      const cur = itemRectsRef.current[activeSectionRef.current];
      if (cur) {
        activeHalfH.current = cur.halfH;
        if (!activeInitialized.current) {
          activeCx.current.snap(cur.cx);
          activeHalfW.current.snap(cur.halfW);
          activeInitialized.current = true;
        } else {
          activeCx.current.target = cur.cx;
          activeHalfW.current.target = cur.halfW;
        }
      }
    };

    measureAllNavItems();
    engine?.invalidateLayout();

    let cancelled = false;
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        if (!cancelled) {
          measureAllNavItems();
          engine?.invalidateLayout();
        }
      });
    }

    return () => {
      cancelled = true;
    };
  }, [engine, compact, ultraCompact]);

  // Update active pill spring target on scroll/click using cached rects (zero getBoundingClientRect / zero layout thrash)
  useEffect(() => {
    activeSectionRef.current = activeSection;
    const cached = itemRectsRef.current[activeSection];
    if (!cached) return;
    activeHalfH.current = cached.halfH;
    if (!activeInitialized.current) {
      activeCx.current.snap(cached.cx);
      activeHalfW.current.snap(cached.halfW);
      activeInitialized.current = true;
    } else {
      activeCx.current.target = cached.cx;
      activeHalfW.current.target = cached.halfW;
    }
  }, [activeSection]);

  useEffect(() => {
    if (!engine) return;

    const unregisterInk = engine.registerInkTarget('nav', headerRef.current);

    const unregisterBrand = engine.registerShape({
      id: 'nav-brand-orb',
      getElement: () => brandRef.current,
      cornerRadius: 'circle',
      layer: 'primary',
      elevation: 1.05,
      morphWeight: 1.0,
      getPressAmount: () => brandPress.current.value,
      getScale: () => 1.0 - brandPress.current.value * 0.08,
    });

    const unregisterPill = engine.registerShape({
      id: 'nav-pill',
      getElement: () => pillRef.current,
      cornerRadius: 'pill',
      layer: 'primary',
      elevation: 1.0,
      morphWeight: 1.0,
      getPressAmount: () => pillPress.current.value,
      getScale: () => 1.0 - pillPress.current.value * 0.018,
    });

    const unregisterInspOrb = engine.registerShape({
      id: 'nav-inspector-orb',
      getElement: () => inspectorOrbRef.current,
      cornerRadius: 'circle',
      layer: 'primary',
      elevation: 1.05,
      morphWeight: 1.0,
      getPressAmount: () => inspPress.current.value,
      getScale: () => 1.0 - inspPress.current.value * 0.08,
    });

    const unregisterActiveIndicator = engine.registerShape({
      id: 'nav-active-indicator',
      getElement: () => itemRefs.current[activeSectionRef.current] ?? null,
      cornerRadius: 'pill',
      layer: 'inner',
      elevation: 1.2,
      getPressAmount: () => pillPress.current.value,
      getOverrideRect: () => {
        const cachedPill = engine.getCachedRect('nav-pill');
        const cy = cachedPill ? cachedPill.cy : (compact ? 29 : 41);
        const velStretch = Math.min(Math.abs(activeCx.current.velocity) * 0.012, 16);
        return {
          cx: activeCx.current.value,
          cy,
          halfW: Math.max(16, activeHalfW.current.value + velStretch),
          halfH: Math.max(12, activeHalfH.current - Math.min(velStretch * 0.14, 2.2)),
        };
      },
    });

    const removeHook = engine.addFrameHook((dt) => {
      brandPress.current.step(dt);
      pillPress.current.step(dt);
      inspPress.current.step(dt);
      activeCx.current.step(dt);
      activeHalfW.current.step(dt);

      if (brandRef.current) {
        const s = 1 - brandPress.current.value * 0.08;
        brandRef.current.style.transform = `scale(${s.toFixed(4)})`;
      }
      if (inspectorOrbRef.current) {
        const s = 1 - inspPress.current.value * 0.08;
        inspectorOrbRef.current.style.transform = `scale(${s.toFixed(4)})`;
      }
    });

    return () => {
      unregisterInk();
      unregisterBrand();
      unregisterPill();
      unregisterInspOrb();
      unregisterActiveIndicator();
      removeHook();
    };
  }, [engine, compact]);

  const orbSize = ultraCompact ? 34 : compact ? 38 : 46;

  return (
    <header
      ref={headerRef}
      className="glass-overlay-layer"
      style={{
        position: 'fixed',
        top: `calc(env(safe-area-inset-top, 0px) + ${compact ? 10 : 18}px)`,
        left: 0,
        right: 0,
        zIndex: 30,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: ultraCompact ? 5 : compact ? 8 : 14,
        padding: compact ? '0 8px' : '0 20px',
        pointerEvents: 'none',
        color: 'var(--ink-nav)',
      }}
    >
      <button
        ref={brandRef}
        type="button"
        aria-label="Aether Acoustics Home — Scroll to top and reset lens"
        onClick={onBrandClick}
        onPointerDown={() => (brandPress.current.target = 1)}
        onPointerUp={() => (brandPress.current.target = 0)}
        onPointerLeave={() => (brandPress.current.target = 0)}
        style={{
          pointerEvents: 'auto',
          width: orbSize,
          height: orbSize,
          borderRadius: 999,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        <AudioLines size={ultraCompact ? 14 : compact ? 16 : 18} strokeWidth={2.1} />
      </button>

      <nav
        ref={pillRef}
        aria-label="Primary studio sections"
        style={{
          pointerEvents: 'auto',
          height: orbSize,
          padding: compact ? '3px 4px' : '4px 6px',
          borderRadius: 999,
          display: 'flex',
          alignItems: 'center',
          gap: ultraCompact ? 0 : compact ? 1 : 4,
        }}
      >
        {NAV_SECTIONS.map((sec) => {
          const isActive = sec.id === activeSection;
          return (
            <button
              key={sec.id}
              ref={(el) => {
                itemRefs.current[sec.id] = el;
              }}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              onClick={() => onSelectSection(sec.id)}
              onPointerDown={() => (pillPress.current.target = 1)}
              onPointerUp={() => (pillPress.current.target = 0)}
              onPointerLeave={() => (pillPress.current.target = 0)}
              style={{
                height: ultraCompact ? 28 : compact ? 32 : 36,
                padding: ultraCompact ? '0 7px' : compact ? '0 9px' : '0 16px',
                borderRadius: 999,
                fontSize: ultraCompact ? 11 : compact ? 11.5 : 13,
                fontWeight: 500,
                letterSpacing: '-0.01em',
                color: isActive ? 'var(--ink-nav)' : 'var(--ink-nav-muted)',
                whiteSpace: 'nowrap',
              }}
            >
              {sec.label}
            </button>
          );
        })}
      </nav>

      <button
        ref={inspectorOrbRef}
        type="button"
        aria-label={inspectorOpen ? 'Close Optical Inspector' : 'Open Optical Inspector'}
        aria-expanded={inspectorOpen}
        onClick={onToggleInspector}
        onPointerDown={() => (inspPress.current.target = 1)}
        onPointerUp={() => (inspPress.current.target = 0)}
        onPointerLeave={() => (inspPress.current.target = 0)}
        style={{
          pointerEvents: 'auto',
          width: orbSize,
          height: orbSize,
          borderRadius: 999,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        {inspectorOpen ? (
          <X size={ultraCompact ? 14 : compact ? 15 : 17} strokeWidth={2.1} />
        ) : (
          <SlidersHorizontal size={ultraCompact ? 14 : compact ? 15 : 17} strokeWidth={2.1} />
        )}
      </button>
    </header>
  );
};
