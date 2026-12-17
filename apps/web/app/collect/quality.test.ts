import assert from "node:assert/strict";
import test from "node:test";
import {
  BLUR_SAMPLE_SIZE,
  BLUR_VARIANCE_FLOOR,
  computeNormalizedLaplacianVariance,
  evaluateCropQuality,
} from "./quality.ts";

function makeSyntheticCharacterRgba(fg: number, bg: number): Uint8Array {
  const n = BLUR_SAMPLE_SIZE;
  const rgba = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      // Crisp cross + box strokes simulating a Han character
      const isStroke =
        (x >= 12 && x <= 51 && (y >= 12 && y <= 16 || y >= 30 && y <= 34 || y >= 48 && y <= 52)) ||
        (y >= 12 && y <= 52 && (x >= 30 && x <= 34 || x >= 14 && x <= 18));
      const v = isStroke ? fg : bg;
      const o = (y * n + x) * 4;
      rgba[o] = v;
      rgba[o + 1] = v;
      rgba[o + 2] = v;
      rgba[o + 3] = 255;
    }
  }
  return rgba;
}

function boxBlurRgba(src: Uint8Array, size: number, passes: number): Uint8Array {
  let curr = new Uint8Array(src);
  for (let p = 0; p < passes; p++) {
    const next = new Uint8Array(curr.length);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let sum = 0;
        let count = 0;
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            const nx = Math.min(size - 1, Math.max(0, x + dx));
            const ny = Math.min(size - 1, Math.max(0, y + dy));
            sum += curr[(ny * size + nx) * 4];
            count++;
          }
        }
        const v = Math.round(sum / count);
        const o = (y * size + x) * 4;
        next[o] = v;
        next[o + 1] = v;
        next[o + 2] = v;
        next[o + 3] = 255;
      }
    }
    curr = next;
  }
  return curr;
}

test("evaluateCropQuality flags < 64 px as very-low-res and 64..119 px as low-res", () => {
  assert.equal(evaluateCropQuality(48, 80).level, "very-low-res");
  assert.equal(evaluateCropQuality(48, 80).badge, "過小");
  assert.equal(evaluateCropQuality(96, 140).level, "low-res");
  assert.equal(evaluateCropQuality(96, 140).badge, "低清");
  assert.equal(evaluateCropQuality(180, 180).level, "good");
  assert.equal(evaluateCropQuality(180, 180).badge, null);
});

test("computeNormalizedLaplacianVariance separates sharp high/low-contrast glyphs from blurry ones", () => {
  const sharpHighContrast = computeNormalizedLaplacianVariance(
    makeSyntheticCharacterRgba(240, 20),
    BLUR_SAMPLE_SIZE,
    BLUR_SAMPLE_SIZE,
  );
  const sharpLowContrastStone = computeNormalizedLaplacianVariance(
    makeSyntheticCharacterRgba(150, 115),
    BLUR_SAMPLE_SIZE,
    BLUR_SAMPLE_SIZE,
  );
  const heavilyBlurred = computeNormalizedLaplacianVariance(
    boxBlurRgba(makeSyntheticCharacterRgba(240, 20), BLUR_SAMPLE_SIZE, 3),
    BLUR_SAMPLE_SIZE,
    BLUR_SAMPLE_SIZE,
  );

  assert.ok(sharpHighContrast !== null && sharpHighContrast > BLUR_VARIANCE_FLOOR * 4);
  assert.ok(sharpLowContrastStone !== null && sharpLowContrastStone > BLUR_VARIANCE_FLOOR * 4);
  assert.ok(heavilyBlurred !== null && heavilyBlurred < BLUR_VARIANCE_FLOOR);
  assert.equal(evaluateCropQuality(220, 220, heavilyBlurred).level, "blurry");
  assert.equal(evaluateCropQuality(220, 220, heavilyBlurred).badge, "模糊");
});
