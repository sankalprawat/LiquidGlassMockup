export const KAWASE_DOWNSAMPLE_FRAGMENT = /* glsl */ `
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTexture;
uniform vec2 uTexelSize;
uniform float uOffset;

void main() {
  vec2 hp = uTexelSize * uOffset;
  vec4 sum = texture(uTexture, vUv) * 4.0;
  sum += texture(uTexture, clamp(vUv + vec2(-hp.x, -hp.y), 0.001, 0.999));
  sum += texture(uTexture, clamp(vUv + vec2( hp.x, -hp.y), 0.001, 0.999));
  sum += texture(uTexture, clamp(vUv + vec2(-hp.x,  hp.y), 0.001, 0.999));
  sum += texture(uTexture, clamp(vUv + vec2( hp.x,  hp.y), 0.001, 0.999));
  fragColor = sum * 0.125;
}
`;

export const KAWASE_UPSAMPLE_FRAGMENT = /* glsl */ `
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTexture;
uniform vec2 uTexelSize;
uniform float uOffset;

void main() {
  vec2 hp = uTexelSize * uOffset;
  vec4 sum = vec4(0.0);
  sum += texture(uTexture, clamp(vUv + vec2(-hp.x * 2.0, 0.0), 0.001, 0.999));
  sum += texture(uTexture, clamp(vUv + vec2( hp.x * 2.0, 0.0), 0.001, 0.999));
  sum += texture(uTexture, clamp(vUv + vec2(0.0, -hp.y * 2.0), 0.001, 0.999));
  sum += texture(uTexture, clamp(vUv + vec2(0.0,  hp.y * 2.0), 0.001, 0.999));
  sum += texture(uTexture, clamp(vUv + vec2(-hp.x, -hp.y), 0.001, 0.999)) * 2.0;
  sum += texture(uTexture, clamp(vUv + vec2( hp.x, -hp.y), 0.001, 0.999)) * 2.0;
  sum += texture(uTexture, clamp(vUv + vec2(-hp.x,  hp.y), 0.001, 0.999)) * 2.0;
  sum += texture(uTexture, clamp(vUv + vec2( hp.x,  hp.y), 0.001, 0.999)) * 2.0;
  fragColor = sum / 12.0;
}
`;
