import { Vector2, type Camera, type Scene, type WebGLRenderer } from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import type { BloomSettings } from "@/types/scene";

export const DEFAULT_BLOOM: BloomSettings = { enabled: false, strength: 0.5, radius: 0.2, threshold: 1 };

/**
 * Bloom (glow) around bright pixels: neon / emissive materials, lamps.
 * Uses three's own UnrealBloomPass (no extra dependency). The scene is
 * rendered in HDR, so emissive strength above ~1 is what glows; the
 * OutputPass then applies the renderer's tone mapping and sRGB output.
 *
 * One instance per target: the viewport keeps one, the exporter makes its own.
 */
export class BloomRenderer {
  private composer: EffectComposer;
  private renderPass: RenderPass;
  private bloomPass: UnrealBloomPass;
  private width = 0;
  private height = 0;

  constructor(gl: WebGLRenderer) {
    this.composer = new EffectComposer(gl);
    this.composer.setPixelRatio(1); // sizes below are in device pixels
    this.renderPass = new RenderPass(undefined as unknown as Scene, undefined as unknown as Camera);
    this.bloomPass = new UnrealBloomPass(new Vector2(256, 256), DEFAULT_BLOOM.strength, DEFAULT_BLOOM.radius, DEFAULT_BLOOM.threshold);
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
  }

  /** Render `scene` from `camera` with bloom, to the screen at width×height device pixels. */
  render(scene: Scene, camera: Camera, width: number, height: number, s: BloomSettings) {
    if (width !== this.width || height !== this.height) {
      this.width = width;
      this.height = height;
      this.composer.setSize(width, height);
    }
    this.renderPass.scene = scene;
    this.renderPass.camera = camera;
    this.bloomPass.strength = s.strength;
    this.bloomPass.radius = s.radius;
    this.bloomPass.threshold = s.threshold;
    this.composer.render();
  }

  dispose() {
    this.bloomPass.dispose();
    this.composer.dispose();
  }
}
