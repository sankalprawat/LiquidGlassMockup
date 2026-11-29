export interface OpticalParams {
  ior: number;
  bevelWidth: number;
  bevelCurvature: number;
  dispersion: number;
  frost: number;
  sminRadius: number;
}

export const DEFAULT_OPTICAL_PARAMS: OpticalParams = {
  ior: 1.39,
  bevelWidth: 32,
  bevelCurvature: 0.30,
  dispersion: 1.50,
  frost: 0.0,
  sminRadius: 10,
};

export interface RectBox {
  cx: number;
  cy: number;
  halfW: number;
  halfH: number;
}

export interface GlassShapeRegistration {
  id: string;
  getElement: () => HTMLElement | null;
  cornerRadius: 'pill' | 'circle' | number;
  layer: 'primary' | 'inner';
  elevation?: number;
  morphWeight?: number;
  getPressAmount?: () => number;
  getScale?: () => number;
  getOverrideRect?: () => RectBox | null;
}

export type NavSectionId = 'overview' | 'artifacts' | 'acoustics' | 'studio';

export interface NavSection {
  id: NavSectionId;
  label: string;
  scrollTargetY: number;
}

export const NAV_SECTIONS: NavSection[] = [
  { id: 'overview', label: 'Overview', scrollTargetY: 0 },
  { id: 'artifacts', label: 'Artifacts', scrollTargetY: 900 },
  { id: 'acoustics', label: 'Acoustics', scrollTargetY: 1800 },
  { id: 'studio', label: 'Studio', scrollTargetY: 2700 },
];

export interface Track {
  id: string;
  indexLabel: string;
  title: string;
  subtitle: string;
  durationSec: number;
  paletteIndex: number;
}

export const STUDIO_TRACKS: Track[] = [
  {
    id: 'glass-harmonics',
    indexLabel: '01',
    title: 'Glass Harmonics',
    subtitle: 'Binaural Quartz Study · 96 kHz',
    durationSec: 214,
    paletteIndex: 0,
  },
  {
    id: 'anechoic-pulse',
    indexLabel: '02',
    title: 'Anechoic Pulse',
    subtitle: 'Chamber Impulse 04 · 192 kHz',
    durationSec: 186,
    paletteIndex: 1,
  },
  {
    id: 'prism-field',
    indexLabel: '03',
    title: 'Prism Field',
    subtitle: 'Spatial Synthesis · 360° Array',
    durationSec: 248,
    paletteIndex: 2,
  },
];

export interface EngineMetrics {
  fps: number;
  webgl2: boolean;
  navLum: number;
  lensLum: number;
  dockLum: number;
  inspectorLum: number;
}
