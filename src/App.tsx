import React, { useCallback, useEffect, useRef, useState } from 'react';
import { DraggableLensCard } from './components/DraggableLensCard';
import { FpsCounter } from './components/FpsCounter';
import { GlassMediaDock } from './components/GlassMediaDock';
import { GlassNavbar } from './components/GlassNavbar';
import { OpticalInspector } from './components/OpticalInspector';
import { PAGE_HEIGHT_CSS } from './engine/EditorialCanvasBuilder';
import { LiquidGlassEngine } from './engine/LiquidGlassEngine';
import {
  DEFAULT_OPTICAL_PARAMS,
  NAV_SECTIONS,
  NavSectionId,
  OpticalParams,
  STUDIO_TRACKS,
} from './types/glass';

export const App: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [engine, setEngine] = useState<LiquidGlassEngine | null>(null);

  const [params, setParams] = useState<OpticalParams>(DEFAULT_OPTICAL_PARAMS);
  const [activeSection, setActiveSection] = useState<NavSectionId>('overview');
  const activeSectionRef = useRef<NavSectionId>('overview');
  const [isSmallViewport, setIsSmallViewport] = useState<boolean>(() =>
    typeof window === 'undefined' ? false : window.innerWidth < 768,
  );
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(() =>
    typeof window === 'undefined' ? true : window.innerWidth >= 768,
  );
  const [lensResetSignal, setLensResetSignal] = useState(0);

  const [trackIndex, setTrackIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [spatialMode, setSpatialMode] = useState(false);

  const activeTrack = STUDIO_TRACKS[trackIndex];

  useEffect(() => {
    const onResize = () => setIsSmallViewport(window.innerWidth < 768);
    window.addEventListener('resize', onResize, { passive: true });
    window.visualViewport?.addEventListener('resize', onResize, { passive: true });
    return () => {
      window.removeEventListener('resize', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
    };
  }, []);

  // Initialize WebGL2 Liquid Glass Engine once (no periodic React setMetrics re-renders)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const instance = new LiquidGlassEngine(canvas);
    setEngine(instance);
    return () => {
      instance.dispose();
      setEngine(null);
    };
  }, []);

  // Push optical shader uniforms cleanly when inspector sliders change
  useEffect(() => {
    engine?.setOpticalParams(params);
  }, [engine, params]);

  // Push acoustic playback state to engine
  useEffect(() => {
    engine?.setAcousticState({
      isPlaying,
      spatialMode,
      trackPalette: activeTrack.paletteIndex,
      trackDurationSec: activeTrack.durationSec,
    });
  }, [engine, isPlaying, spatialMode, activeTrack.paletteIndex, activeTrack.durationSec]);

  // Scroll-spy guarded by activeSectionRef so React only updates when crossing section thresholds
  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY || 0;
      let next: NavSectionId = 'studio';
      if (y < 520) next = 'overview';
      else if (y < 1420) next = 'artifacts';
      else if (y < 2320) next = 'acoustics';

      if (next !== activeSectionRef.current) {
        activeSectionRef.current = next;
        setActiveSection(next);
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const handleSelectSection = useCallback((id: NavSectionId) => {
    activeSectionRef.current = id;
    setActiveSection(id);
    const target = NAV_SECTIONS.find((s) => s.id === id);
    if (!target) return;
    const maxScroll = Math.max(0, PAGE_HEIGHT_CSS - window.innerHeight);
    window.scrollTo({
      top: Math.min(target.scrollTargetY, maxScroll),
      behavior: 'smooth',
    });
  }, []);

  const handleBrandClick = useCallback(() => {
    activeSectionRef.current = 'overview';
    setActiveSection('overview');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setLensResetSignal((n) => n + 1);
  }, []);

  const handlePrevTrack = useCallback(() => {
    setTrackIndex((i) => (i - 1 + STUDIO_TRACKS.length) % STUDIO_TRACKS.length);
    engine?.setPlayProgress(0);
  }, [engine]);

  const handleNextTrack = useCallback(() => {
    setTrackIndex((i) => (i + 1) % STUDIO_TRACKS.length);
    engine?.setPlayProgress(0);
  }, [engine]);

  const handleScrub = useCallback(
    (nextProgress: number) => {
      engine?.setPlayProgress(nextProgress);
    },
    [engine],
  );

  return (
    <div style={{ position: 'relative', width: '100%' }}>
      {/* Full-viewport fixed WebGL2 canvas */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        style={{
          position: 'fixed',
          inset: 0,
          width: '100%',
          height: '100%',
          display: 'block',
          zIndex: 0,
        }}
      />

      {/* Semantic scrollable document landmarks synced 1:1 with the 3600px offscreen FBO scene */}
      <main
        aria-label="Aether Acoustics Editorial Showcase"
        style={{
          position: 'relative',
          height: PAGE_HEIGHT_CSS,
          zIndex: 1,
          pointerEvents: 'none',
        }}
      >
        <section id="overview" aria-label="Overview — Pure Optical Form" style={{ height: 900 }} />
        <section id="artifacts" aria-label="Artifacts — Sculpted Acoustic Objects" style={{ height: 900 }} />
        <section id="acoustics" aria-label="Acoustics Lab — Harmonic Wavefield" style={{ height: 900 }} />
        <section id="studio" aria-label="Studio Manifesto" style={{ height: 900 }} />
      </main>

      {/* Transparent accessible DOM overlays synced tightly to GLSL shader uniforms */}
      <GlassNavbar
        engine={engine}
        activeSection={activeSection}
        onSelectSection={handleSelectSection}
        onBrandClick={handleBrandClick}
        inspectorOpen={inspectorOpen}
        onToggleInspector={() => setInspectorOpen((o) => !o)}
      />

      <FpsCounter engine={engine} />

      <DraggableLensCard
        engine={engine}
        ior={params.ior}
        resetSignal={lensResetSignal}
        hiddenOnMobileInspector={inspectorOpen && isSmallViewport}
      />

      <OpticalInspector
        engine={engine}
        open={inspectorOpen}
        params={params}
        onChange={setParams}
      />

      <GlassMediaDock
        engine={engine}
        track={activeTrack}
        isPlaying={isPlaying}
        spatialMode={spatialMode}
        onPrev={handlePrevTrack}
        onTogglePlay={() => setIsPlaying((p) => !p)}
        onNext={handleNextTrack}
        onScrub={handleScrub}
        onToggleSpatial={() => setSpatialMode((s) => !s)}
      />
    </div>
  );
};

export default App;
