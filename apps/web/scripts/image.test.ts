import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import sharp from "./sharp.ts";
import { absoluteMediaUrl, requireBatchCookie, resolveBatchOrigin, resolveCookie, resolveOrigin } from "./http.ts";
import { exportCrop, exportOriginal, exportThumb, readPhoto, visionJpeg } from "./image.ts";

test("resolveOrigin and cookie flags", () => {
  assert.equal(resolveOrigin([]), "http://localhost:5173");
  assert.equal(resolveOrigin(["--origin", "https://typescene.monsoonclub.co"]), "https://typescene.monsoonclub.co");
  assert.equal(resolveBatchOrigin([]), "https://typescene.monsoonclub.co");
  assert.equal(resolveBatchOrigin(["--origin", "http://localhost:5173"]), "http://localhost:5173");
  requireBatchCookie("http://localhost:5173", undefined);
  assert.throws(() => requireBatchCookie("https://typescene.monsoonclub.co", undefined), /TYPESCENE_SESSION/);
  requireBatchCookie("https://typescene.monsoonclub.co", "__Host-session=tok");
  const prev = process.env.TYPESCENE_SESSION;
  process.env.TYPESCENE_SESSION = "from-env";
  assert.equal(resolveCookie([]), "from-env");
  assert.equal(resolveCookie(["--cookie", "from-flag"]), "from-flag");
  delete process.env.TYPESCENE_SESSION;
  assert.equal(resolveCookie([]), undefined);
  if (prev !== undefined) process.env.TYPESCENE_SESSION = prev;
  assert.equal(absoluteMediaUrl("http://localhost:5173", "/api/media/a.jpg"), "http://localhost:5173/api/media/a.jpg");
  assert.equal(absoluteMediaUrl("http://localhost:5173", "https://cdn.example/a.jpg"), "https://cdn.example/a.jpg");
});

test("image helpers cap edges and keep crop aspect", async () => {
  const wide = new Uint8Array(await sharp({
    create: { width: 3000, height: 1000, channels: 3, background: { r: 20, g: 40, b: 60 } },
  }).jpeg().toBuffer());
  const vision = await visionJpeg(wide);
  assert.equal(vision[0], 0xff);
  assert.equal(vision[1], 0xd8);
  assert.ok(vision.byteLength <= 5_000_000);
  const visionMeta = await sharp(vision).metadata();
  assert.equal(Math.max(visionMeta.width ?? 0, visionMeta.height ?? 0), 1920);

  const original = await exportOriginal(wide);
  assert.equal(original.width, 2400);
  assert.equal(original.height, 800);
  const thumb = await exportThumb(original.jpeg);
  const thumbMeta = await sharp(thumb).metadata();
  assert.equal(Math.max(thumbMeta.width ?? 0, thumbMeta.height ?? 0), 800);

  const crop = await exportCrop(wide, [100, 50, 400, 200]);
  assert.equal(crop[0], 0xff);
  assert.equal(crop[1], 0xd8);
  const cropMeta = await sharp(crop).metadata();
  assert.ok((cropMeta.width ?? 0) <= 800 && (cropMeta.height ?? 0) <= 800);
  assert.ok(Math.abs((cropMeta.width ?? 0) * 200 - (cropMeta.height ?? 0) * 400) <= 800 * 3);

  const sideways = new Uint8Array(await sharp({
    create: { width: 40, height: 10, channels: 3, background: "blue" },
  }).jpeg().withMetadata({ orientation: 6 }).toBuffer());
  const upright = await exportOriginal(sideways);
  assert.equal(upright.width, 10);
  assert.equal(upright.height, 40);

  const huge = new Uint8Array(await sharp({
    create: { width: 4000, height: 3000, channels: 3, background: { r: 180, g: 40, b: 20 } },
  }).png().toBuffer());
  const capped = await exportOriginal(huge);
  assert.ok(capped.jpeg.byteLength <= 10_000_000);
  assert.ok(Math.max(capped.width, capped.height) <= 2400);
  const cappedThumb = await exportThumb(capped.jpeg);
  assert.ok(cappedThumb.byteLength <= 1_000_000);
  const cappedCrop = await exportCrop(huge, [0, 0, 4000, 3000]);
  assert.ok(cappedCrop.byteLength <= 2_000_000);
  assert.equal(cappedCrop[0], 0xff);
  assert.equal(cappedCrop[1], 0xd8);

  const dir = await mkdtemp(path.join(tmpdir(), "typescene-photo-"));
  try {
    const photo = path.join(dir, "a.jpg");
    await writeFile(photo, wide);
    const read = await readPhoto(photo);
    assert.equal(read.path, photo);
    assert.equal(read.bytes.byteLength, wide.byteLength);
    await assert.rejects(() => readPhoto(path.join(dir, "a.gif")), /unsupported image/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
