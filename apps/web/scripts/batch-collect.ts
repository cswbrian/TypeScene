import assert from "node:assert/strict";
import { access, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { initialSuggestions, isFontTypeSlug, pixels, type Suggestion } from "../app/collect/boxes.ts";
import { photoMetadata } from "../app/collect/metadata.ts";
import { countryFromCityKey } from "../lib/exif.ts";
import sharp from "./sharp.ts";
import { appHeaders, postVision, requireBatchCookie, resolveBatchOrigin, resolveCookie } from "./http.ts";
import { exportCrop, exportOriginal, exportThumb, readPhoto, visionJpeg } from "./image.ts";

const HAN = /^\p{Script=Han}\p{Variation_Selector}?$/u;
const IMAGE_EXT = new Set([".jpg", ".jpeg", ".png", ".webp", ".heic"]);

type VisionBox = {
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  group?: string;
  font_type?: string;
  weight?: number;
  confidence?: number;
};

function identifyOccurrences(boxes: VisionBox[], width: number, height: number) {
  const kept = boxes.filter(box => box.text.trim()).slice(0, 40);
  const suggestions = initialSuggestions(kept.map((box): Suggestion => ({
    x: box.x,
    y: box.y,
    w: box.w,
    h: box.h,
    text: box.text.trim(),
    group: box.group,
    ...(isFontTypeSlug(box.font_type) ? { font_type: box.font_type } : {}),
    ...(typeof box.weight === "number" ? { weight: box.weight } : {}),
    ...(typeof box.confidence === "number" ? { confidence: box.confidence } : {}),
  })));
  const groups = [...new Set(suggestions.map(box => box.group ?? ""))];
  const occurrences = suggestions.map(box => ({
    selected: box.selected,
    label: box.text,
    ocr_raw_char: box.text,
    font_type: box.font_type ?? null,
    bbox: pixels(box, width, height),
    cluster_id: groups.indexOf(box.group ?? ""),
    cluster_label: box.group ?? "",
    box_source: "vision" as const,
  }));
  const status = occurrences.some(row => row.selected && HAN.test(row.label)) ? "identified" : "skipped";
  return { occurrences, status };
}

{
  const mapped = identifyOccurrences([
    { text: "  ", x: 0, y: 0, w: 100, h: 100 },
    { text: "甲", x: 0, y: 0, w: 100, h: 100, group: "b", weight: 0.1, font_type: "nope" },
    { text: "乙", x: 100, y: 80, w: 120, h: 120, group: "a", weight: 0.9, font_type: "kaishu" },
    ...Array.from({ length: 40 }, (_, i) => ({ text: "字", x: 0, y: 0, w: 100, h: 100, group: `g${i}`, weight: 0 })),
  ], 1000, 500);
  assert.equal(mapped.occurrences.length, 40);
  assert.equal(mapped.status, "identified");
  assert.equal(mapped.occurrences[0]?.label, "乙");
  assert.deepEqual(mapped.occurrences[0]?.bbox, [100, 40, 120, 60]);
  assert.equal(mapped.occurrences[0]?.cluster_id, 0);
  assert.equal(mapped.occurrences[1]?.cluster_id, 1);
  assert.equal(mapped.occurrences[1]?.font_type, null);
  assert.equal(identifyOccurrences([{ text: "A", x: 0, y: 0, w: 100, h: 100 }], 100, 100).status, "skipped");
  assert.equal(identifyOccurrences([], 100, 100).status, "skipped");
  const picked = selectedForPublish([
    { selected: false, label: "茶", bbox: [0, 0, 10, 10], cluster_id: 0, cluster_label: "" },
    { selected: true, label: "茶", ocr_raw_char: "茶", bbox: [1, 2, 3, 4], cluster_id: 0, cluster_label: "茶", box_source: "vision", font_type: "kaishu" },
  ]);
  assert.equal(picked.ok && picked.rows.length, 1);
  assert.equal(picked.ok && picked.rows[0]?.bbox[0], 1);
  assert.equal(selectedForPublish([{ selected: true, label: "A", bbox: [1, 2, 3, 4], cluster_id: 0 }]).ok, false);
  assert.equal(selectedForPublish([]).ok, false);
  assert.equal(shouldSkipIdentify("identified", false), true);
  assert.equal(shouldSkipIdentify("identified", true), false);
  assert.equal(shouldSkipIdentify("published", true), true);
  assert.equal(shouldSkipIdentify("duplicate", false), true);
  assert.equal(shouldSkipIdentify("draft", true), true);
  assert.equal(shouldSkipIdentify("skipped", false), false);
  assert.equal(shouldShelve("published"), true);
  assert.equal(shouldShelve("duplicate"), true);
  assert.equal(shouldShelve("draft"), true);
  assert.equal(shouldShelve("identified"), false);
}

function flag(argv: string[], name: string): string | undefined {
  const i = argv.indexOf(name);
  if (i < 0) return undefined;
  const value = argv[i + 1];
  if (!value || value.startsWith("--")) throw new Error(`${name} needs a value`);
  return value;
}

async function collectImages(dir: string, recursive: boolean): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (recursive) out.push(...await collectImages(full, true));
      continue;
    }
    if (entry.isFile() && IMAGE_EXT.has(path.extname(entry.name).toLowerCase())) out.push(full);
  }
  return out.sort();
}

