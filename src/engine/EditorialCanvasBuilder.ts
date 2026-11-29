import * as THREE from 'three';

export const BAND_HEIGHT_CSS = 900;
export const BAND_COUNT = 4;
export const PAGE_HEIGHT_CSS = BAND_HEIGHT_CSS * BAND_COUNT; // 3600px

export interface EditorialBands {
  textures: THREE.CanvasTexture[];
  dispose: () => void;
}

/**
 * Generates 4 high-DPI editorial CanvasTextures (each 900 CSS px tall, capped at 4096px)
 * with transparent apertures where the live 120fps WebGL2 background shader shows through.
 */
export function buildEditorialBands(viewportWidth: number, dpr: number): EditorialBands {
  const w = Math.max(320, Math.round(viewportWidth));
  const scaleX = Math.min(dpr, 4096 / w);
  const scaleY = Math.min(dpr, 4096 / BAND_HEIGHT_CSS);
  const texW = Math.round(w * scaleX);
  const texH = Math.round(BAND_HEIGHT_CSS * scaleY);

  const textures: THREE.CanvasTexture[] = [];

  for (let i = 0; i < BAND_COUNT; i++) {
    const canvas = document.createElement('canvas');
    canvas.width = texW;
    canvas.height = texH;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.save();
      ctx.scale(scaleX, scaleY);
      if (i === 0) drawBandHero(ctx, w, BAND_HEIGHT_CSS);
      else if (i === 1) drawBandArtifacts(ctx, w, BAND_HEIGHT_CSS);
      else if (i === 2) drawBandAcoustics(ctx, w, BAND_HEIGHT_CSS);
      else drawBandStudio(ctx, w, BAND_HEIGHT_CSS);
      ctx.restore();
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.generateMipmaps = false;
    texture.colorSpace = THREE.NoColorSpace;
    texture.needsUpdate = true;
    textures.push(texture);
  }

  return {
    textures,
    dispose: () => {
      textures.forEach((t) => t.dispose());
    },
  };
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
): number {
  const words = text.split(' ');
  let line = '';
  let curY = y;

  for (let i = 0; i < words.length; i++) {
    const testLine = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(testLine).width > maxWidth && line) {
      ctx.fillText(line, x, curY);
      line = words[i];
      curY += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, curY);
    curY += lineHeight;
  }
  return curY;
}

function drawGrid(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  minorStep: number,
  majorStep: number,
  minorColor: string,
  majorColor: string,
) {
  ctx.lineWidth = 1;
  ctx.strokeStyle = minorColor;
  ctx.beginPath();
  for (let x = 0; x <= w; x += minorStep) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, h);
  }
  for (let y = 0; y <= h; y += minorStep) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(w, y + 0.5);
  }
  ctx.stroke();

  ctx.strokeStyle = majorColor;
  ctx.beginPath();
  for (let x = 0; x <= w; x += majorStep) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, h);
  }
  for (let y = 0; y <= h; y += majorStep) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(w, y + 0.5);
  }
  ctx.stroke();
}

function drawRegistrationMark(ctx: CanvasRenderingContext2D, x: number, y: number, color: string) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(x - 8, y + 0.5);
  ctx.lineTo(x + 8, y + 0.5);
  ctx.moveTo(x + 0.5, y - 8);
  ctx.lineTo(x + 0.5, y + 8);
  ctx.stroke();
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const cr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + cr, y);
  ctx.lineTo(x + w - cr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + cr);
  ctx.lineTo(x + w, y + h - cr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - cr, y + h);
  ctx.lineTo(x + cr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - cr);
  ctx.lineTo(x, y + cr);
  ctx.quadraticCurveTo(x, y, x + cr, y);
  ctx.closePath();
}

