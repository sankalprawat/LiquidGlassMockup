export const LIQUID_GLASS_FRAGMENT_SHADER = /* glsl */ `
precision highp float;
precision highp int;

in vec2 vUv;
out vec4 fragColor;

#define MAX_SHAPES 12
#define MAX_INNER 4

uniform sampler2D uSceneTex;
uniform sampler2D uBlurTex;
uniform vec2 uResolution;
uniform float uDpr;
uniform float uTime;

uniform float uIOR;
uniform float uBevelWidth;
uniform float uBevelCurvature;
uniform float uDispersion;
uniform float uFrost;
uniform float uSminRadius;
uniform float uUseBlurTex;

uniform int uShapeCount;
uniform vec4 uRects[MAX_SHAPES]; // cx, cy, halfW, halfH (CSS px, top-left origin)
uniform vec4 uMeta[MAX_SHAPES];  // radius, pressAmount, elevation, morphWeight

uniform int uInnerCount;
uniform vec4 uInnerRects[MAX_INNER];
uniform vec4 uInnerMeta[MAX_INNER]; // radius, pressAmount, activeBoost, reserved

// Ultra-fast L-infinity bounding pre-pass (3 instructions per shape, no sqrt/smin)
float evalMinBoxDist(vec2 p) {
  float minD = 1e6;
  for (int i = 0; i < MAX_SHAPES; i++) {
    if (i >= uShapeCount) break;
    vec4 r = uRects[i];
    vec2 d = abs(p - r.xy) - r.zw;
    minD = min(minD, max(d.x, d.y));
  }
  return minD;
}

// Fast distance-only Rounded Box SDF (used for shadow pass)
float sdRoundedBox(vec2 p, vec2 b, float r) {
  float cr = min(r, min(b.x, b.y));
  vec2 q = abs(p) - b + vec2(cr);
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - cr;
}

// Analytical Rounded Box SDF + exact 2D outward gradient in a single pass
vec3 sdRoundedBoxGrad(vec2 p, vec2 b, float r) {
  float cr = min(r, min(b.x, b.y));
  vec2 s = vec2(p.x < 0.0 ? -1.0 : 1.0, p.y < 0.0 ? -1.0 : 1.0);
  vec2 w = abs(p) - (b - vec2(cr));
  float d;
  vec2 g;
  if (max(w.x, w.y) > 0.0) {
    vec2 q = max(w, 0.0);
    float l = length(q);
    d = l - cr;
    g = s * (l > 1e-5 ? q / l : vec2(0.0));
  } else {
    d = max(w.x, w.y) - cr;
    float sideMix = smoothstep(-2.0, 2.0, w.x - w.y);
    g = normalize(mix(vec2(0.0, s.y), vec2(s.x, 0.0), sideMix) + vec2(1e-6));
  }
  return vec3(d, g);
}

// Evaluates combined primary SDF + exact analytical gradient + blended press & elevation in ONE pass
void evalPrimaryFieldWithGrad(
  vec2 p,
  out float outD,
  out vec2 outGrad,
  out float outPress,
  out float outElev
) {
  float d = 1e6;
  vec2 grad = vec2(0.0);
  float pressAcc = 0.0;
  float elevAcc = 0.0;

  for (int i = 0; i < MAX_SHAPES; i++) {
    if (i >= uShapeCount) break;
    vec4 r = uRects[i];
    vec4 m = uMeta[i];
    vec3 dg = sdRoundedBoxGrad(p - r.xy, r.zw, m.x);
    if (i == 0) {
      d = dg.x;
      grad = dg.yz;
      pressAcc = m.y;
      elevAcc = m.z;
    } else {
      float k = uSminRadius * m.w;
      if (k <= 0.001) {
        if (dg.x < d) {
          d = dg.x;
          grad = dg.yz;
          pressAcc = m.y;
          elevAcc = m.z;
        }
      } else {
        float h = clamp(0.5 + 0.5 * (dg.x - d) / k, 0.0, 1.0);
        d = mix(dg.x, d, h) - k * h * (1.0 - h);
        grad = mix(dg.yz, grad, h);
        pressAcc = mix(m.y, pressAcc, h);
        elevAcc = mix(m.z, elevAcc, h);
      }
    }
  }

  float gLen = length(grad);
  outD = d;
  outGrad = gLen > 1e-5 ? grad / gLen : vec2(0.0);
  outPress = pressAcc;
  outElev = elevAcc;
}

float evalPrimaryDist(vec2 p) {
  float d = 1e6;
  for (int i = 0; i < MAX_SHAPES; i++) {
    if (i >= uShapeCount) break;
    vec4 r = uRects[i];
    vec4 m = uMeta[i];
    float di = sdRoundedBox(p - r.xy, r.zw, m.x);
    if (i == 0) {
      d = di;
    } else {
      float k = uSminRadius * m.w;
      if (k <= 0.001) {
        d = min(d, di);
      } else {
        float h = clamp(0.5 + 0.5 * (di - d) / k, 0.0, 1.0);
        d = mix(di, d, h) - k * h * (1.0 - h);
      }
    }
  }
  return d;
}

void evalInnerFieldWithGrad(
  vec2 p,
  out float outD,
  out vec2 outGrad,
  out float outPress,
  out float outBoost
) {
  float d = 1e6;
  vec2 grad = vec2(0.0);
  float press = 0.0;
  float boost = 0.0;
  for (int i = 0; i < MAX_INNER; i++) {
    if (i >= uInnerCount) break;
    vec4 r = uInnerRects[i];
    vec4 m = uInnerMeta[i];
    vec3 dg = sdRoundedBoxGrad(p - r.xy, r.zw, m.x);
    if (dg.x < d) {
      d = dg.x;
      grad = dg.yz;
      press = m.y;
      boost = m.z;
    }
  }
  float gLen = length(grad);
  outD = d;
  outGrad = gLen > 1e-5 ? grad / gLen : vec2(0.0);
  outPress = press;
  outBoost = boost;
}

// Fast 6-tap hexagonal Poisson + Dual-Kawase blur (only executed when uFrost > 0.005)
mediump vec3 sampleFrostedHex(vec2 uv, float frostAmount) {
  vec2 clampedUv = clamp(uv, vec2(0.001), vec2(0.999));
  mediump vec3 sharp = texture(uSceneTex, clampedUv).rgb;
  if (frostAmount <= 0.004) return sharp;

  vec2 texel = 1.0 / uResolution;
  float radiusPx = frostAmount * 7.5;

  const vec2 HEX[6] = vec2[6](
    vec2( 1.0,    0.0),
    vec2( 0.5,    0.866),
    vec2(-0.5,    0.866),
    vec2(-1.0,    0.0),
    vec2(-0.5,   -0.866),
    vec2( 0.5,   -0.866)
  );

  mediump vec3 hexCol = vec3(0.0);
  for (int i = 0; i < 6; i++) {
    vec2 off = HEX[i] * radiusPx * texel;
    hexCol += texture(uSceneTex, clamp(clampedUv + off, vec2(0.001), vec2(0.999))).rgb;
  }
  hexCol *= (1.0 / 6.0);

  mediump vec3 kawaseCol = texture(uBlurTex, clampedUv).rgb;
  mediump vec3 diffused = mix(hexCol, kawaseCol, smoothstep(0.15, 0.88, frostAmount));
  return mix(sharp, diffused, smoothstep(0.0, 0.35, frostAmount));
}

void main() {
  // Exact CSS-pixel coordinates (top-left origin) for aspect-accurate SDFs
  vec2 p = vec2(vUv.x * uResolution.x, (1.0 - vUv.y) * uResolution.y);
  mediump vec3 baseScene = texture(uSceneTex, vUv).rgb;

  if (uShapeCount <= 0) {
    fragColor = vec4(baseScene, 1.0);
    return;
  }

  // Tier 1: Ultra-fast L-infinity pre-pass skips ~75% of viewport pixels with zero SDF/sqrt/smin math
  float minBoxDist = evalMinBoxDist(p);
  if (minBoxDist > 88.0) {
    fragColor = vec4(baseScene, 1.0);
    return;
  }

  // Tier 2: Shadow-only zone outside all glass & smin bridges (distance-only, zero gradients/refraction)
  float glassBand = max(uSminRadius * 1.6, 2.5);
  if (minBoxDist > glassBand) {
    float dOnly = evalPrimaryDist(p);
    float shadowDistOnly = evalPrimaryDist(p - vec2(0.0, 15.0));
    mediump float softDrop = exp(-max(shadowDistOnly, 0.0) * 0.048) * 0.30;
    mediump float contact = exp(-max(dOnly, 0.0) * 0.25) * 0.22;
    mediump vec3 shadowOut = baseScene * (1.0 - clamp(softDrop + contact, 0.0, 0.42));
    fragColor = vec4(shadowOut, 1.0);
    return;
  }

  // Tier 3: Active glass & smin bridge zone
  float px = 1.0 / max(uDpr, 1.0);
  float d;
  vec2 grad;
  float press;
  float elevation;
  evalPrimaryFieldWithGrad(p, d, grad, press, elevation);

  // Ambient contact shadow & directional soft shadow directly outside SDF boundary (d > 0)
  float shadowDist = evalPrimaryDist(p - vec2(0.0, 7.0 + elevation * 8.0));
  mediump float softDropShadow = exp(-max(shadowDist, 0.0) * 0.048) * (0.24 + 0.06 * elevation);
  mediump float contactShadow = exp(-max(d, 0.0) * 0.25) * 0.22;
  mediump float totalShadow = clamp(softDropShadow + contactShadow, 0.0, 0.42);
  mediump vec3 shadowedBg = baseScene * (1.0 - totalShadow);

  // Early exit for exterior corner pixels inside glassBand
  if (d > px * 1.5) {
    fragColor = vec4(shadowedBg, 1.0);
    return;
  }

  // C2-smooth Convex Lens Bevel profile: smoothly reaches 0.0 slope at inner edge (zero diagonal crease)
  float distIn = max(-d, 0.0);
  float bw = max(uBevelWidth, 1.0);
  float t = clamp(distIn / bw, 0.0, 1.0);
  float x = 1.0 - smoothstep(0.0, 1.0, t);
  float bezelSlope = (0.94 * x) / sqrt(max(1.0 - 0.94 * x * x, 0.025));
  float slope = bezelSlope * uBevelCurvature * (1.0 + press * 0.28);

  // Convert screen-space Y-down gradient into view-space Y-up normal
  vec2 n2d = vec2(grad.x, -grad.y) * slope;
  vec3 N = normalize(vec3(n2d, 1.0));

  // Nested raised inner glass shapes (active nav pill, slider thumb, toggle bead)
  float innerMask = 0.0;
  float innerBoost = 0.0;
  mediump float innerRimShadow = 0.0;
  float innerDistIn = 0.0;
  if (uInnerCount > 0) {
    float id;
    vec2 igrad;
    float iPress;
    evalInnerFieldWithGrad(p, id, igrad, iPress, innerBoost);
    innerMask = 1.0 - smoothstep(-px * 0.75, px * 0.75, id);
    innerRimShadow = smoothstep(7.0, 0.0, max(id, 0.0)) * (1.0 - innerMask) * 0.14;
    innerDistIn = max(-id, 0.0);

    if (innerMask > 0.001) {
      float it = clamp(innerDistIn / 12.0, 0.0, 1.0);
      float ix = 1.0 - smoothstep(0.0, 1.0, it);
      float iSlope = ((0.90 * ix) / sqrt(max(1.0 - 0.90 * ix * ix, 0.04))) * 0.85 * (1.0 + iPress * 0.35);
      vec3 N_inner = normalize(vec3(vec2(igrad.x, -igrad.y) * iSlope, 1.0));
      N = normalize(mix(N, N_inner, innerMask * 0.85));
    }
  }

  // Snell's Law Refraction + Edge-Weighted Chromatic Dispersion
  vec3 I = vec3(0.0, 0.0, -1.0);
  vec3 V = vec3(0.0, 0.0, 1.0);

  float edgeSteepness = clamp(smoothstep(0.03, 0.65, length(N.xy)) * 0.72 + x * x * 0.42, 0.0, 1.0);
  float dispDelta = uDispersion * 0.045 * edgeSteepness;

  float iorR = max(uIOR - dispDelta, 1.0);
  float iorG = max(uIOR, 1.0);
  float iorB = max(uIOR + dispDelta, 1.0);

  vec3 refrR = refract(I, N, 1.0 / iorR);
  vec3 refrG = refract(I, N, 1.0 / iorG);
  vec3 refrB = refract(I, N, 1.0 / iorB);

  float thickness = (18.0 + bw * 0.82) * (1.0 - 0.16 * press) + innerMask * 8.0;
  vec2 offR = (refrR.xy / max(abs(refrR.z), 0.22)) * thickness;
  vec2 offG = (refrG.xy / max(abs(refrG.z), 0.22)) * thickness;
  vec2 offB = (refrB.xy / max(abs(refrB.z), 0.22)) * thickness;

  vec2 uvR = clamp(vUv + offR / uResolution, vec2(0.001), vec2(0.999));
  vec2 uvG = clamp(vUv + offG / uResolution, vec2(0.001), vec2(0.999));
  vec2 uvB = clamp(vUv + offB / uResolution, vec2(0.001), vec2(0.999));

  // Zero-cost crystal path when uFrost == 0% (3 taps total)
  mediump vec3 refractedCol;
  if (uFrost <= 0.005) {
    refractedCol = vec3(
      texture(uSceneTex, uvR).r,
      texture(uSceneTex, uvG).g,
      texture(uSceneTex, uvB).b
    );
  } else {
    float localFrost = clamp(uFrost * (1.0 - 0.28 * edgeSteepness) + innerMask * 0.08, 0.0, 1.0);
    mediump vec3 centerFrost = sampleFrostedHex(uvG, localFrost);
    mediump float rEdge = texture(uSceneTex, uvR).r;
    mediump float bEdge = texture(uSceneTex, uvB).b;
    mediump float edgeChromaBlend = edgeSteepness * (1.0 - localFrost * 0.55);
    refractedCol = vec3(
      mix(centerFrost.r, rEdge, edgeChromaBlend),
      centerFrost.g,
      mix(centerFrost.b, bEdge, edgeChromaBlend)
    );
  }

  // Local luminance check: 1 tap from uBlurTex when frost active, or 4-tap wide cross when frost is 0%
  mediump vec3 localBg;
  if (uUseBlurTex > 0.5) {
    localBg = texture(uBlurTex, vUv).rgb;
  } else {
    vec2 wide = vec2(24.0) / uResolution;
    localBg = 0.25 * (
      texture(uSceneTex, clamp(vUv + vec2( wide.x, 0.0), vec2(0.001), vec2(0.999))).rgb +
      texture(uSceneTex, clamp(vUv + vec2(-wide.x, 0.0), vec2(0.001), vec2(0.999))).rgb +
      texture(uSceneTex, clamp(vUv + vec2(0.0,  wide.y), vec2(0.001), vec2(0.999))).rgb +
      texture(uSceneTex, clamp(vUv + vec2(0.0, -wide.y), vec2(0.001), vec2(0.999))).rgb
    );
  }
  mediump float bgLum = dot(localBg, vec3(0.2126, 0.7152, 0.0722));

  // Adaptive tinting: crisp legible interior without diagonal artifacts
  mediump vec3 lightTint = vec3(0.96, 0.98, 1.0);
  mediump vec3 darkTint = vec3(0.14, 0.17, 0.24);
  mediump vec3 adaptiveBody = mix(lightTint, darkTint, smoothstep(0.55, 0.92, bgLum) * 0.35);
  mediump float bodyMix = mix(0.09, 0.16, smoothstep(0.15, 0.85, bgLum)) + innerMask * (0.14 + 0.10 * innerBoost);
  mediump vec3 glassCol = mix(refractedCol, adaptiveBody, clamp(bodyMix, 0.0, 0.40));
  glassCol *= (1.0 - innerRimShadow);

  // Schlick Fresnel grazing reflections
  mediump float ndotv = clamp(dot(N, V), 0.0, 1.0);
  mediump float f1 = 1.0 - ndotv;
  mediump float f2 = f1 * f1;
  mediump float fresnel = f2 * f2 * f1;
  mediump float rimBand = (1.0 - smoothstep(0.0, 3.5, distIn)) * 0.78 + fresnel * 1.15;

  // Calm static architectural overhead key highlight
  vec3 L_key = normalize(vec3(-0.32, 0.58, 1.0));
  vec3 H_key = normalize(L_key + V);
  mediump float specKey = pow(max(dot(N, H_key), 0.0), 72.0) * 0.42 * (0.20 + 0.80 * edgeSteepness);

  // Subtle internal caustic glow along opposite bevel edge
  mediump float c1 = max(dot(N, normalize(vec3(0.35, -0.60, 0.72))), 0.0);
  mediump float c2 = c1 * c1;
  mediump float caustic = (c2 * c2 * c2) * edgeSteepness * 0.24;

  // Crisp edge rim illumination adapted to local background luminance
  mediump float edgeContrast = mix(0.95, 0.62, smoothstep(0.5, 0.9, bgLum));
  glassCol += vec3(0.94, 0.97, 1.0) * rimBand * 0.44 * edgeContrast;
  glassCol += vec3(1.0, 0.99, 0.97) * specKey;
  glassCol += vec3(0.75, 0.88, 1.0) * caustic;

  // Inner raised glass pill crisp rim
  if (innerMask > 0.01) {
    mediump float innerEdge = innerMask * (1.0 - smoothstep(0.0, 2.2, innerDistIn));
    glassCol += vec3(1.0) * innerEdge * 0.34;
  }

  // Exact 1-physical-pixel smoothstep anti-aliasing along SDF perimeter
  mediump float mask = 1.0 - smoothstep(-px * 0.75, px * 0.75, d);
  mediump vec3 finalCol = mix(shadowedBg, clamp(glassCol, 0.0, 1.0), mask);

  fragColor = vec4(finalCol, 1.0);
}
`;