function shouldSkipIdentify(status: string | undefined, force: boolean) {
  // published/duplicate stay put even with --force; that record is the upload.
  if (status === "published" || status === "duplicate" || status === "draft") return true;
  return status === "identified" && !force;
}

function shouldShelve(status: unknown) {
  return status === "published" || status === "duplicate" || status === "draft";
}

async function exists(file: string) {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

async function shelve(image: string, doneDir: string) {
  const name = path.basename(image);
  const dest = path.join(doneDir, name);
  const sidecar = `${image}.typescene.json`;
  if (await exists(dest) || await exists(`${dest}.typescene.json`)) {
    console.error(`${name} already in done/, left in place`);
    return;
  }
  await mkdir(doneDir, { recursive: true });
  await rename(image, dest);
  await rename(sidecar, `${dest}.typescene.json`);
  console.log(`${name} done/`);
}

type PublishRow = {
  label: string;
  ocr_raw_char: string;
  bbox: [number, number, number, number];
  cluster_id: number;
  cluster_label: string;
  box_source: "vision" | null;
  font_type: string | null;
};

function selectedForPublish(occurrences: unknown): { ok: true; rows: PublishRow[] } | { ok: false; error: string } {
  if (!Array.isArray(occurrences)) return { ok: false, error: "bad occurrences" };
  const selected = occurrences.filter(row => row && typeof row === "object" && row.selected);
  if (selected.length < 1 || selected.length > 40) return { ok: false, error: "need 1–40 selected Han labels" };
  const rows: PublishRow[] = [];
  for (const row of selected) {
    const bbox = row.bbox;
    if (
      typeof row.label !== "string" || !HAN.test(row.label) ||
      (row.ocr_raw_char != null && (typeof row.ocr_raw_char !== "string" || row.ocr_raw_char.length > 80)) ||
      !Array.isArray(bbox) || bbox.length !== 4 || bbox.some(n => !Number.isSafeInteger(n)) ||
      !Number.isSafeInteger(row.cluster_id) || row.cluster_id < 0 ||
      (row.cluster_label != null && (typeof row.cluster_label !== "string" || row.cluster_label.length > 160))
    ) return { ok: false, error: "bad occurrence" };
    rows.push({
      label: row.label,
      ocr_raw_char: typeof row.ocr_raw_char === "string" ? row.ocr_raw_char : row.label,
      bbox: [bbox[0], bbox[1], bbox[2], bbox[3]],
      cluster_id: row.cluster_id,
      cluster_label: typeof row.cluster_label === "string" ? row.cluster_label : "",
      box_source: row.box_source === "vision" ? "vision" : null,
      font_type: typeof row.font_type === "string" && row.font_type ? row.font_type : null,
    });
  }
  return { ok: true, rows };
}

async function skipExisting(file: string, force: boolean): Promise<boolean> {
  const sidecar = `${file}.typescene.json`;
  let raw: string;
  try {
    raw = await readFile(sidecar, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
  try {
    return shouldSkipIdentify(JSON.parse(raw)?.status, force);
  } catch {
    console.error(`${path.basename(file)} sidecar is not JSON, skipped`);
    return true;
  }
}

async function writeSidecar(file: string, body: unknown) {
  const dest = `${file}.typescene.json`;
  const tmp = `${dest}.${process.pid}.tmp`;
  await writeFile(tmp, `${JSON.stringify(body, null, 2)}\n`);
  try {
    await rename(tmp, dest);
  } catch (error) {
    await rm(tmp, { force: true });
    throw error;
  }
}

async function identifyFile(file: string, origin: string, cookie: string | undefined, licence: string, force: boolean) {
  if (await skipExisting(file, force)) {
    console.log(`${path.basename(file)} skip`);
    return;
  }
  const { bytes } = await readPhoto(file);
  const meta = await photoMetadata(bytes);
  const jpeg = await visionJpeg(bytes);
  const original = await exportOriginal(bytes);
  const vision = await postVision(origin, jpeg, cookie);
  const { occurrences, status } = identifyOccurrences(vision.boxes, original.width, original.height);
  await writeSidecar(file, {
    source: path.basename(file),
    status,
    licence_slug: licence,
    city: meta.city ?? "",
    city_key: meta.city_key ?? "",
    country: meta.city_key ? countryFromCityKey(meta.city_key) ?? "" : "",
    date_photographed: meta.date_photographed ?? null,
    latitude: meta.latitude ?? null,
    longitude: meta.longitude ?? null,
    camera: meta.camera ?? null,
    category_slugs: Array.isArray(vision.category_slugs) ? vision.category_slugs.filter(slug => typeof slug === "string") : [],
    occurrences,
    photo_id: null,
    error: null,
  });
  console.log(`${path.basename(file)} ${status} ${occurrences.length}`);
}

// shortcut: 1 at a time; 5 still timed out on this folder
const IDENTIFY_CONCURRENCY = 1;

async function mapLimit<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
  const queue = items.slice();
  const workers = Array.from({ length: Math.min(Math.max(limit, 0), queue.length) }, async () => {
    while (queue.length) {
      const item = queue.shift();
      if (item === undefined) return;
      await fn(item);
    }
  });
  await Promise.all(workers);
}

await (async () => {
  let current = 0;
  let max = 0;
  const seen: number[] = [];
  await mapLimit([1, 2, 3, 4, 5], 2, async (n) => {
    current += 1;
    max = Math.max(max, current);
    await Promise.resolve();
    current -= 1;
    seen.push(n);
  });
  assert.equal(max, 2);
  assert.deepEqual(seen.slice().sort((a, b) => a - b), [1, 2, 3, 4, 5]);
  await mapLimit([], 3, async () => { throw new Error("empty"); });
})();

async function identify(argv: string[]) {
  const dir = flag(argv, "--dir");
  if (!dir) throw new Error("--dir needs a value");
  const licence = flag(argv, "--licence") ?? "cc-by-nc-4.0";
  const origin = resolveBatchOrigin(argv);
  const cookie = resolveCookie(argv);
  requireBatchCookie(origin, cookie);
  const force = argv.includes("--force");
  const files = await collectImages(dir, argv.includes("--recursive"));
  let denied = false;
  await mapLimit(files, IDENTIFY_CONCURRENCY, async (file) => {
    if (denied) return;
    try {
      await identifyFile(file, origin, cookie, licence, force);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const status = Number(message.match(/^vision (\d+)$/)?.[1]);
      if (status === 401 || status === 403) {
        denied = true;
        console.error(message);
        return;
      }
      console.error(`${path.basename(file)} ${message}`);
    }
  });
  if (denied) process.exit(1);
}

async function collectSidecars(dir: string, recursive: boolean): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (recursive) out.push(...await collectSidecars(full, true));
      continue;
    }
    if (entry.isFile() && entry.name.endsWith(".typescene.json")) out.push(full);
  }
  return out.sort();
}

