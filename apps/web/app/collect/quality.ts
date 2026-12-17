export const SEVERE_LOW_RES_PX = 64;
export const LOW_RES_PX = 120;
export const BLUR_SAMPLE_SIZE = 64;
export const BLUR_VARIANCE_FLOOR = 180;

export type CropQualityLevel = "good" | "low-res" | "very-low-res" | "blurry";

export type CropQuality = {
  level: CropQualityLevel;
  width: number;
  height: number;
  minEdge: number;
  badge: "過小" | "低清" | "模糊" | null;
  message: string | null;
};

/**
 * Compute contrast-normalized 3x3 Laplacian variance on an RGBA buffer of size `width x height`.
 * Normalizing by the [p5, p95] luminance range keeps low-contrast stone/metal carvings from false-triggering.
 * Returns null if the patch has virtually no contrast (e.g. empty uniform region).
 */
export function computeNormalizedLaplacianVariance(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): number | null {
  const total = width * height;
  if (width < 8 || height < 8 || rgba.length < total * 4) return null;

  const lum = new Float32Array(total);
  const hist = new Uint32Array(256);
  for (let i = 0; i < total; i++) {
    const o = i * 4;
    const y = 0.299 * rgba[o] + 0.587 * rgba[o + 1] + 0.114 * rgba[o + 2];
    lum[i] = y;
    hist[Math.max(0, Math.min(255, Math.round(y)))]++;
  }

  const p5Target = Math.floor(total * 0.05);
  const p95Target = Math.floor(total * 0.95);
  let acc = 0;
  let p5 = 0;
  let p95 = 255;
  let foundP5 = false;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (!foundP5 && acc >= p5Target) {
      p5 = v;
      foundP5 = true;
    }
    if (acc >= p95Target) {
      p95 = v;
      break;
    }
  }

  const range = p95 - p5;
  if (range < 18) return null;
  const scale = 255 / range;
  for (let i = 0; i < total; i++) {
    const norm = (lum[i] - p5) * scale;
    lum[i] = norm < 0 ? 0 : norm > 255 ? 255 : norm;
  }

  let count = 0;
  let sum = 0;
  let sumSq = 0;
  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    for (let x = 1; x < width - 1; x++) {
      const idx = row + x;
      const lap = 4 * lum[idx] - lum[idx - 1] - lum[idx + 1] - lum[idx - width] - lum[idx + width];
      count++;
      sum += lap;
      sumSq += lap * lap;
    }
  }
  if (!count) return null;
  const mean = sum / count;
  return sumSq / count - mean * mean;
}

export function evaluateCropQuality(
  width: number,
  height: number,
  laplacianVariance?: number | null,
): CropQuality {
  const w = Math.max(0, Math.round(width));
  const h = Math.max(0, Math.round(height));
  const minEdge = Math.min(w, h);

  if (minEdge < SEVERE_LOW_RES_PX) {
    return {
      level: "very-low-res",
      width: w,
      height: h,
      minEdge,
      badge: "過小",
      message: "裁切像素過低，放大後筆畫細節會模糊。",
    };
  }

  if (minEdge < LOW_RES_PX) {
    return {
      level: "low-res",
      width: w,
      height: h,
      minEdge,
      badge: "低清",
      message: "解像度偏低。",
    };
  }

  if (typeof laplacianVariance === "number" && laplacianVariance < BLUR_VARIANCE_FLOOR) {
    return {
      level: "blurry",
      width: w,
      height: h,
      minEdge,
      badge: "模糊",
      message: "影像可能失焦或模糊。",
    };
  }

  return {
    level: "good",
    width: w,
    height: h,
    minEdge,
    badge: null,
    message: null,
  };
}
