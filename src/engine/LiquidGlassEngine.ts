import * as THREE from 'three';
import {
  DEFAULT_OPTICAL_PARAMS,
  GlassShapeRegistration,
  OpticalParams,
  RectBox,
} from '../types/glass';
import {
  EditorialBands,
  PAGE_HEIGHT_CSS,
  buildEditorialBands,
  estimateSurfaceLuminance,
} from './EditorialCanvasBuilder';
import { FULLSCREEN_VERTEX_SHADER } from './shaders/common.glsl';
import { BACKGROUND_FRAGMENT_SHADER } from './shaders/background.glsl';
import {
  KAWASE_DOWNSAMPLE_FRAGMENT,
  KAWASE_UPSAMPLE_FRAGMENT,
} from './shaders/kawase.glsl';
import { LIQUID_GLASS_FRAGMENT_SHADER } from './shaders/liquidGlass.glsl';

const MAX_SHAPES = 12;
const MAX_INNER = 4;

export type InkZone = 'nav' | 'lens' | 'dock' | 'inspector' | 'fps';

export interface FpsStats {
  fps: number;
  frameMs: number;
  passes: number;
  dpr: number;
  webgl2: boolean;
}

function createRenderTarget(width: number, height: number): THREE.WebGLRenderTarget {
  return new THREE.WebGLRenderTarget(Math.max(1, width), Math.max(1, height), {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    type: THREE.UnsignedByteType,
    depthBuffer: false,
    stencilBuffer: false,
    generateMipmaps: false,
    colorSpace: THREE.NoColorSpace,
  });
}