function drawBandHero(ctx: CanvasRenderingContext2D, w: number, h: number) {
  // Light Alabaster Studio surface
  ctx.fillStyle = '#F3F4F6';
  ctx.fillRect(0, 0, w, h);

  const pad = Math.max(18, Math.min(88, Math.round(w * 0.058)));
  const apX = w > 760 ? Math.max(pad + 220, w * 0.34) : pad;
  const apW = Math.max(240, w - apX - (w > 1100 ? 330 : pad));
  const apH = w < 640 ? 380 : 420;
  const apY = w < 640 ? 180 : 175;
  ctx.save();
  drawRoundedRectPath(ctx, apX, apY, apW, apH, w < 640 ? 26 : 36);
  ctx.clip();
  ctx.clearRect(apX, apY, apW, apH);
  ctx.restore();

  // Sharp architectural grid across full hero
  drawGrid(ctx, w, h, 40, 200, 'rgba(15, 23, 42, 0.055)', 'rgba(15, 23, 42, 0.13)');

  // Crisp editorial border around transparent aperture
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.22)';
  ctx.lineWidth = 1;
  drawRoundedRectPath(ctx, apX, apY, apW, apH, w < 640 ? 26 : 36);
  ctx.stroke();

  // Registration marks
  drawRegistrationMark(ctx, pad, 120, 'rgba(15, 23, 42, 0.55)');
  drawRegistrationMark(ctx, w - pad, 120, 'rgba(15, 23, 42, 0.55)');
  drawRegistrationMark(ctx, pad, h - 70, 'rgba(15, 23, 42, 0.55)');
  drawRegistrationMark(ctx, w - pad, h - 70, 'rgba(15, 23, 42, 0.55)');

  // Top editorial metadata bar (below fixed navbar & mobile FPS badge clearance)
  ctx.fillStyle = '#0F172A';
  ctx.font = '500 10.5px "JetBrains Mono", monospace';
  ctx.textBaseline = 'top';
  ctx.fillText('01 / AETHER ACOUSTICS STUDIO', pad, w < 860 ? 106 : 112);
  if (w > 640) {
    ctx.fillText('ZURICH · TOKYO · SPATIAL LAB', w * 0.40, 112);
  }

  // Monumental Swiss Editorial Display Typography (straddles alabaster & live mesh gradient)
  const displaySize = Math.max(44, Math.min(132, w * 0.098));
  ctx.font = `800 ${displaySize}px "Inter", sans-serif`;
  ctx.fillStyle = '#090D16';
  ctx.textBaseline = 'top';
  const lineH = displaySize * 0.92;
  const titleY = w < 640 ? 196 : 185;
  ctx.fillText('PURE', pad, titleY);
  ctx.fillText('OPTICAL', pad, titleY + lineH);
  ctx.fillStyle = '#1D4ED8';
  ctx.fillText('FORM.', pad, titleY + lineH * 2);

  // High-contrast vertical calibration bars placed clear of the top-right inspector panel
  if (w > 860) {
    const barX = Math.round(w * 0.52);
    const barY = 472;
    for (let i = 0; i < 12; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#0F172A' : '#FFFFFF';
      ctx.fillRect(barX + i * 12, barY, 7, 94);
    }
    ctx.fillStyle = '#0F172A';
    ctx.font = '500 10px "JetBrains Mono", monospace';
    ctx.fillText('REFRACTION GRATING · 12L/MM', barX, barY + 104);
  }

  // Lower editorial grid columns (fully word-wrapped for all mobile widths)
  const colY = w < 640 ? 604 : 635;
  const maxColW = w > 740 ? w * 0.43 : w - pad * 2;
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.18)';
  ctx.beginPath();
  ctx.moveTo(pad, colY - 22);
  ctx.lineTo(w - pad, colY - 22);
  ctx.stroke();

  ctx.fillStyle = '#0F172A';
  ctx.font = w < 520 ? '600 14px "Inter", sans-serif' : '600 15px "Inter", sans-serif';
  const subY = drawWrappedText(ctx, 'Acoustically Transparent Architecture', pad, colY, maxColW, 20);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.font = w < 520 ? '400 12.5px "Inter", sans-serif' : '400 13px "Inter", sans-serif';
  drawWrappedText(
    ctx,
    'Drag the Liquid Glass lens across typography and color fields to inspect live Snell refraction, bevel normals, and dispersion.',
    pad,
    subY + 6,
    maxColW,
    19,
  );

  if (w > 740) {
    const col2X = w * 0.52;
    ctx.fillStyle = '#0F172A';
    ctx.font = '500 11px "JetBrains Mono", monospace';
    ctx.fillText('PIPELINE ARCHITECTURE', col2X, colY);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.fillText('PASS 01  OFFSCREEN FBO SCENE + BANDS', col2X, colY + 24);
    ctx.fillText('PASS 02  ANALYTICAL SDF + SNELL DISPERSION', col2X, colY + 42);
    ctx.fillText('OPTICAL  nD 1.39 · BEVEL 32PX · 120 FPS', col2X, colY + 60);
  }
}