function orientedSize(meta: { width?: number; height?: number; orientation?: number }) {
  const width = meta.width ?? 1;
  const height = meta.height ?? 1;
  return (meta.orientation ?? 1) >= 5 ? { width: height, height: width } : { width, height };
}

function textField(value: unknown) {
  return typeof value === "string" ? value : "";
}

async function publishFile(sidecarPath: string, origin: string, cookie: string | undefined, doneDir: string) {
  const image = sidecarPath.slice(0, -".typescene.json".length);
  const name = path.basename(image);
  let raw: Record<string, unknown>;
  try {
    const parsed = JSON.parse(await readFile(sidecarPath, "utf8"));
    if (!parsed || typeof parsed !== "object") throw new Error("bad sidecar");
    raw = parsed;
  } catch {
    console.error(`${name} sidecar is not JSON, skipped`);
    return;
  }
  if (raw.status === "draft" && typeof raw.photo_id === "string" && raw.photo_id) {
    console.log(`${name} draft ${origin}/collect?edit=${raw.photo_id}`);
    await shelve(image, doneDir);
    return;
  }
  if (shouldShelve(raw.status)) {
    console.log(`${name} skip`);
    await shelve(image, doneDir);
    return;
  }
  if (raw.status !== "identified") return;

  const picked = selectedForPublish(raw.occurrences);
  if (!picked.ok) {
    await writeSidecar(image, { ...raw, status: "error", error: picked.error });
    console.error(`${name} ${picked.error}`);
    return;
  }

  try {
    const { bytes } = await readPhoto(image);
    const original = await exportOriginal(bytes);
    const thumb = await exportThumb(original.jpeg);
    const oriented = orientedSize(await sharp(bytes).metadata());
    const sx = oriented.width / original.width;
    const sy = oriented.height / original.height;
    const form = new FormData();
    form.set("original", new File([Buffer.from(original.jpeg)], "original.jpg", { type: "image/jpeg" }));
    form.set("thumb", new File([Buffer.from(thumb)], "thumb.jpg", { type: "image/jpeg" }));
    for (const row of picked.rows) {
      const [x, y, w, h] = row.bbox;
      const crop = await exportCrop(bytes, [x * sx, y * sy, w * sx, h * sy]);
      form.append("crop", new File([Buffer.from(crop)], "crop.jpg", { type: "image/jpeg" }));
    }
    form.set("occurrences", JSON.stringify(picked.rows));
    if (Array.isArray(raw.category_slugs)) {
      for (const slug of raw.category_slugs) {
        if (typeof slug === "string" && slug.trim()) form.append("category_slug", slug.trim());
      }
    }
    form.set("draft", "1");
    form.set("licence_slug", textField(raw.licence_slug));
    form.set("city", textField(raw.city));
    form.set("city_key", textField(raw.city_key));
    form.set("country", textField(raw.country));
    if (typeof raw.date_photographed === "string" && raw.date_photographed) form.set("date_photographed", raw.date_photographed);
    if (typeof raw.latitude === "number" && typeof raw.longitude === "number") {
      form.set("lat", String(raw.latitude));
      form.set("lng", String(raw.longitude));
    }
    if (raw.camera && typeof raw.camera === "object") form.set("metadata_json", JSON.stringify(raw.camera));

    const response = await fetch(`${origin}/api/collect`, {
      method: "POST",
      headers: appHeaders(origin, cookie),
      body: form,
    });
    const text = await response.text();
    if (response.status === 401 || response.status === 403) {
      console.error(`collect ${response.status}`);
      process.exit(1);
    }
    if (response.status === 201 || response.status === 409) {
      const body = JSON.parse(text);
      const id = body?.id;
      if (typeof id !== "string" || !id) throw new Error(`collect ${response.status} missing id`);
      if (response.status === 201 && body?.status !== "draft") {
        throw new Error("collect did not create a draft; deploy the draft API and use a founder session");
      }
      const status = response.status === 201 ? "draft" : "duplicate";
      await writeSidecar(image, { ...raw, status, photo_id: id, error: null });
      console.log(`${name} ${status} ${origin}/collect?edit=${id}`);
      if (shouldShelve(status)) await shelve(image, doneDir);
      return;
    }
    if (response.status === 400 || response.status === 413 || response.status === 429) {
      await writeSidecar(image, { ...raw, status: "error", error: text.slice(0, 2000) });
      console.error(`${name} ${response.status}`);
      return;
    }
    console.error(`${name} collect ${response.status}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await writeSidecar(image, { ...raw, status: "error", error: message });
    console.error(`${name} ${message}`);
  }
}

async function publish(argv: string[]) {
  const dir = flag(argv, "--dir");
  if (!dir) throw new Error("--dir needs a value");
  const origin = resolveBatchOrigin(argv);
  const cookie = resolveCookie(argv);
  requireBatchCookie(origin, cookie);
  const doneDir = path.resolve(dir, "..", "done");
  for (const sidecar of await collectSidecars(dir, argv.includes("--recursive"))) {
    await publishFile(sidecar, origin, cookie, doneDir);
  }
}

async function main() {
  const argv = process.argv.slice(2);
  const identifyMode = argv.includes("--identify");
  const publishMode = argv.includes("--publish");
  if (identifyMode === publishMode) throw new Error("pass --identify or --publish");
  if (publishMode) await publish(argv);
  else await identify(argv);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