function createPlaceholderTexture(): THREE.DataTexture {
  const data = new Uint8Array([0, 0, 0, 0]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.needsUpdate = true;
  return tex;
}

export class LiquidGlassEngine {
  private renderer: THREE.WebGLRenderer;
  private quadGeometry: THREE.PlaneGeometry;
  private camera: THREE.OrthographicCamera;
  private scene: THREE.Scene;
  private quadMesh: THREE.Mesh;

  private bgMaterial: THREE.RawShaderMaterial;
  private kawaseDownMaterial: THREE.RawShaderMaterial;
  private kawaseUpMaterial: THREE.RawShaderMaterial;
  private glassMaterial: THREE.RawShaderMaterial;

  // Streamlined 3-pass Dual-Kawase targets (only executed when frost > 0.005)
  private sceneTarget: THREE.WebGLRenderTarget;
  private blurHalf: THREE.WebGLRenderTarget;
  private blurQuarter: THREE.WebGLRenderTarget;
  private blurHalfOut: THREE.WebGLRenderTarget;

  private placeholderTex: THREE.DataTexture;
  private editorialBands: EditorialBands | null = null;

  private widthCss = 1280;
  private heightCss = 800;
  private isMobile = false;
  private isIOS = false;
  private baseDpr = 1;
  private renderScale = 1.0;
  private effectiveDpr = 1;

  private scrollY = 0;
  private lastScrollY = 0;
  private lastFastScrollMs = 0;
  private params: OpticalParams = { ...DEFAULT_OPTICAL_PARAMS };

  // Media / Acoustic visualizer state driven directly in RAF (zero React re-renders)
  private playProgress = 0.24;
  private trackDurationSec = 214;
  private isPlaying = true;
  private spatialMode = false;
  private trackPalette = 0;

  private registrations = new Map<string, GlassShapeRegistration>();
  private cachedRects = new Map<string, RectBox>();
  private layoutDirty = true;

  private inkTargets = new Map<InkZone, HTMLElement>();
  private inkPolarityCache: Record<InkZone, boolean | null> = {
    nav: null,
    lens: null,
    dock: null,
    inspector: null,
    fps: null,
  };

  private frameHooks = new Set<(dt: number, nowSec: number) => void>();
  private fpsListeners = new Set<(stats: FpsStats) => void>();

  private rectsArray: THREE.Vector4[] = Array.from({ length: MAX_SHAPES }, () => new THREE.Vector4());
  private metaArray: THREE.Vector4[] = Array.from({ length: MAX_SHAPES }, () => new THREE.Vector4());
  private innerRectsArray: THREE.Vector4[] = Array.from({ length: MAX_INNER }, () => new THREE.Vector4());
  private innerMetaArray: THREE.Vector4[] = Array.from({ length: MAX_INNER }, () => new THREE.Vector4());

  private rafId: number | null = null;
  private lastTimeMs = performance.now();
  private startTimeMs = performance.now();
  private fpsFrames = 0;
  private fpsAccum = 0;
  private currentFps = 120;
  private avgFrameMs = 8.3;
  private slowFrames = 0;
  private fastFrames = 0;
  private lastScaleAdjustMs = 0;
  private lastFpsEmitMs = 0;
  private resizeRebuildTimer: number | null = null;
  private disposed = false;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    });
    this.renderer.autoClear = false;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.debug.checkShaderErrors = true;
    this.renderer.debug.onShaderError = (gl, program, vertexShader, fragmentShader) => {
      const vLog = gl.getShaderInfoLog(vertexShader) || '';
      const fLog = gl.getShaderInfoLog(fragmentShader) || '';
      const pLog = gl.getProgramInfoLog(program) || '';
      console.error(`[LiquidGlassEngine] GLSL Error | V:${vLog} | F:${fLog} | P:${pLog}`);
    };

    if (!this.renderer.capabilities.isWebGL2) {
      console.error('[LiquidGlassEngine] WebGL2 is required for GLSL ES 3.00 optical shaders.');
    }

    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
    this.isIOS =
      /iPad|iPhone|iPod/.test(ua) ||
      (typeof navigator !== 'undefined' && navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    this.detectViewportCaps();

    this.scrollY = window.scrollY || 0;
    this.lastScrollY = this.scrollY;

    this.renderer.setPixelRatio(this.effectiveDpr);
    this.renderer.setSize(this.widthCss, this.heightCss, false);

    const rw = Math.round(this.widthCss * this.effectiveDpr);
    const rh = Math.round(this.heightCss * this.effectiveDpr);

    this.sceneTarget = createRenderTarget(rw, rh);
    this.blurHalf = createRenderTarget(Math.ceil(rw / 2), Math.ceil(rh / 2));
    this.blurQuarter = createRenderTarget(Math.ceil(rw / 4), Math.ceil(rh / 4));
    this.blurHalfOut = createRenderTarget(Math.ceil(rw / 2), Math.ceil(rh / 2));

    this.placeholderTex = createPlaceholderTexture();

    this.quadGeometry = new THREE.PlaneGeometry(2, 2);
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.scene = new THREE.Scene();

    this.bgMaterial = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: FULLSCREEN_VERTEX_SHADER,
      fragmentShader: BACKGROUND_FRAGMENT_SHADER,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uResolution: { value: new THREE.Vector2(this.widthCss, this.heightCss) },
        uScrollY: { value: this.scrollY },
        uPageHeight: { value: PAGE_HEIGHT_CSS },
        uTime: { value: 0 },
        uPlayProgress: { value: this.playProgress },
        uIsPlaying: { value: 1 },
        uSpatialMode: { value: 0 },
        uTrackPalette: { value: 0 },
        uBand0: { value: this.placeholderTex },
        uBand1: { value: this.placeholderTex },
        uBand2: { value: this.placeholderTex },
        uBand3: { value: this.placeholderTex },
      },
    });

    this.kawaseDownMaterial = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: FULLSCREEN_VERTEX_SHADER,
      fragmentShader: KAWASE_DOWNSAMPLE_FRAGMENT,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uTexture: { value: this.placeholderTex },
        uTexelSize: { value: new THREE.Vector2(1 / rw, 1 / rh) },
        uOffset: { value: 1.0 },
      },
    });

    this.kawaseUpMaterial = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: FULLSCREEN_VERTEX_SHADER,
      fragmentShader: KAWASE_UPSAMPLE_FRAGMENT,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uTexture: { value: this.placeholderTex },
        uTexelSize: { value: new THREE.Vector2(1 / rw, 1 / rh) },
        uOffset: { value: 1.0 },
      },
    });

    this.glassMaterial = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: FULLSCREEN_VERTEX_SHADER,
      fragmentShader: LIQUID_GLASS_FRAGMENT_SHADER,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uSceneTex: { value: this.sceneTarget.texture },
        uBlurTex: { value: this.blurHalfOut.texture },
        uResolution: { value: new THREE.Vector2(this.widthCss, this.heightCss) },
        uDpr: { value: this.effectiveDpr },
        uTime: { value: 0 },
        uIOR: { value: this.params.ior },
        uBevelWidth: { value: this.params.bevelWidth },
        uBevelCurvature: { value: this.params.bevelCurvature },
        uDispersion: { value: this.params.dispersion },
        uFrost: { value: this.params.frost },
        uSminRadius: { value: this.params.sminRadius },
        uUseBlurTex: { value: this.params.frost > 0.005 ? 1.0 : 0.0 },
        uShapeCount: { value: 0 },
        uRects: { value: this.rectsArray },
        uMeta: { value: this.metaArray },
        uInnerCount: { value: 0 },
        uInnerRects: { value: this.innerRectsArray },
        uInnerMeta: { value: this.innerMetaArray },
      },
    });

    this.quadMesh = new THREE.Mesh(this.quadGeometry, this.bgMaterial);
    this.quadMesh.frustumCulled = false;
    this.scene.add(this.quadMesh);

    this.rebuildEditorialTextures();
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        if (!this.disposed) {
          this.rebuildEditorialTextures();
          this.layoutDirty = true;
        }
      });
    }

    window.addEventListener('resize', this.handleResize, { passive: true });
    window.addEventListener('orientationchange', this.handleResize, { passive: true });
    window.visualViewport?.addEventListener('resize', this.handleResize, { passive: true });
    window.addEventListener('scroll', this.handleScroll, { passive: true });

    this.startLoop();
  }

  private detectViewportCaps(): void {
    const docEl = document.documentElement;
    const vv = window.visualViewport;
    const layoutW = docEl ? docEl.clientWidth : window.innerWidth;
    const layoutH = vv ? Math.round(vv.height) : docEl ? docEl.clientHeight : window.innerHeight;
    this.widthCss = Math.max(320, Math.round(layoutW));
    this.heightCss = Math.max(320, Math.round(layoutH));
    this.isMobile =
      window.matchMedia('(pointer: coarse)').matches ||
      Math.min(this.widthCss, this.heightCss) < 640;

    // WebKit/iOS ProMotion cap at 1.5x keeps Apple Metal fragment cost <3ms for locked 120Hz
    const maxDpr = this.isIOS ? 1.5 : this.isMobile ? 1.75 : 2.0;
    this.baseDpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    const minDpr = this.isMobile ? 1.0 : 1.25;
    this.effectiveDpr = Math.max(minDpr, Math.min(this.baseDpr * this.renderScale, this.baseDpr));
  }

  private rebuildEditorialTextures(): void {
    const texDpr = Math.min(this.baseDpr, this.isMobile ? 1.5 : 2.0);
    const nextBands = buildEditorialBands(this.widthCss, texDpr);
    if (this.editorialBands) {
      this.editorialBands.dispose();
    }
    this.editorialBands = nextBands;
    this.bgMaterial.uniforms.uBand0.value = nextBands.textures[0];
    this.bgMaterial.uniforms.uBand1.value = nextBands.textures[1];
    this.bgMaterial.uniforms.uBand2.value = nextBands.textures[2];
    this.bgMaterial.uniforms.uBand3.value = nextBands.textures[3];
  }

  private handleScroll = (): void => {
    this.scrollY = window.scrollY || 0;
  };

  private applyRenderScale(scale: number): void {
    const minDpr = this.isMobile ? 1.0 : 1.25;
    this.renderScale = scale;
    this.effectiveDpr = Math.max(minDpr, Math.min(this.baseDpr * scale, this.baseDpr));

    this.renderer.setPixelRatio(this.effectiveDpr);
    this.renderer.setSize(this.widthCss, this.heightCss, false);

    const rw = Math.round(this.widthCss * this.effectiveDpr);
    const rh = Math.round(this.heightCss * this.effectiveDpr);

    this.sceneTarget.setSize(rw, rh);
    this.blurHalf.setSize(Math.max(1, Math.ceil(rw / 2)), Math.max(1, Math.ceil(rh / 2)));
    this.blurQuarter.setSize(Math.max(1, Math.ceil(rw / 4)), Math.max(1, Math.ceil(rh / 4)));
    this.blurHalfOut.setSize(Math.max(1, Math.ceil(rw / 2)), Math.max(1, Math.ceil(rh / 2)));

    this.glassMaterial.uniforms.uDpr.value = this.effectiveDpr;
  }

  private handleResize = (): void => {
    this.detectViewportCaps();
    this.layoutDirty = true;

    this.applyRenderScale(this.renderScale);

    this.bgMaterial.uniforms.uResolution.value.set(this.widthCss, this.heightCss);
    this.glassMaterial.uniforms.uResolution.value.set(this.widthCss, this.heightCss);

    if (this.resizeRebuildTimer !== null) {
      window.clearTimeout(this.resizeRebuildTimer);
    }
    this.resizeRebuildTimer = window.setTimeout(() => {
      if (!this.disposed) this.rebuildEditorialTextures();
    }, 120);
  };

  public invalidateLayout(): void {
    this.layoutDirty = true;
  }

  public getCachedRect(id: string): RectBox | null {
    return this.cachedRects.get(id) ?? null;
  }

  public registerShape(reg: GlassShapeRegistration): () => void {
    this.registrations.set(reg.id, reg);
    this.layoutDirty = true;
    return () => {
      this.registrations.delete(reg.id);
      this.cachedRects.delete(reg.id);
    };
  }

  /**
   * Registers an isolated `contain: layout style` overlay container for zero-thrash adaptive ink updates
   * (avoiding document-wide `:root` style invalidation during fast scrolling).
   */
  public registerInkTarget(zone: InkZone, el: HTMLElement | null): () => void {
    if (el) {
      this.inkTargets.set(zone, el);
      this.inkPolarityCache[zone] = null; // Force initial ink sync on registration
    }
    return () => {
      this.inkTargets.delete(zone);
      this.inkPolarityCache[zone] = null;
    };
  }

  public addFrameHook(hook: (dt: number, nowSec: number) => void): () => void {
    this.frameHooks.add(hook);
    return () => {
      this.frameHooks.delete(hook);
    };
  }

  public addFpsListener(listener: (stats: FpsStats) => void): () => void {
    this.fpsListeners.add(listener);
    listener({
      fps: this.currentFps,
      frameMs: this.avgFrameMs,
      passes: this.params.frost > 0.005 ? 5 : 2,
      dpr: this.effectiveDpr,
      webgl2: this.renderer.capabilities.isWebGL2,
    });
    return () => {
      this.fpsListeners.delete(listener);
    };
  }

  public setOpticalParams(next: OpticalParams): void {
    this.params = next;
    const u = this.glassMaterial.uniforms;
    u.uIOR.value = next.ior;
    u.uBevelWidth.value = next.bevelWidth;
    u.uBevelCurvature.value = next.bevelCurvature;
    u.uDispersion.value = next.dispersion;
    u.uFrost.value = next.frost;
    u.uSminRadius.value = next.sminRadius;
    u.uUseBlurTex.value = next.frost > 0.005 ? 1.0 : 0.0;
  }

  public setAcousticState(state: {
    isPlaying: boolean;
    spatialMode: boolean;
    trackPalette: number;
    trackDurationSec: number;
  }): void {
    this.isPlaying = state.isPlaying;
    this.spatialMode = state.spatialMode;
    this.trackPalette = state.trackPalette;
    this.trackDurationSec = Math.max(1, state.trackDurationSec);
  }

  public setPlayProgress(progress: number): void {
    this.playProgress = Math.min(Math.max(progress, 0), 1);
  }

  public getPlayProgress(): number {
    return this.playProgress;
  }

  private refreshCachedLayoutIfNeeded(): void {
    if (!this.layoutDirty) return;
    this.layoutDirty = false;

    for (const [id, reg] of this.registrations.entries()) {
      const el = reg.getElement();
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 1 || rect.height <= 1) continue;
      this.cachedRects.set(id, {
        cx: rect.left + rect.width * 0.5,
        cy: rect.top + rect.height * 0.5,
        halfW: rect.width * 0.5,
        halfH: rect.height * 0.5,
      });
    }
  }

  private collectShapeUniforms(): void {
    let primaryIdx = 0;
    let innerIdx = 0;

    for (const [id, reg] of this.registrations.entries()) {
      let cx = 0;
      let cy = 0;
      let halfW = 0;
      let halfH = 0;

      const override = reg.getOverrideRect ? reg.getOverrideRect() : null;
      if (override) {
        cx = override.cx;
        cy = override.cy;
        halfW = override.halfW;
        halfH = override.halfH;
      } else if (reg.getOverrideRect) {
        continue;
      } else {
        const cached = this.cachedRects.get(id);
        if (cached) {
          cx = cached.cx;
          cy = cached.cy;
          halfW = cached.halfW;
          halfH = cached.halfH;
        } else {
          const el = reg.getElement();
          if (!el) continue;
          const rect = el.getBoundingClientRect();
          if (rect.width <= 1 || rect.height <= 1) continue;
          cx = rect.left + rect.width * 0.5;
          cy = rect.top + rect.height * 0.5;
          halfW = rect.width * 0.5;
          halfH = rect.height * 0.5;
          this.cachedRects.set(id, { cx, cy, halfW, halfH });
        }
      }

      if (halfW <= 0.5 || halfH <= 0.5) continue;

      const scale = reg.getScale ? reg.getScale() : 1.0;
      halfW *= scale;
      halfH *= scale;

      let radius = 0;
      if (reg.cornerRadius === 'pill' || reg.cornerRadius === 'circle') {
        radius = Math.min(halfW, halfH);
      } else {
        radius = Math.min(reg.cornerRadius * scale, Math.min(halfW, halfH));
      }

      const press = reg.getPressAmount ? reg.getPressAmount() : 0;

      if (reg.layer === 'primary') {
        if (primaryIdx < MAX_SHAPES) {
          this.rectsArray[primaryIdx].set(cx, cy, halfW, halfH);
          this.metaArray[primaryIdx].set(
            radius,
            press,
            reg.elevation ?? 1.0,
            reg.morphWeight ?? 1.0,
          );
          primaryIdx++;
        }
      } else {
        if (innerIdx < MAX_INNER) {
          this.innerRectsArray[innerIdx].set(cx, cy, halfW, halfH);
          this.innerMetaArray[innerIdx].set(radius, press, reg.elevation ?? 1.0, 0);
          innerIdx++;
        }
      }
    }

    this.glassMaterial.uniforms.uShapeCount.value = primaryIdx;
    this.glassMaterial.uniforms.uInnerCount.value = innerIdx;
  }

  private renderPass(material: THREE.RawShaderMaterial, target: THREE.WebGLRenderTarget | null): void {
    this.quadMesh.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, this.camera);
  }

  private runBlurChain(): void {
    const down = this.kawaseDownMaterial;
    const up = this.kawaseUpMaterial;

    // Streamlined 3-pass Dual-Kawase pyramid: Full -> 1/2 -> 1/4 -> 1/2
    down.uniforms.uTexture.value = this.sceneTarget.texture;
    down.uniforms.uTexelSize.value.set(1 / this.sceneTarget.width, 1 / this.sceneTarget.height);
    down.uniforms.uOffset.value = 1.25;
    this.renderPass(down, this.blurHalf);

    down.uniforms.uTexture.value = this.blurHalf.texture;
    down.uniforms.uTexelSize.value.set(1 / this.blurHalf.width, 1 / this.blurHalf.height);
    down.uniforms.uOffset.value = 1.65;
    this.renderPass(down, this.blurQuarter);

    up.uniforms.uTexture.value = this.blurQuarter.texture;
    up.uniforms.uTexelSize.value.set(1 / this.blurQuarter.width, 1 / this.blurQuarter.height);
    up.uniforms.uOffset.value = 1.45;
    this.renderPass(up, this.blurHalfOut);
  }

  private updateAdaptiveInkVars(nowMs: number): void {
    // 90ms dwell debounce during high-velocity scroll prevents mid-scroll CSS paint spikes
    if (nowMs - this.lastFastScrollMs < 90) return;

    const sY = this.scrollY;
    const navLum = estimateSurfaceLuminance(sY + 34);
    const dockLum = estimateSurfaceLuminance(sY + this.heightCss - 58);
    const inspectorLum = estimateSurfaceLuminance(sY + 190);
    const fpsLum = estimateSurfaceLuminance(sY + (this.widthCss >= 860 ? this.heightCss - 32 : 70));

    let lensCy = this.heightCss * 0.45;
    const lensReg = this.registrations.get('lens-card');
    if (lensReg) {
      const ov = lensReg.getOverrideRect ? lensReg.getOverrideRect() : null;
      if (ov) lensCy = ov.cy;
    }
    const lensLum = estimateSurfaceLuminance(sY + lensCy);

    const applyInk = (zone: InkZone, lum: number) => {
      const target = this.inkTargets.get(zone);
      if (!target) return;
      const dark = lum >= 0.46;
      if (this.inkPolarityCache[zone] === dark) return;
      this.inkPolarityCache[zone] = dark;
      target.style.setProperty(`--ink-${zone}`, dark ? '#0B0F19' : '#F8FAFC');
      target.style.setProperty(
        `--ink-${zone}-muted`,
        dark ? 'rgba(11, 15, 25, 0.58)' : 'rgba(248, 250, 252, 0.68)',
      );
    };

    applyInk('nav', navLum);
    applyInk('lens', lensLum);
    applyInk('dock', dockLum);
    applyInk('inspector', inspectorLum);
    applyInk('fps', fpsLum);
  }

  private monitorAdaptivePerformance(rawDtMs: number, nowMs: number): void {
    if (rawDtMs > 80) {
      this.slowFrames = 0;
      this.fastFrames = 0;
      return;
    }

    const minDpr = this.isMobile ? 1.0 : 1.25;
    if (rawDtMs > 10.5) {
      this.slowFrames++;
      this.fastFrames = 0;
    } else if (rawDtMs < 6.5) {
      this.fastFrames++;
      this.slowFrames = 0;
    } else {
      this.slowFrames = Math.max(0, this.slowFrames - 1);
    }

    if (nowMs - this.lastScaleAdjustMs < 2000) return;

    if (this.slowFrames >= 30 && this.effectiveDpr > minDpr + 0.02) {
      this.lastScaleAdjustMs = nowMs;
      this.slowFrames = 0;
      this.applyRenderScale(Math.max(minDpr / this.baseDpr, this.renderScale - 0.15));
    } else if (this.fastFrames >= 120 && this.renderScale < 0.99) {
      this.lastScaleAdjustMs = nowMs;
      this.fastFrames = 0;
      this.applyRenderScale(Math.min(1.0, this.renderScale + 0.1));
    }
  }

  private startLoop(): void {
    const tick = (nowMs: number) => {
      if (this.disposed) return;

      const rawDtMs = nowMs - this.lastTimeMs;
      const dt = Math.min(Math.max(rawDtMs * 0.001, 0.0005), 0.033);
      this.lastTimeMs = nowMs;
      const elapsedSec = (nowMs - this.startTimeMs) * 0.001;

      if (rawDtMs > 0 && rawDtMs < 100) {
        this.avgFrameMs = this.avgFrameMs * 0.88 + rawDtMs * 0.12;
      }

      this.fpsFrames++;
      this.fpsAccum += dt;
      if (this.fpsAccum >= 0.35) {
        this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
        this.fpsFrames = 0;
        this.fpsAccum = 0;
      }

      this.monitorAdaptivePerformance(rawDtMs, nowMs);

      if (this.isPlaying) {
        this.playProgress += dt / this.trackDurationSec;
        if (this.playProgress >= 1.0) this.playProgress -= 1.0;
      }

      // 1. Read scrollY & layout BEFORE writing any CSS transforms (zero layout thrash)
      const currentScroll = window.scrollY || 0;
      if (Math.abs(currentScroll - this.lastScrollY) > 25) {
        this.lastFastScrollMs = nowMs;
      }
      this.lastScrollY = currentScroll;
      this.scrollY = currentScroll;

      this.refreshCachedLayoutIfNeeded();

      // 2. Step springs & update DOM overlays
      for (const hook of this.frameHooks) {
        hook(dt, elapsedSec);
      }

      this.collectShapeUniforms();

      // 3. Update Pass 1 Background uniforms
      const bgu = this.bgMaterial.uniforms;
      bgu.uScrollY.value = this.scrollY;
      bgu.uTime.value = elapsedSec;
      bgu.uPlayProgress.value = this.playProgress;
      bgu.uIsPlaying.value = this.isPlaying ? 1.0 : 0.0;
      bgu.uSpatialMode.value = this.spatialMode ? 1.0 : 0.0;
      bgu.uTrackPalette.value = this.trackPalette;

      // 4. Update Pass 4 Liquid Glass uniforms
      this.glassMaterial.uniforms.uTime.value = elapsedSec;

      // 5. Execute GPU Pipeline (2 passes when frost == 0%, 5 passes when frosted)
      const frosted = this.params.frost > 0.005;
      this.renderPass(this.bgMaterial, this.sceneTarget);
      if (frosted) {
        this.runBlurChain();
      }
      this.renderPass(this.glassMaterial, null);

      this.updateAdaptiveInkVars(nowMs);

      if (this.fpsListeners.size > 0 && nowMs - this.lastFpsEmitMs > 250) {
        this.lastFpsEmitMs = nowMs;
        const stats: FpsStats = {
          fps: this.currentFps,
          frameMs: this.avgFrameMs,
          passes: frosted ? 5 : 2,
          dpr: this.effectiveDpr,
          webgl2: this.renderer.capabilities.isWebGL2,
        };
        for (const listener of this.fpsListeners) {
          listener(stats);
        }
      }

      this.rafId = window.requestAnimationFrame(tick);
    };

    this.rafId = window.requestAnimationFrame(tick);
  }

  public dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) window.cancelAnimationFrame(this.rafId);
    if (this.resizeRebuildTimer !== null) window.clearTimeout(this.resizeRebuildTimer);

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('orientationchange', this.handleResize);
    window.visualViewport?.removeEventListener('resize', this.handleResize);
    window.removeEventListener('scroll', this.handleScroll);

    this.editorialBands?.dispose();
    this.placeholderTex.dispose();

    this.sceneTarget.dispose();
    this.blurHalf.dispose();
    this.blurQuarter.dispose();
    this.blurHalfOut.dispose();

    this.bgMaterial.dispose();
    this.kawaseDownMaterial.dispose();
    this.kawaseUpMaterial.dispose();
    this.glassMaterial.dispose();
    this.quadGeometry.dispose();
    this.renderer.dispose();
  }
}
