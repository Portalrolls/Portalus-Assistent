'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const optics = import('../src/renderer/lens-optics.js');

function pixels(width, height, color = () => 0) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const offset = (y * width + x) * 4;
    data.fill(color(x, y), offset, offset + 3);
    data[offset + 3] = 255;
  }
  return { width, height, data };
}

function pixel(image, x, y) {
  const i = (y * image.width + x) * 4;
  return [...image.data.slice(i, i + 4)];
}

function hasSplit(image) {
  return image.data.some((v, i, d) => i % 4 === 0 && d[i + 3] > 240 && Math.abs(v - d[i + 2]) > 15);
}

test('the bevel splits a scene edge, not a flat gray backdrop', async () => {
  const { renderLens, opticalProfile } = await optics;
  const output = pixels(160, 48);
  assert.deepEqual(opticalProfile(0, 12), [0, 0]);
  assert.deepEqual(opticalProfile(12, 12), [0, 0]);
  renderLens(output, pixels(160, 48, () => 135));
  assert.equal(hasSplit(output), false);
  assert.deepEqual(pixel(output, 80, 24), [76, 76, 76, 255]);
  assert.equal(pixel(output, 0, 0)[3], 0);
  renderLens(output, pixels(160, 48, (_, y) => y < 14 ? 20 : 230));
  assert.equal(hasSplit(output), true);
  assert.equal(new Set(pixel(output, 80, 24).slice(0, 3)).size, 1);
});

test('moving the dock focus moves the actual silhouette', async () => {
  const { renderLens } = await optics;
  const output = pixels(220, 52);
  const scene = pixels(220, 52, () => 120);
  renderLens(output, scene, { variant: 'nav', focus: .25 });
  assert.equal(pixel(output, 56, 48)[3], 255);
  assert.equal(pixel(output, 166, 48)[3], 0);
  renderLens(output, scene, { variant: 'nav', focus: .75 });
  assert.equal(pixel(output, 56, 48)[3], 0);
  assert.equal(pixel(output, 166, 48)[3], 255);
});
