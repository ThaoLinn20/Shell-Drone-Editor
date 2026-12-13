import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { createLensGlarePass } from './LensGlarePass.js';

export class PostProcessingPipeline {
  constructor(renderer, scene, camera, config) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.config = config;

    const isWebGL2 = Boolean(this.renderer?.capabilities?.isWebGL2);
    const width = (typeof window !== 'undefined' && window.innerWidth) ? window.innerWidth : 1;
    const height = (typeof window !== 'undefined' && window.innerHeight) ? window.innerHeight : 1;
    const renderTarget = new THREE.WebGLRenderTarget(
      width,
      height,
      {
        type: isWebGL2 ? THREE.HalfFloatType : THREE.UnsignedByteType
      }
    );

    this.composer = new EffectComposer(this.renderer, renderTarget);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);

    this.bloomPass = null;
    if (this.config.post.bloom.enabled) {
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(width, height),
        this.config.post.bloom.strength,
        this.config.post.bloom.radius,
        this.config.post.bloom.threshold
      );
      this.composer.addPass(this.bloomPass);
    }

    // Linear HDR optical glare (anamorphic streak + subtle starburst) BEFORE tone mapping
    this.lensGlarePass = null;
    if (this.config.post.lensGlare) {
      this.lensGlarePass = createLensGlarePass(this.config.post.lensGlare);
      this.composer.addPass(this.lensGlarePass);
    }

    // Apply ACESFilmicToneMapping and linear-to-sRGB output conversion once AFTER HDR bloom
    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);

    this.setSize(width, height, this.renderer.getPixelRatio());
  }

  setGraphicsQuality() {
    // Pixel ratio cap is owned by Renderer and bloomPass.enabled is owned by the bloom_enabled setting.
  }

  dispose() {}

  setSize(width, height, pixelRatio) {
    this.composer.setSize(width, height);
    this.composer.setPixelRatio(pixelRatio);

    if (this.lensGlarePass?.uniforms?.uTexelSize) {
      this.lensGlarePass.uniforms.uTexelSize.value.set(
        1 / Math.max(1, width * pixelRatio),
        1 / Math.max(1, height * pixelRatio)
      );
    }
  }

  render() {
    this.composer.render();
  }
}
