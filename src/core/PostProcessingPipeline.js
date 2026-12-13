import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';
import { globalEventBus } from './EventBus.js';
import { QUALITY_PROFILES } from '../config/settings.js';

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

    // Apply ACESFilmicToneMapping and linear-to-sRGB output conversion once AFTER HDR bloom
    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);

    this.aaPass = null;
    if (this.config.post.aa.enabled && this.config.post.aa.mode === 'fxaa') {
      this.aaPass = new ShaderPass(FXAAShader);
      this.composer.addPass(this.aaPass);
    }

    this.setSize(width, height, this.renderer.getPixelRatio());
    const initialQuality = typeof localStorage !== 'undefined'
      ? (localStorage.getItem('graphics_quality') || 'medium')
      : 'medium';
    this.setGraphicsQuality(initialQuality);

    this.unsubscribeQuality = globalEventBus.on(
      'graphics:quality',
      (quality) => {
        this.setGraphicsQuality(quality);
      }
    );
  }

  setGraphicsQuality(quality) {
    const profile = QUALITY_PROFILES[quality] || QUALITY_PROFILES.medium;

    if (this.bloomPass) {
      this.bloomPass.enabled = (quality !== 'low');
    }
    if (this.aaPass) {
      this.aaPass.enabled = Boolean(profile.fxaaEnabled);
    }

    if (
      this.renderer
      && typeof this.renderer.setPixelRatio === 'function'
      && typeof window !== 'undefined'
    ) {
      const nextPixelRatio = Math.min(
        window.devicePixelRatio || 1,
        profile.pixelRatioCap
      );
      this.renderer.setPixelRatio(nextPixelRatio);
      this.setSize(
        window.innerWidth || 1,
        window.innerHeight || 1,
        nextPixelRatio
      );
    }
  }

  dispose() {
    if (typeof this.unsubscribeQuality === 'function') {
      this.unsubscribeQuality();
      this.unsubscribeQuality = null;
    }
  }

  setSize(width, height, pixelRatio) {
    this.composer.setSize(width, height);
    this.composer.setPixelRatio(pixelRatio);

    if (this.aaPass) {
      const resolution = this.aaPass.material.uniforms.resolution.value;
      resolution.x = 1 / (width * pixelRatio);
      resolution.y = 1 / (height * pixelRatio);
    }
  }

  render() {
    this.composer.render();
  }
}
