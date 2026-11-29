export const BACKGROUND_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform vec2 uResolution;
uniform float uScrollY;
uniform float uPageHeight;
uniform float uTime;
uniform float uPlayProgress;
uniform float uIsPlaying;
uniform float uSpatialMode;
uniform float uTrackPalette;

uniform sampler2D uBand0;
uniform sampler2D uBand1;
uniform sampler2D uBand2;
uniform sampler2D uBand3;

mediump vec3 getPaletteA(float idx) {
  if (idx < 0.5) return vec3(0.11, 0.36, 0.96); // Electric Cobalt
  if (idx < 1.5) return vec3(0.95, 0.30, 0.14); // Vermilion
  return vec3(0.06, 0.68, 0.62);                // Glacial Teal
}

mediump vec3 getPaletteB(float idx) {
  if (idx < 0.5) return vec3(0.96, 0.34, 0.15); // Warm Vermilion
  if (idx < 1.5) return vec3(0.95, 0.72, 0.16); // Amber Gold
  return vec3(0.38, 0.24, 0.95);                // Ultraviolet
}

mediump vec3 getPaletteC(float idx) {
  if (idx < 0.5) return vec3(0.42, 0.18, 0.92); // Deep Indigo
  if (idx < 1.5) return vec3(0.14, 0.45, 0.92); // Cobalt
  return vec3(0.92, 0.25, 0.54);                // Magenta Pulse
}

mediump vec3 renderHeroAperture(vec2 uvLocal, float aspect, float t) {
  vec2 p = vec2((uvLocal.x - 0.5) * aspect, uvLocal.y - 0.5);
  mediump vec3 cA = getPaletteA(uTrackPalette);
  mediump vec3 cB = getPaletteB(uTrackPalette);
  mediump vec3 cC = getPaletteC(uTrackPalette);

  vec2 b1 = vec2(sin(t * 0.42) * 0.26, cos(t * 0.35) * 0.18);
  vec2 b2 = vec2(cos(t * 0.31 + 1.4) * 0.28, sin(t * 0.47 + 0.7) * 0.20);
  vec2 b3 = vec2(sin(t * 0.27 + 2.8) * 0.22, cos(t * 0.38 + 2.1) * 0.22);

  mediump float w1 = exp(-dot(p - b1, p - b1) * 4.5);
  mediump float w2 = exp(-dot(p - b2, p - b2) * 4.0);
  mediump float w3 = exp(-dot(p - b3, p - b3) * 3.8);

  mediump vec3 col = vec3(0.08, 0.11, 0.22) + cA * w1 * 1.15 + cB * w2 * 1.10 + cC * w3 * 0.95;

  float r = length(p - b1 * 0.4);
  mediump float rings = smoothstep(0.92, 1.0, sin(r * 46.0 - t * 2.4));
  col += vec3(0.95, 0.97, 1.0) * rings * 0.22 * exp(-r * 2.2);

  float diagCoord = (p.x * 0.7 + p.y * 0.85) + 0.08 * sin(p.x * 6.0 + t);
  mediump float diag = exp(-(diagCoord * diagCoord) * 18.0);
  col += vec3(1.0, 0.82, 0.52) * diag * 0.35;

  return clamp(col, 0.0, 1.0);
}

mediump vec3 renderArtifactsAperture(vec2 uvBand, float xNorm, float aspect, float t) {
  if (xNorm < 0.42) {
    vec2 p = vec2((xNorm - 0.24) * aspect * 2.2, (uvBand.y - 0.42) * 2.2);
    float d = length(p);
    mediump vec3 glow = mix(vec3(0.98, 0.38, 0.14), vec3(0.16, 0.06, 0.28), smoothstep(0.08, 0.65, d));
    mediump float spec = exp(-dot(p - vec2(-0.14, 0.15), p - vec2(-0.14, 0.15)) * 24.0);
    glow += vec3(1.0, 0.86, 0.65) * spec * 0.9;
    mediump float wave = 0.5 + 0.5 * sin(d * 32.0 - t * 2.2);
    return clamp(glow + vec3(0.95, 0.42, 0.18) * wave * 0.12 * exp(-d * 2.0), 0.0, 1.0);
  } else {
    vec2 p = vec2((xNorm - 0.50) * aspect * 2.4, (uvBand.y - 0.42) * 2.4);
    float d1 = length(p - vec2(0.14 * sin(t * 0.7), 0.1 * cos(t * 0.5)));
    float d2 = length(p + vec2(0.14 * sin(t * 0.7), 0.1 * cos(t * 0.5)));
    mediump float field = 0.5 + 0.5 * sin(d1 * 48.0 - t * 3.0) * cos(d2 * 48.0 - t * 2.6);
    mediump vec3 col = mix(vec3(0.05, 0.08, 0.18), vec3(0.18, 0.56, 1.0), field * exp(-length(p) * 1.4));
    mediump float f2 = field * field;
    col += vec3(0.55, 0.92, 0.98) * (f2 * f2 * field) * 0.55;
    return clamp(col, 0.0, 1.0);
  }
}

