export const renderingConfig = {
  renderer: {
    antialias: true,
    exposure: 0.98,
    maxPixelRatio: 2
  },
  post: {
    enabled: true,
    particleEdgeSoftness: 0.75,
    bloom: {
      enabled: true,
      strength: 0.32,
      radius: 0.58,
      threshold: 0.68
    },
    lensGlare: {
      enabled: true,
      intensity: 0.18,
      threshold: 1.30,
      streakLength: 32.0,
      starburstLength: 18.0,
      starburstWeight: 0.62
    },
    aa: {
      enabled: false,
      mode: 'fxaa'
    }
  },
  wind: {
    speed: 1.0,
    direction: 25
  },
  smoke: {
    quality: 'medium',
    macroMode: 'auto',
    density: 1.0,
    windSpeed: 1.0,
    windDirection: 25,
    unlimited: false,
    lifespanMultiplier: 1.0,
    hazeConsolidation: true,
    maxLights: 4,
    gpuSimulation: true,
    maxGpuParticles: 35000
  },
  sky: {
    cloudCoverage: 0.55,
    cloudSpeed: 1.0,
    cloudDensity: 1.0,
    cloudScale: 1.0,
    moonDay: 15,
    moonPhase: 'full',
    moonPosition: 0.8,
    moonAltitude: 500,
    moonSize: 85
  },
  performance: {
    fpsThreshold: 70,
    minFrameCount: 40
  },
  camera: {
    mode: 'free',
    speed: 1.0
  },
  water: {
    mirrorEnabled: true,
    reflectionResolution: 'medium',
    resolutionScale: 0.5
  }
};
