import { execFile } from "node:child_process";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import sharp from "sharp";

const execFileAsync = promisify(execFile);

const VISION_EDGE = 1920;
const VISION_BYTES = 5_000_000;
const ORIGINAL_EDGE = 2400;
const THUMB_EDGE = 800;
const CROP_EDGE = 800;
const RASTER = new Set([".jpg", ".jpeg", ".png", ".webp"]);

// Callers run photoMetadata on these original bytes before re-encoding; sharp output drops EXIF.
// shortcut: HEIC only via macOS sips, untested without a fixture — add one when a sample is checked in.

export async function readPhoto(filePath: string): Promise<{ bytes: Uint8Array; path: string }> {
  const ext = path.extname(filePath).toLowerCase();
  const bytes = ext === ".heic" ? await heicToJpeg(filePath) : RASTER.has(ext) ? new Uint8Array(await readFile(filePath)) : null;
  if (!bytes) throw new Error(`unsupported image: ${ext || filePath}`);
  await sharp(bytes).metadata();
  return { bytes, path: filePath };
}

async function heicToJpeg(filePath: string): Promise<Uint8Array> {
  if (process.platform !== "darwin") throw new Error("HEIC conversion needs macOS sips");
  const dir = await mkdtemp(path.join(tmpdir(), "typescene-"));
  const out = path.join(dir, "photo.jpg");
  try {
    await execFileAsync("sips", ["-s", "format", "jpeg", filePath, "--out", out]);
    return new Uint8Array(await readFile(out));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function pixelSize(meta: { width?: number; height?: number; orientation?: number }) {
  const width = meta.width ?? 1;
  const height = meta.height ?? 1;
  return (meta.orientation ?? 1) >= 5 ? { width: height, height: width } : { width, height };
}

async function sizedJpeg(input: Uint8Array, edge: number, quality: number) {
  const { width: w, height: h } = pixelSize(await sharp(input).metadata());
  const scale = Math.min(1, edge / Math.max(w, h));
  const width = Math.max(1, Math.round(w * scale));
  const height = Math.max(1, Math.round(h * scale));
  const jpeg = new Uint8Array(
    await sharp(input).rotate().resize(width, height, { fit: "fill" }).jpeg({ quality, mozjpeg: false }).toBuffer(),
  );
  return { jpeg, width, height };
}

export async function visionJpeg(input: Uint8Array): Promise<Uint8Array> {
  let quality = 92;
  let { jpeg } = await sizedJpeg(input, VISION_EDGE, quality);
  while (jpeg.byteLength > VISION_BYTES && quality > 40) {
    quality -= 8;
    jpeg = (await sizedJpeg(input, VISION_EDGE, quality)).jpeg;
  }
  if (jpeg.byteLength > VISION_BYTES) throw new Error("vision jpeg exceeds 5MB");
  return jpeg;
}

export async function exportOriginal(input: Uint8Array): Promise<{ jpeg: Uint8Array; width: number; height: number }> {
  return sizedJpeg(input, ORIGINAL_EDGE, 92);
}

export async function exportThumb(originalJpeg: Uint8Array): Promise<Uint8Array> {
  return (await sizedJpeg(originalJpeg, THUMB_EDGE, 92)).jpeg;
}

export async function exportCrop(input: Uint8Array, bbox: [number, number, number, number]): Promise<Uint8Array> {
  const { width: iw, height: ih } = pixelSize(await sharp(input).metadata());
  const left = Math.max(0, Math.min(Math.max(0, iw - 1), Math.round(bbox[0])));
  const top = Math.max(0, Math.min(Math.max(0, ih - 1), Math.round(bbox[1])));
  const width = Math.max(1, Math.min(iw - left, Math.round(bbox[2])));
  const height = Math.max(1, Math.min(ih - top, Math.round(bbox[3])));
  const scale = Math.min(1, CROP_EDGE / Math.max(width, height));
  const outW = Math.max(1, Math.round(width * scale));
  const outH = Math.max(1, Math.round(height * scale));
  return new Uint8Array(
    await sharp(input).rotate().extract({ left, top, width, height }).resize(outW, outH, { fit: "fill" }).png().toBuffer(),
  );
}
