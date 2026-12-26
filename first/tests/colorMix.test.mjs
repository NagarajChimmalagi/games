import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COLOR_MASKS, COLOR_NAMES, COLOR_PALETTE, maskForColor, nameForMask,
  tintMaskFor, mixMasks, paletteForMask,
} from '../src/engine/ColorMix.js';

test('colour mixing: primaries OR together into the taught secondary set', () => {
  assert.equal(mixMasks(maskForColor('red'), maskForColor('yellow')), COLOR_MASKS.orange);
  assert.equal(mixMasks(maskForColor('yellow'), maskForColor('blue')), COLOR_MASKS.green);
  assert.equal(mixMasks(maskForColor('red'), maskForColor('blue')), COLOR_MASKS.purple);
  assert.equal(mixMasks(mixMasks(1, 2), 4), 7); // sun white
  assert.equal(nameForMask(7), 'white');
  assert.equal(nameForMask(0), 'white');
});

test('mixing is commutative, idempotent and empty for white', () => {
  for (let a = 0; a < 8; a++) {
    assert.equal(mixMasks(a, 0), a);
    for (let b = 0; b < 8; b++) {
      assert.equal(mixMasks(a, b), mixMasks(b, a));
      assert.equal(mixMasks(a, b), (a | b) & 7);
    }
  }
});

test('unknown light colour is rejected loudly', () => {
  assert.throws(() => maskForColor('infrared'), RangeError);
  assert.equal(tintMaskFor('white'), 0);
  assert.equal(tintMaskFor('red'), 1);
  assert.equal(tintMaskFor('green'), 6);
});

test('palette has one entry per mask with css + glow', () => {
  assert.equal(COLOR_PALETTE.length, 8);
  assert.equal(COLOR_NAMES.length, 8);
  for (let m = 0; m < 8; m++) {
    assert.match(paletteForMask(m).css, /^#[0-9a-f]{6}$/i);
  }
});