function drawBandArtifacts(ctx: CanvasRenderingContext2D, w: number, h: number) {
  // Deep Obsidian Gallery
  ctx.fillStyle = '#0B0D12';
  ctx.fillRect(0, 0, w, h);

  drawGrid(ctx, w, h, 40, 200, 'rgba(255, 255, 255, 0.04)', 'rgba(255, 255, 255, 0.09)');

  const pad = Math.max(18, Math.min(88, Math.round(w * 0.058)));

  ctx.fillStyle = 'rgba(255, 255, 255, 0.56)';
  ctx.font = '500 11px "JetBrains Mono", monospace';
  ctx.textBaseline = 'top';
  ctx.fillText('02 / ARTIFACTS & SPECIMENS', pad, 74);

  ctx.fillStyle = '#F8FAFC';
  ctx.font = `700 ${Math.max(24, Math.min(48, w * 0.036))}px "Inter", sans-serif`;
  drawWrappedText(ctx, 'Sculpted Acoustic Objects', pad, 100, w - pad * 2, 34);

  // 3 high-contrast editorial cards
  const gap = 20;
  const cols = w > 820 ? 3 : w > 540 ? 2 : 1;
  const availW = w - pad * 2;
  const cardW = (availW - gap * (cols - 1)) / cols;
  const cardH = 540;
  const cardY = 178;

  const cards = [
    {
      num: '01',
      title: 'MONOLITH S-01',
      sub: 'Bespoke Borosilicate Waveguide',
      mode: 'sphere',
    },
    {
      num: '02',
      title: 'FIELD ARRAY',
      sub: 'Live Acoustic Interferometry',
      mode: 'rings',
    },
    {
      num: '03',
      title: 'OPTIC STUDY 04',
      sub: 'High-Contrast Calibration Target',
      mode: 'calibration',
    },
  ];

  for (let i = 0; i < cols; i++) {
    const card = cards[i];
    const x = pad + i * (cardW + gap);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1;
    drawRoundedRectPath(ctx, x, cardY, cardW, cardH, 22);
    ctx.stroke();

    const artX = x + 16;
    const artY = cardY + 16;
    const artW = cardW - 32;
    const artH = 365;

    if (card.mode === 'sphere' || card.mode === 'rings') {
      ctx.save();
      drawRoundedRectPath(ctx, artX, artY, artW, artH, 16);
      ctx.clip();
      ctx.clearRect(artX, artY, artW, artH);
      ctx.restore();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.lineWidth = 1;
      const cx = artX + artW * 0.5;
      const cy = artY + artH * 0.5;
      ctx.beginPath();
      ctx.moveTo(cx - 80, cy + 0.5);
      ctx.lineTo(cx + 80, cy + 0.5);
      ctx.moveTo(cx + 0.5, cy - 80);
      ctx.lineTo(cx + 0.5, cy + 80);
      ctx.stroke();

      if (card.mode === 'sphere') {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
        ctx.beginPath();
        ctx.arc(cx, cy, Math.min(artW, artH) * 0.3, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else {
      ctx.save();
      drawRoundedRectPath(ctx, artX, artY, artW, artH, 16);
      ctx.clip();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(artX, artY, artW, artH);

      ctx.fillStyle = '#090D16';
      for (let y = artY; y < artY + 155; y += 16) {
        ctx.fillRect(artX, y, artW, 7);
      }

      ctx.fillStyle = '#1D4ED8';
      ctx.fillRect(artX, artY + 155, artW, 110);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 62px "Inter", sans-serif';
      ctx.fillText('Aa', artX + 20, artY + 178);

      ctx.font = '500 13px "JetBrains Mono", monospace';
      ctx.fillText('n = 1.390', artX + 118, artY + 206);

      const rcx = artX + artW * 0.5;
      const rcy = artY + 314;
      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = 2;
      for (let r = 10; r <= 44; r += 11) {
        ctx.beginPath();
        ctx.arc(rcx, rcy, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.fillStyle = 'rgba(255, 255, 255, 0.48)';
    ctx.font = '500 11px "JetBrains Mono", monospace';
    ctx.fillText(`SPECIMEN ${card.num}`, x + 20, cardY + 404);

    ctx.fillStyle = '#F8FAFC';
    ctx.font = '700 21px "Inter", sans-serif';
    ctx.fillText(card.title, x + 20, cardY + 432);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.font = '400 13.5px "Inter", sans-serif';
    drawWrappedText(ctx, card.sub, x + 20, cardY + 468, cardW - 40, 19);
  }
}

function drawBandAcoustics(ctx: CanvasRenderingContext2D, w: number, h: number) {
  // Crisp Blueprint White
  ctx.fillStyle = '#F4F5F7';
  ctx.fillRect(0, 0, w, h);

  drawGrid(ctx, w, h, 32, 160, 'rgba(29, 78, 216, 0.06)', 'rgba(29, 78, 216, 0.14)');

  const pad = Math.max(18, Math.min(88, Math.round(w * 0.058)));

  ctx.fillStyle = '#1D4ED8';
  ctx.font = '500 11px "JetBrains Mono", monospace';
  ctx.textBaseline = 'top';
  ctx.fillText('03 / ACOUSTICS LAB · LIVE GPU TELEMETRY', pad, 74);

  ctx.fillStyle = '#0B0F19';
  ctx.font = `700 ${Math.max(22, Math.min(48, w * 0.036))}px "Inter", sans-serif`;
  const headingBottom = drawWrappedText(
    ctx,
    'Harmonic Wavefield & Spatial Matrix',
    pad,
    100,
    w - pad * 2,
    w < 540 ? 28 : 48,
  );

  // Three crisp metric callouts (all 3 visible cleanly on desktop & mobile)
  const metrics = [
    { val: '360°', label: w < 700 ? 'PHASE FIELD' : 'RADIAL PHASE COHERENCE' },
    { val: '192 kHz', label: w < 700 ? 'SAMPLE CLOCK' : 'MASTERING SAMPLE CLOCK' },
    { val: '0.002%', label: w < 700 ? 'HARMONIC THD' : 'HARMONIC DISTORTION' },
  ];
  const colW = (w - pad * 2) / 3;
  const metricY = Math.max(166, headingBottom + 18);

  for (let i = 0; i < 3; i++) {
    const mx = pad + i * colW;
    ctx.fillStyle = '#0B0F19';
    ctx.font = w < 700 ? '800 22px "Inter", sans-serif' : '800 44px "Inter", sans-serif';
    ctx.fillText(metrics[i].val, mx, metricY);
    ctx.fillStyle = '#475569';
    ctx.font = w < 700 ? '500 9px "JetBrains Mono", monospace' : '500 11px "JetBrains Mono", monospace';
    ctx.fillText(metrics[i].label, mx, metricY + (w < 700 ? 30 : 54));
  }

  // Transparent Live GPU Acoustic Oscilloscope Bay (positioned cleanly below Optical Inspector bottom y=425)
  const bayX = pad;
  const bayY = 440;
  const bayW = w - pad * 2;
  const bayH = 220;

  ctx.save();
  drawRoundedRectPath(ctx, bayX, bayY, bayW, bayH, 24);
  ctx.clip();
  ctx.clearRect(bayX, bayY, bayW, bayH);
  ctx.restore();

  ctx.strokeStyle = '#1D4ED8';
  ctx.lineWidth = 1.5;
  drawRoundedRectPath(ctx, bayX, bayY, bayW, bayH, 24);
  ctx.stroke();

  // Oscilloscope calibration overlays inside the bay
  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.font = w < 560 ? '500 9.5px "JetBrains Mono", monospace' : '500 11px "JetBrains Mono", monospace';
  ctx.fillText(
    w < 560 ? 'LIVE AUDIO-REACTIVE GPU FIELD' : 'LIVE AUDIO-REACTIVE GPU FIELD · LINKED TO MEDIA DOCK',
    bayX + 18,
    bayY + 18,
  );
  ctx.fillText(
    w < 560 ? 'TOGGLE 2D / 360° BELOW' : 'TOGGLE SPATIAL MODE OR SCRUB TIMELINE BELOW',
    bayX + 18,
    bayY + bayH - 28,
  );

  // Swiss Specification Table below bay
  const rows = [
    ['TRANSDUCER ENCLOSURE', 'CNC-milled borosilicate + anodized aluminum', '2.4 kg'],
    ['OPTICAL INDEX TARGET', 'Crown glass dispersion profile (nD = 1.39)', 'λ 587.6 nm'],
    ['DIFFUSION PIPELINE', 'Analytical SDF + conditional Kawase blur', '120 FPS'],
  ];
  let ty = 690;
  ctx.font = w < 520 ? '500 10.5px "JetBrains Mono", monospace' : '500 12px "JetBrains Mono", monospace';
  for (const row of rows) {
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad, ty);
    ctx.lineTo(w - pad, ty);
    ctx.stroke();

    ctx.fillStyle = '#0F172A';
    ctx.fillText(row[0], pad, ty + 15);
    if (w > 640) {
      ctx.fillStyle = '#475569';
      ctx.fillText(row[1], pad + (w - pad * 2) * 0.34, ty + 15);
    }
    ctx.fillStyle = '#1D4ED8';
    ctx.textAlign = 'right';
    ctx.fillText(row[2], w - pad, ty + 15);
    ctx.textAlign = 'left';
    ty += 48;
  }
}

function drawBandStudio(ctx: CanvasRenderingContext2D, w: number, h: number) {
  // Deep Slate / Studio Dark Closing Band with luminous transparent horizon
  ctx.fillStyle = '#0A0D14';
  ctx.fillRect(0, 0, w, h);

  const winX = Math.max(18, Math.round(w * 0.058));
  const winW = w - winX * 2;
  const winY = 92;
  const winH = 380;
  ctx.save();
  drawRoundedRectPath(ctx, winX, winY, winW, winH, 28);
  ctx.clip();
  ctx.clearRect(winX, winY, winW, winH);
  ctx.restore();

  drawGrid(ctx, w, h, 40, 200, 'rgba(255, 255, 255, 0.04)', 'rgba(255, 255, 255, 0.10)');

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
  ctx.lineWidth = 1;
  drawRoundedRectPath(ctx, winX, winY, winW, winH, 28);
  ctx.stroke();

  const pad = winX + (w < 480 ? 20 : 36);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.font = '500 11px "JetBrains Mono", monospace';
  ctx.textBaseline = 'top';
  ctx.fillText('04 / STUDIO MANIFESTO', pad, 124);

  const titleSize = Math.max(34, Math.min(82, w * 0.065));
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 ${titleSize}px "Inter", sans-serif`;
  ctx.fillText('SILENCE', pad, 168);
  ctx.fillText('SCULPTED', pad, 168 + titleSize * 0.96);
  ctx.fillText('IN GLASS.', pad, 168 + titleSize * 1.92);

  // Bottom studio directory (wrapped cleanly for all viewports)
  const footY = 516;
  ctx.fillStyle = '#E2E8F0';
  ctx.font = '600 16px "Inter", sans-serif';
  ctx.fillText('AETHER ACOUSTICS AG', winX, footY);

  ctx.fillStyle = 'rgba(226, 232, 240, 0.62)';
  ctx.font = w < 520 ? '400 12px "Inter", sans-serif' : '400 13px "Inter", sans-serif';
  const maxFootW = w > 700 ? winW * 0.55 : winW;
  const nextY = drawWrappedText(
    ctx,
    'Hardturmstrasse 161 · 8005 Zürich · Switzerland',
    winX,
    footY + 28,
    maxFootW,
    18,
  );
  drawWrappedText(
    ctx,
    'Zero CSS backdrop-filter · Pure WebGL2 Snell Refraction & Analytical SDFs',
    winX,
    nextY + 4,
    maxFootW,
    18,
  );

  if (w > 700) {
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
    ctx.font = '500 11px "JetBrains Mono", monospace';
    ctx.fillText('GLSL ES 3.00 · SDF + SMIN MORPHING', w - winX, footY + 6);
    ctx.fillText('DRAG LENS CARD OVER TEXT TO INSPECT', w - winX, footY + 28);
    ctx.textAlign = 'left';
  }
}

/**
 * Estimates surface luminance [0..1] at document Y coordinate so transparent DOM overlays
 * can cleanly switch ink polarity (dark ink on light bands, crisp light ink on dark bands).
 */
export function estimateSurfaceLuminance(yDoc: number): number {
  if (yDoc < 890) {
    if (yDoc > 230 && yDoc < 560) return 0.54;
    return 0.88;
  }
  if (yDoc < 1790) {
    return 0.10;
  }
  if (yDoc < 2690) {
    if (yDoc > 2240 && yDoc < 2460) return 0.16;
    return 0.88;
  }
  return 0.16;
}
