import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

export const LensGlareShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTexelSize: { value: new THREE.Vector2(1 / 1920, 1 / 1080) },
    uIntensity: { value: 0.30 },
    uThreshold: { value: 1.18 },
    uStreakLength: { value: 44.0 },
    uStarburstLength: { value: 24.0 },
    uStarburstWeight: { value: 0.68 }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uTexelSize;
    uniform float uIntensity;
    uniform float uThreshold;
    uniform float uStreakLength;
    uniform float uStarburstLength;
    uniform float uStarburstWeight;

    varying vec2 vUv;

    vec3 extractPeak(vec3 color, float threshold) {
      float lum = dot(color, vec3(0.2126, 0.7152, 0.0722));
      float knee = max(0.001, threshold * 0.30);
      float soft = clamp(lum - threshold + knee, 0.0, 2.0 * knee);
      soft = (soft * soft) / (4.0 * knee);
      float contrib = max(soft, lum - threshold) / max(lum, 0.0001);
      return min(color * max(0.0, contrib), vec3(6.5));
    }

    void main() {
      vec4 baseSample = texture2D(tDiffuse, vUv);
      if (uIntensity <= 0.001) {
        gl_FragColor = baseSample;
        return;
      }

      // 1. Horizontal Anamorphic Cinema Streak (progressive spacing avoids dotted taps)
      vec3 streakAccum = vec3(0.0);
      float streakWeightSum = 0.0;
      const int STREAK_TAPS = 14;
      for (int i = 1; i <= STREAK_TAPS; i++) {
        float t = float(i) / float(STREAK_TAPS);
        float px = (t * t * 0.62 + t * 0.38) * uStreakLength;
        vec2 offset = vec2(px * uTexelSize.x, 0.0);
        float w = exp(-t * 3.8);

        vec3 sPos = extractPeak(texture2D(tDiffuse, clamp(vUv + offset, 0.001, 0.999)).rgb, uThreshold);
        vec3 sNeg = extractPeak(texture2D(tDiffuse, clamp(vUv - offset, 0.001, 0.999)).rgb, uThreshold);

        // Subtle cool-glass anamorphic tint toward outer tips while preserving burst hue near core
        vec3 glassTint = mix(vec3(1.0), vec3(0.84, 0.94, 1.14), t * 0.38);
        streakAccum += (sPos + sNeg) * w * glassTint;
        streakWeightSum += w * 2.0;
      }
      vec3 anamorphicStreak = streakAccum / max(streakWeightSum, 0.001);

      // 2. Delicate 6-Point Optical Starburst (+60 deg and -60 deg paired with horizontal streak)
      vec3 starAccum = vec3(0.0);
      float starWeightSum = 0.0;
      const int STAR_TAPS = 8;
      vec2 diagA = vec2(uTexelSize.x * 0.5, uTexelSize.y * 0.8660254);
      vec2 diagB = vec2(uTexelSize.x * 0.5, -uTexelSize.y * 0.8660254);
      for (int j = 1; j <= STAR_TAPS; j++) {
        float t = float(j) / float(STAR_TAPS);
        float px = (t * t * 0.58 + t * 0.42) * uStarburstLength;
        float w = exp(-t * 4.0);

        vec2 offA = diagA * px;
        vec2 offB = diagB * px;

        vec3 a1 = extractPeak(texture2D(tDiffuse, clamp(vUv + offA, 0.001, 0.999)).rgb, uThreshold);
        vec3 a2 = extractPeak(texture2D(tDiffuse, clamp(vUv - offA, 0.001, 0.999)).rgb, uThreshold);
        vec3 b1 = extractPeak(texture2D(tDiffuse, clamp(vUv + offB, 0.001, 0.999)).rgb, uThreshold);
        vec3 b2 = extractPeak(texture2D(tDiffuse, clamp(vUv - offB, 0.001, 0.999)).rgb, uThreshold);

        starAccum += (a1 + a2 + b1 + b2) * w;
        starWeightSum += w * 4.0;
      }
      vec3 starburst = starAccum / max(starWeightSum, 0.001);

      vec3 glare = (anamorphicStreak + starburst * uStarburstWeight) * uIntensity;
      gl_FragColor = vec4(baseSample.rgb + glare, baseSample.a);
    }
  `
};

export function createLensGlarePass(config = {}) {
  const pass = new ShaderPass(LensGlareShader);
  pass.enabled = config.enabled !== false;
  if (config.intensity !== undefined) {
    pass.uniforms.uIntensity.value = Number(config.intensity);
  }
  if (config.threshold !== undefined) {
    pass.uniforms.uThreshold.value = Number(config.threshold);
  }
  if (config.streakLength !== undefined) {
    pass.uniforms.uStreakLength.value = Number(config.streakLength);
  }
  if (config.starburstLength !== undefined) {
    pass.uniforms.uStarburstLength.value = Number(config.starburstLength);
  }
  if (config.starburstWeight !== undefined) {
    pass.uniforms.uStarburstWeight.value = Number(config.starburstWeight);
  }
  return pass;
}
