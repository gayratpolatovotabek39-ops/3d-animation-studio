import { Vector2, type Camera, type Scene, type WebGLRenderer } from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import type { BloomSettings, GradeSettings } from "@/types/scene";

export const DEFAULT_BLOOM: BloomSettings = { enabled: false, strength: 0.5, radius: 0.2, threshold: 1 };

/**
 * Final grading, on the finished (display) image: saturation, contrast,
 * warmth, vignette and a fine animated grain — the painterly film look.
 */
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uVignette: { value: 0 },
    uGrain: { value: 0 },
    uSaturation: { value: 1 },
    uContrast: { value: 1 },
    uWarmth: { value: 0 },
    uTime: { value: 0 },
    uResolution: { value: new Vector2(1, 1) },
  },
  vertexShader: `varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uVignette, uGrain, uSaturation, uContrast, uWarmth, uTime; uniform vec2 uResolution;
varying vec2 vUv;
float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec4 src = texture2D(tDiffuse, vUv);
  vec3 c = src.rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, uSaturation);
  c = (c - 0.5) * uContrast + 0.5;
  c += vec3(0.05, 0.012, -0.05) * uWarmth;
  vec2 d = vUv - 0.5;
  d.x *= uResolution.x / uResolution.y;
  c *= 1.0 - uVignette * smoothstep(0.3, 1.0, length(d) * 1.25);
  float g = h(floor(vUv * uResolution) + fract(uTime * 7.31) * 113.0) - 0.5;
  c += g * uGrain * 0.09;
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), src.a);
}`,
};

/**
 * Post-processing: bloom (glow) around bright pixels and the final grading.
 * Uses three's own passes (no extra dependency). The scene is rendered in
 * HDR, so emissive strength above ~1 is what glows; the OutputPass then
 * applies the renderer's tone mapping and sRGB output, and grading runs last.
 *
 * One instance per target: the viewport keeps one, the exporter makes its own.
 */
export class BloomRenderer {
  private composer: EffectComposer;
  private renderPass: RenderPass;
  private bloomPass: UnrealBloomPass;
  private gradePass: ShaderPass;
  private width = 0;
  private height = 0;

  constructor(gl: WebGLRenderer) {
    this.composer = new EffectComposer(gl);
    this.composer.setPixelRatio(1); // sizes below are in device pixels
    this.renderPass = new RenderPass(undefined as unknown as Scene, undefined as unknown as Camera);
    this.bloomPass = new UnrealBloomPass(new Vector2(256, 256), DEFAULT_BLOOM.strength, DEFAULT_BLOOM.radius, DEFAULT_BLOOM.threshold);
    this.gradePass = new ShaderPass(GradeShader);
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
    this.composer.addPass(this.gradePass);
  }

  /**
   * Render `scene` from `camera` to the screen at width×height device pixels,
   * with bloom and/or grading (each only when its settings are enabled).
   * `time` (seconds) animates the grain.
   */
  render(scene: Scene, camera: Camera, width: number, height: number, s: BloomSettings | undefined, grade?: GradeSettings, time = 0) {
    if (width !== this.width || height !== this.height) {
      this.width = width;
      this.height = height;
      this.composer.setSize(width, height);
    }
    this.renderPass.scene = scene;
    this.renderPass.camera = camera;
    this.bloomPass.enabled = !!s?.enabled;
    if (s) {
      this.bloomPass.strength = s.strength;
      this.bloomPass.radius = s.radius;
      this.bloomPass.threshold = s.threshold;
    }
    this.gradePass.enabled = !!grade?.enabled;
    if (grade) {
      const u = this.gradePass.uniforms;
      u.uVignette.value = grade.vignette;
      u.uGrain.value = grade.grain;
      u.uSaturation.value = grade.saturation;
      u.uContrast.value = grade.contrast;
      u.uWarmth.value = grade.warmth;
      u.uTime.value = time;
      (u.uResolution.value as Vector2).set(width, height);
    }
    this.composer.render();
  }

  dispose() {
    this.bloomPass.dispose();
    this.gradePass.dispose();
    this.composer.dispose();
  }
}
