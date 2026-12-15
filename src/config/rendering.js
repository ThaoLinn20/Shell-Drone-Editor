export const renderingConfig = {
  renderer: {
    antialias: true,
    exposure: 1.08,
    maxPixelRatio: 2
  },
  post: {
    enabled: true,
    particleEdgeSoftness: 0.75,
    bloom: {
      enabled: true,
      strength: 0.22,
      radius: 0.65,
      threshold: 1.05
    },
    lensGlare: {
      enabled: true,
      intensity: 0.30,
      threshold: 1.18,
      streakLength: 44.0,
      starburstLength: 24.0,
      starburstWeight: 0.68
    },
    aa: {
      enabled: false,
      mode: 'fxaa'
    }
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