mediump vec3 renderAcousticsBay(vec2 uvBand, float aspect, float t) {
  vec2 p = vec2((uvBand.x - 0.5) * 2.0, (uvBand.y - 0.389) * 7.4);
  mediump vec3 bg = vec3(0.055, 0.075, 0.125);

  float phase = uPlayProgress * 28.0 + t * mix(0.65, 3.2, uIsPlaying);
  mediump vec3 cA = getPaletteA(uTrackPalette);
  mediump vec3 cB = getPaletteB(uTrackPalette);

  mediump float waveSum = 0.0;
  for (int i = 1; i <= 4; i++) {
    float fi = float(i);
    float yWave = 0.24 * sin(p.x * (3.2 * fi) + phase * (0.7 + 0.25 * fi))
                * cos(p.x * 1.4 - phase * 0.35) / sqrt(fi);
    float dist = abs(p.y - yWave);
    waveSum += exp(-dist * 26.0) / fi;
  }

  vec2 rp = vec2(p.x * aspect * 0.45, p.y * 0.45);
  float r = length(rp);
  float ang = atan(rp.y, rp.x);
  mediump float radial = 0.5 + 0.5 * sin(r * 34.0 - phase * 1.6 + sin(ang * 4.0 + phase * 0.4) * 1.8);
  mediump float r2 = radial * radial;
  mediump float radialGlow = (r2 * radial * sqrt(radial)) * exp(-r * 1.8);

  mediump float waveGlow = waveSum * waveSum * sqrt(waveSum);
  mediump vec3 linearCol = bg + mix(cA, cB, uvBand.x) * waveSum * 1.35 + vec3(0.95, 0.98, 1.0) * waveGlow * 0.55;
  mediump vec3 spatialCol = bg + mix(cA, vec3(0.32, 0.88, 0.96), radial) * radialGlow * 1.65;

  mediump float gridX = smoothstep(0.98, 1.0, cos(p.x * 25.0));
  mediump float gridY = smoothstep(0.98, 1.0, cos(p.y * 12.0));
  mediump vec3 finalCol = mix(linearCol, spatialCol, uSpatialMode);
  finalCol += vec3(0.22, 0.44, 0.92) * (gridX + gridY) * 0.12;
  return clamp(finalCol, 0.0, 1.0);
}

mediump vec3 renderStudioHorizon(vec2 uvBand, float aspect, float t) {
  vec2 p = vec2((uvBand.x - 0.5) * aspect, uvBand.y - 0.68);
  vec2 o1 = p - vec2(-0.35 + 0.12 * sin(t * 0.4), 0.0);
  vec2 o2 = p - vec2(0.38 + 0.12 * cos(t * 0.3), -0.05);
  mediump float g1 = exp(-dot(o1, o1) * 3.2);
  mediump float g2 = exp(-dot(o2, o2) * 2.8);
  mediump vec3 col = vec3(0.08, 0.10, 0.24);
  col += vec3(0.95, 0.36, 0.16) * g1 * 1.15;
  col += vec3(0.16, 0.46, 0.98) * g2 * 1.15;
  return clamp(col, 0.0, 1.0);
}

void main() {
  float yDoc = (1.0 - vUv.y) * uResolution.y + uScrollY;
  yDoc = clamp(yDoc, 0.0, uPageHeight - 1.0);

  float bandHeight = uPageHeight * 0.25;
  int bandIdx = int(floor(yDoc / bandHeight));
  bandIdx = clamp(bandIdx, 0, 3);

  float bandLocalY = yDoc - float(bandIdx) * bandHeight;
  vec2 bandUv = vec2(vUv.x, 1.0 - (bandLocalY / bandHeight));

  // Sample editorial band texture FIRST; skip all procedural GPU math on opaque editorial pixels (~75% of page)
  mediump vec4 bandSample;
  if (bandIdx == 0) {
    bandSample = texture(uBand0, bandUv);
  } else if (bandIdx == 1) {
    bandSample = texture(uBand1, bandUv);
  } else if (bandIdx == 2) {
    bandSample = texture(uBand2, bandUv);
  } else {
    bandSample = texture(uBand3, bandUv);
  }

  if (bandSample.a >= 0.995) {
    fragColor = vec4(bandSample.rgb, 1.0);
    return;
  }

  float aspect = uResolution.x / max(uResolution.y, 1.0);
  mediump vec3 gpuBg;
  if (bandIdx == 0) {
    gpuBg = renderHeroAperture(bandUv, aspect, uTime);
  } else if (bandIdx == 1) {
    gpuBg = renderArtifactsAperture(bandUv, vUv.x, aspect, uTime);
  } else if (bandIdx == 2) {
    gpuBg = renderAcousticsBay(bandUv, aspect, uTime);
  } else {
    gpuBg = renderStudioHorizon(bandUv, aspect, uTime);
  }

  mediump vec3 composite = mix(gpuBg, bandSample.rgb, bandSample.a);
  fragColor = vec4(composite, 1.0);
}
`;
