/**
 * Stylised stained-glass colour algebra.
 *
 * A beam starts as neutral white (mask 0). Each tint sheet ORs one primary
 * channel into the mask: red = 1, yellow = 2, blue = 4. This yields the exact
 * puzzle set the game teaches:
 *
 *   red + yellow = orange (3)   yellow + blue = green (6)
 *   red + blue   = purple (5)   red + yellow + blue = white (7)
 *
 * Masks 0 and 7 are both visually white but remain distinct internally, so a
 * white lantern accepts a triple-filtered "sun white" beam as well.
 */
export const COLOR_MASKS = Object.freeze({
  white: 0,
  red: 1,
  yellow: 2,
  orange: 3,
  blue: 4,
  purple: 5,
  green: 6,
});

/** Mask by index. 7 is "sun white" (all three primaries present). */
export const COLOR_NAMES = Object.freeze([
  'white', 'red', 'yellow', 'orange', 'blue', 'purple', 'green', 'white',
]);

export const PRIMARIES = Object.freeze(['red', 'yellow', 'blue']);

/** Visual palette used by the renderer, audio and UI. */
export const COLOR_PALETTE = Object.freeze([
  Object.freeze({ core: '#fffdf2', glow: '#ffe9a8', deep: '#e8b65a', css: '#fff4d6' }), // 0 white
  Object.freeze({ core: '#fff1e6', glow: '#ff7568', deep: '#d94242', css: '#ef6258' }), // 1 red
  Object.freeze({ core: '#fffbe0', glow: '#ffe066', deep: '#e0a51e', css: '#f5cb45' }), // 2 yellow
  Object.freeze({ core: '#fff3dd', glow: '#ffab5e', deep: '#de7426', css: '#f59a4a' }), // 3 orange
  Object.freeze({ core: '#eef5ff', glow: '#69a2ff', deep: '#2f5fce', css: '#5f91ec' }), // 4 blue
  Object.freeze({ core: '#f8edff', glow: '#bb7aff', deep: '#7f45bd', css: '#a56ade' }), // 5 purple
  Object.freeze({ core: '#efffe9', glow: '#7ee08a', deep: '#2f9a58', css: '#5fc47b' }), // 6 green
  Object.freeze({ core: '#fffef7', glow: '#fff0c2', deep: '#d7b76f', css: '#fff7e2' }), // 7 sun white
]);

export function maskForColor(name) {
  if (name === 'white') return 0;
  const mask = COLOR_MASKS[name];
  if (mask === undefined) throw new RangeError(`Unknown light colour "${name}"`);
  return mask;
}

export function nameForMask(mask) {
  return COLOR_NAMES[mask & 7];
}

export function tintMaskFor(color) {
  return COLOR_MASKS[color] ?? 0;
}

export function mixMasks(a, b) {
  return (a | b) & 7;
}

export function paletteForMask(mask) {
  return COLOR_PALETTE[mask & 7];
}
