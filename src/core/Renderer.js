import * as THREE from 'three';
import { renderingConfig } from '../config/rendering.js';
import {
  QUALITY_PROFILES,
  resolveQualityProfileKey
} from '../config/settings.js';
import { globalEventBus } from './EventBus.js';

export class Renderer {
  constructor() {
    this.resizeListeners = [];
    this.resizeLocked = false;
    const initialQuality = typeof localStorage !== 'undefined'
      ? (localStorage.getItem('graphics_quality') || 'medium')
      : 'medium';
    const initialProfile = QUALITY_PROFILES[resolveQualityProfileKey(initialQuality)];
    this.maxPixelRatio = initialProfile.pixelRatioCap;
    renderingConfig.renderer.maxPixelRatio = this.maxPixelRatio;

    this.instance = new THREE.WebGLRenderer({
      antialias: renderingConfig.renderer.antialias,
      alpha: false
    });

    this.instance.outputColorSpace = THREE.SRGBColorSpace;
    this.instance.toneMapping = THREE.ACESFilmicToneMapping;
    this.instance.toneMappingExposure = renderingConfig.renderer.exposure;
    this.instance.physicallyCorrectLights = true;

    const width = (typeof window !== 'undefined' && window.innerWidth) ? window.innerWidth : 1;
    const height = (typeof window !== 'undefined' && window.innerHeight) ? window.innerHeight : 1;
    const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) ? window.devicePixelRatio : 1;

    this.instance.setSize(width, height);
    this.instance.setPixelRatio(Math.min(dpr, this.maxPixelRatio));

    if (typeof document !== 'undefined' && document.body) {
      document.body.appendChild(this.instance.domElement);
    }

    this.boundOnResize = this.onResize.bind(this);
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this.boundOnResize);
    }

    this.unsubscribeQuality = globalEventBus.on(
      'graphics:quality',
      (quality) => {
        this.setGraphicsQuality(quality);
      }
    );
  }

  addResizeListener(listener) {
    this.resizeListeners.push(listener);
  }

  setPixelRatioCap(cap) {
    const numericCap = Number(cap);
    if (!Number.isFinite(numericCap) || numericCap <= 0) {
      return;
    }
    this.maxPixelRatio = numericCap;
    renderingConfig.renderer.maxPixelRatio = numericCap;
    if (this.resizeLocked) {
      return;
    }
    this.onResize();
  }

  setGraphicsQuality(quality) {
    const profile = QUALITY_PROFILES[resolveQualityProfileKey(quality)];
    this.setPixelRatioCap(profile.pixelRatioCap);
  }

  onResize() {
    if (this.resizeLocked) {
      return;
    }
    const width = (typeof window !== 'undefined' && window.innerWidth) ? window.innerWidth : 1;
    const height = (typeof window !== 'undefined' && window.innerHeight) ? window.innerHeight : 1;
    const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) ? window.devicePixelRatio : 1;

    this.instance.setSize(width, height);
    this.instance.setPixelRatio(Math.min(dpr, this.maxPixelRatio));

    for (const listener of this.resizeListeners) {
      listener(width, height, this.instance.getPixelRatio());
    }
  }

  dispose() {
    if (typeof window !== 'undefined' && this.boundOnResize) {
      window.removeEventListener('resize', this.boundOnResize);
    }
    if (typeof this.unsubscribeQuality === 'function') {
      this.unsubscribeQuality();
      this.unsubscribeQuality = null;
    }
  }

  render(scene, camera) {
    this.instance.render(scene, camera);
  }
}
