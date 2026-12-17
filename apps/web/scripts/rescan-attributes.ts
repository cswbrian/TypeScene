import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isFontTypeSlug } from "../app/collect/boxes.ts";
import { matchOccurrences, mergeAttributes, type PixelBox } from "../lib/rescan.ts";
import { isJpegBytes, MAX_VISION_IMAGE_BYTES } from "../lib/vision.ts";
import { absoluteMediaUrl, appHeaders, postVision, resolveCookie, resolveOrigin } from "./http.ts";
import { visionJpeg } from "./image.ts";

const outDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "rescan-out");

type Photo = {
  id: string;
  width: number | null;
  height: number | null;
  original_url: string;
  category_slugs: string[];
  occurrences: { id: number; label: string; bbox: number[]; font_type: string | null }[];
};

function statusError(label: string, status: number) {
  const error = new Error(`${label} ${status}`) as Error & { status: number };
  error.status = status;
  return error;
}

function statusOf(error: unknown): number | undefined {
  if (error && typeof error === "object" && "status" in error && typeof error.status === "number") return error.status;
  if (!(error instanceof Error)) return undefined;
  const status = Number(error.message.match(/^vision (\d+)$/)?.[1]);
  return status || undefined;
}

assert.equal(statusOf(statusError("list", 401)), 401);
assert.equal(statusOf(new Error("vision 502")), 502);
assert.equal(statusOf(new Error("vision 500")), 500);
assert.equal(statusOf(new Error("nope")), undefined);

function flag(argv: string[], name: string): string | undefined {
  const i = argv.indexOf(name);
  if (i < 0) return undefined;
  const value = argv[i + 1];
  if (!value || value.startsWith("--")) throw new Error(`${name} needs a value`);
  return value;
}

/** 401/403 end the process. 429/502 are logged by the caller and skipped. */
function fate(error: unknown): "next" | "raise" {
  const status = statusOf(error);
  if (status === 401 || status === 403) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
  if (status === 429 || status === 502) return "next";
  return "raise";
}

async function expectOk(response: Response, label: string) {
  if (!response.ok) throw statusError(label, response.status);
  return response;
}

function pixelBox(bbox: number[]): PixelBox {
  if (bbox.length !== 4 || bbox.some(n => typeof n !== "number" || !Number.isFinite(n))) {
    throw new Error("bad bbox");
  }
  return [bbox[0], bbox[1], bbox[2], bbox[3]];
}

async function writeOut(id: string, body: unknown) {
  await writeFile(path.join(outDir, `${id}.json`), `${JSON.stringify(body, null, 2)}\n`);
}

async function rescanPhoto(origin: string, cookie: string | undefined, photo: Photo, dryRun: boolean) {
  if (photo.width == null || photo.height == null || photo.width < 1 || photo.height < 1) {
    throw new Error(`${photo.id} missing dimensions`);
  }
  const media = await expectOk(await fetch(absoluteMediaUrl(origin, photo.original_url), { headers: appHeaders(origin, cookie) }), `media ${photo.id}`);
  const bytes = new Uint8Array(await media.arrayBuffer());
  const jpeg = !isJpegBytes(bytes) || bytes.byteLength > MAX_VISION_IMAGE_BYTES ? await visionJpeg(bytes) : bytes;
  const vision = await postVision(origin, jpeg, cookie);
  const boxes = vision.boxes.map(box => ({
    text: box.text,
    x: box.x,
    y: box.y,
    w: box.w,
    h: box.h,
    ...(box.font_type && isFontTypeSlug(box.font_type) ? { font_type: box.font_type } : {}),
  }));
  const occurrences = photo.occurrences.map(row => ({ ...row, bbox: pixelBox(row.bbox) }));
  const matched = matchOccurrences(occurrences, boxes, photo.width, photo.height);
  if (matched.skip) {
    await writeOut(photo.id, {
      id: photo.id,
      skip: true,
      matchRatio: matched.matchRatio,
      unmatchedOccurrenceIds: matched.unmatchedOccurrenceIds,
    });
    console.log(`${photo.id} skip ${matched.matchRatio}`);
    return;
  }
  const merged = mergeAttributes({
    existingFonts: photo.occurrences.map(row => ({ id: row.id, font_type: row.font_type })),
    existingCategories: photo.category_slugs,
    matches: matched.matches,
    visionCategories: vision.category_slugs,
  });
  const report = {
    id: photo.id,
    matchRatio: matched.matchRatio,
    skip: false,
    fonts: merged.fonts,
    category_slugs: merged.category_slugs,
    unmatchedOccurrenceIds: matched.unmatchedOccurrenceIds,
  };
  if (dryRun) {
    await writeOut(photo.id, report);
    console.log(`${photo.id} dry-run`);
    return;
  }
  await expectOk(
    await fetch(`${origin}/api/photos/${photo.id}/attributes`, {
      method: "PATCH",
      headers: { ...appHeaders(origin, cookie), "Content-Type": "application/json" },
      body: JSON.stringify({ fonts: merged.fonts, category_slugs: merged.category_slugs }),
    }),
    `patch ${photo.id}`,
  );
  console.log(`${photo.id} patched`);
}

async function main() {
  const argv = process.argv.slice(2);
  const origin = resolveOrigin(argv);
  const cookie = resolveCookie(argv);
  const dryRun = argv.includes("--dry-run");
  const all = argv.includes("--all");
  const only = flag(argv, "--photo");

  let photos: Photo[];
  try {
    const listed = await expectOk(
      await fetch(`${origin}/api/admin/rescan${all ? "?all=1" : ""}`, { headers: appHeaders(origin, cookie) }),
      "list",
    );
    photos = ((await listed.json()) as { photos: Photo[] }).photos;
  } catch (error) {
    if (fate(error) === "next") {
      console.error(error instanceof Error ? error.message : error);
      return;
    }
    throw error;
  }
  if (only) photos = photos.filter(photo => photo.id === only);
  if (only && photos.length === 0) console.error(`photo ${only} not in rescan list`);

  await mkdir(outDir, { recursive: true });
  for (const photo of photos) {
    try {
      await rescanPhoto(origin, cookie, photo, dryRun);
    } catch (error) {
      if (fate(error) === "raise") throw error;
      console.error(error instanceof Error ? error.message : error);
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
