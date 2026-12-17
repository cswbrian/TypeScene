import assert from "node:assert/strict";
import { readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { initialSuggestions, isFontTypeSlug, pixels, type Suggestion } from "../app/collect/boxes.ts";
import { photoMetadata } from "../app/collect/metadata.ts";
import { countryFromCityKey } from "../lib/exif.ts";
import { postVision, resolveCookie, resolveOrigin } from "./http.ts";
import { exportOriginal, readPhoto, visionJpeg } from "./image.ts";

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

async function skipExisting(file: string): Promise<boolean> {
  const sidecar = `${file}.typescene.json`;
  let raw: string;
  try {
    raw = await readFile(sidecar, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
  try {
    const status = JSON.parse(raw)?.status;
    return status === "published" || status === "duplicate";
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

async function identifyFile(file: string, origin: string, cookie: string | undefined, licence: string) {
  if (await skipExisting(file)) {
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

async function identify(argv: string[]) {
  const dir = flag(argv, "--dir");
  if (!dir) throw new Error("--dir needs a value");
  const licence = flag(argv, "--licence") ?? "cc-by-nc-4.0";
  const origin = resolveOrigin(argv);
  const cookie = resolveCookie(argv);
  const files = await collectImages(dir, argv.includes("--recursive"));
  for (const file of files) {
    try {
      await identifyFile(file, origin, cookie, licence);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const status = Number(message.match(/^vision (\d+)$/)?.[1]);
      if (status === 401 || status === 403) {
        console.error(message);
        process.exit(1);
      }
      console.error(`${path.basename(file)} ${message}`);
    }
  }
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv.includes("--publish")) throw new Error("not implemented yet");
  if (!argv.includes("--identify")) throw new Error("pass --identify");
  await identify(argv);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
