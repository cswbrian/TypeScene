import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { cropToJpeg } from "./image.ts";

const execFileAsync = promisify(execFile);
const DB_ID = "9ced668d-b870-4abd-8f5b-bbb0813569ab";
const BUCKET = "typescene-images";
const MEDIA = "https://media.typescene.monsoonclub.co";
const cwd = path.dirname(fileURLToPath(new URL("../package.json", import.meta.url)));

export function jpegCropKey(key: string): string | null {
  return key.includes("/crops/") && key.endsWith(".png") ? `${key.slice(0, -4)}.jpg` : null;
}

function flag(argv: string[], name: string) {
  return argv.includes(name);
}

async function cf(args: string[]) {
  const { stdout } = await execFileAsync("pnpm", ["exec", "cf", ...args], {
    cwd,
    env: { ...process.env, NODE_OPTIONS: "--experimental-strip-types" },
    maxBuffer: 20 * 1024 * 1024,
  });
  return stdout;
}

function parseJson(stdout: string) {
  const start = stdout.indexOf("[") >= 0 && (stdout.indexOf("{") < 0 || stdout.indexOf("[") < stdout.indexOf("{"))
    ? stdout.indexOf("[")
    : stdout.indexOf("{");
  if (start < 0) throw new Error(`cf output had no JSON:\n${stdout}`);
  return JSON.parse(stdout.slice(start));
}

async function listPngCrops(local: boolean) {
  const args = ["d1", "query", DB_ID, "--sql", "SELECT id, r2_crop_key FROM glyph_occurrences WHERE r2_crop_key LIKE '%.png' ORDER BY id"];
  if (local) args.push("--local");
  const body = parseJson(await cf(args));
  const rows = (Array.isArray(body) ? body[0]?.results : body?.results) as { id: number; r2_crop_key: string }[] | undefined;
  return rows ?? [];
}

async function downloadPng(key: string, local: boolean) {
  if (!local) {
    const response = await fetch(`${MEDIA}/${key.split("/").map(encodeURIComponent).join("/")}`);
    if (!response.ok) throw new Error(`download ${key} ${response.status}`);
    return new Uint8Array(await response.arrayBuffer());
  }
  const { stdout } = await execFileAsync("pnpm", ["exec", "cf", "r2", "objects", "get", key, "--bucket-name", BUCKET, "--local"], {
    cwd,
    env: { ...process.env, NODE_OPTIONS: "--experimental-strip-types" },
    encoding: "buffer",
    maxBuffer: 20 * 1024 * 1024,
  });
  return new Uint8Array(stdout);
}

async function putJpeg(key: string, jpeg: Uint8Array, local: boolean) {
  const dir = await mkdtemp(path.join(tmpdir(), "typescene-crop-"));
  const file = path.join(dir, "crop.jpg");
  try {
    await writeFile(file, jpeg);
    const args = ["r2", "object", "put", `${BUCKET}/${key}`, "--file", file, "--content-type", "image/jpeg", "--cache-control", "public, max-age=31536000, immutable"];
    args.push(local ? "--local" : "--remote");
    await execFileAsync("wrangler", args, {
      cwd,
      maxBuffer: 20 * 1024 * 1024,
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function pointDbAtJpeg(id: number, oldKey: string, newKey: string, local: boolean) {
  const sql = [
    `UPDATE glyph_occurrences SET r2_crop_key = '${newKey.replaceAll("'", "''")}' WHERE id = ${id} AND r2_crop_key = '${oldKey.replaceAll("'", "''")}'`,
    `UPDATE glyph_stats SET cover_crop_key = '${newKey.replaceAll("'", "''")}' WHERE cover_crop_key = '${oldKey.replaceAll("'", "''")}'`,
  ].join("; ");
  const args = ["d1", "query", DB_ID, "--sql", sql];
  if (local) args.push("--local");
  await cf(args);
}

async function main() {
  const argv = process.argv.slice(2);
  const local = flag(argv, "--local");
  const dryRun = flag(argv, "--dry-run");
  const rows = await listPngCrops(local);
  console.log(`${rows.length} PNG crops${dryRun ? " (dry-run)" : ""}`);
  let saved = 0;
  for (const row of rows) {
    const next = jpegCropKey(row.r2_crop_key);
    if (!next || !/^photos\/[0-9a-f]+(?:\/[0-9a-f]+)?\/crops\/\d+\.png$/.test(row.r2_crop_key)) {
      throw new Error(`unexpected crop key ${row.r2_crop_key}`);
    }
    const png = await downloadPng(row.r2_crop_key, local);
    const jpeg = await cropToJpeg(png);
    saved += png.byteLength - jpeg.byteLength;
    console.log(`${row.id} ${row.r2_crop_key} ${png.byteLength} -> ${jpeg.byteLength}`);
    if (dryRun) continue;
    await putJpeg(next, jpeg, local);
    await pointDbAtJpeg(row.id, row.r2_crop_key, next, local);
  }
  console.log(`saved ${saved} bytes; old PNG files kept so cached pages still load`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
