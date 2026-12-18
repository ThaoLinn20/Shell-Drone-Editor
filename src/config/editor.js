export const CANONICAL_COLOR_PALETTE = [
  { key: 'red', hex: '#ff3333' },
  { key: 'orange', hex: '#ff7b00' },
  { key: 'gold', hex: '#ffd700' },
  { key: 'white', hex: '#ffffff' },
  { key: 'blue', hex: '#00bfff' },
  { key: 'green', hex: '#4dfb4d' },
  { key: 'purple', hex: '#b567ff' },
  { key: 'pink', hex: '#ff9fcf' }
];

export const editorConfig = {
  gizmo: {
    // Step sizes for keyboard shortcuts (Ctrl + Arrow)
    keyboardTranslateStep: 1.0,  // in meters / grid units (default: 1.0)
    keyboardScaleStep: 1.10,     // multiplier factor (default: 1.10 = +10% size)
    keyboardRotateStep: 15,      // in degrees (default: 15)

    // Step size for UI inputs (Scale X, Y, Z in properties panels)
    uiScaleInputStep: 0.05       // default: 0.05
  },
  timeline: {
    groupColor: '#22c55e',
    doubleClickMs: 350,
    minAudioDuration: 0.2
  },
  inspector: {
    tooltipHoverDelayMs: 280,
    tooltipOffsetPx: 10
  },
  favorites: {
    storageKey: 'fdshow_item_pins_v1',
    starColor: '#fbbf24',
    starMutedColor: '#64748b'
  },
  colorMap: Object.fromEntries(
    CANONICAL_COLOR_PALETTE.map((entry) => [entry.key, entry.hex])
  )
};
