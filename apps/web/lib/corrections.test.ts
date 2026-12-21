import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { test } from "node:test";
import { deletePhoto, publish, updatePhoto } from "./publish.ts";
import {
  approveCorrection,
  canEditPhoto,
  canReviewCorrection,
  canSuggestPhoto,
  createCorrection,
  listAudit,
  listDashboard,
  rejectCorrection,
} from "./corrections.ts";

const { Miniflare, convertV4MiniflareOptions } = createRequire(import.meta.resolve("@cloudflare/vite-plugin"))("miniflare");
const jpeg = Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAACAAIDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABgf/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCLAGVxf//Z", "base64");

const MIGRATIONS = [
  "0001_init.sql", "0002_city_key.sql", "0003_auth_and_quotas.sql", "0004_scale_and_browse.sql",
  "0005_fonts_and_categories.sql", "0006_router_engrave_craft.sql", "0007_calligrapher.sql", "0008_corrections.sql",
];

async function withArchive(t: { after: (fn: () => void) => void }) {
  const mf = new Miniflare(convertV4MiniflareOptions({
    modules: true, compatibilityDate: "2026-11-01",
    script: "export default { fetch() { return new Response(null, { status: 204 }); } }",
    d1Databases: ["DB"], r2Buckets: ["IMAGES"],
  }));
  t.after(() => mf.dispose());
  const DB = await mf.getD1Database("DB");
  const IMAGES = await mf.getR2Bucket("IMAGES");
  for (const name of MIGRATIONS) {
    const schema = await readFile(new URL(`../../../packages/db/migrations/${name}`, import.meta.url), "utf8");
    await DB.exec(schema.replace(/--.*$/gm, "").replace(/\s+/g, " ").replaceAll(";", ";\n").trim());
  }
  await DB.prepare("INSERT INTO users (id, email, display_name, handle, role, status) VALUES (?, ?, ?, ?, ?, 'active')")
    .bind("alice", "alice@example.com", "Alice", "alice", "contributor").run();
  await DB.prepare("INSERT INTO users (id, email, display_name, handle, role, status) VALUES (?, ?, ?, ?, ?, 'active')")
    .bind("bob", "bob@example.com", "Bob", "bob", "contributor").run();
  await DB.prepare("INSERT INTO users (id, email, display_name, handle, role, status) VALUES (?, ?, ?, ?, ?, 'active')")
    .bind("mod", "mod@example.com", "Mod", "mod", "admin").run();
  return { DB, IMAGES };
}

function photoForm(label = "茶") {
  const data = new FormData();
  data.set("licence_slug", "cc-by-nc-4.0");
  data.set("category_slug", "shop-signs");
  data.set("city", "香港");
  data.set("occurrences", JSON.stringify([{ label, ocr_raw_char: label, cluster_id: 0, cluster_label: label, bbox: [0, 0, 1, 1] }]));
  for (const name of ["original", "thumb"]) data.set(name, new Blob([jpeg], { type: "image/jpeg" }));
  data.append("crop", new Blob([jpeg], { type: "image/jpeg" }));
  return data;
}

test("edit, suggest, and review permissions follow owner and admin roles", () => {
  assert.equal(canEditPhoto("alice", "contributor", "alice"), true);
  assert.equal(canEditPhoto("bob", "contributor", "alice"), false);
  assert.equal(canEditPhoto("mod", "admin", "alice"), true);
  assert.equal(canSuggestPhoto("bob", "alice"), true);
  assert.equal(canSuggestPhoto("alice", "alice"), false);
  assert.equal(canReviewCorrection("alice", "contributor", "alice"), true);
  assert.equal(canReviewCorrection("bob", "contributor", "alice"), false);
  assert.equal(canReviewCorrection("mod", "admin", "alice"), true);
});

test("community suggestion stays pending until the owner approves it", async t => {
  const { DB, IMAGES } = await withArchive(t);
  const created = await publish(photoForm("茶"), { DB, IMAGES }, "alice");
  const { id } = await created.json() as { id: string };
  const before = await DB.prepare("SELECT city, updated_at FROM photos WHERE id=?").bind(id).first() as { city: string; updated_at: string } | null;

  const suggestion = await createCorrection(DB, id, "bob", {
    city: "臺北", city_key: "TW:Taipei", category_slugs: ["street-signs"],
    occurrences: [{ label: "茶", ocr_raw_char: "茶", bbox: [0, 0, 1, 1], cluster_label: "茶", font_type: null }],
  });
  assert.equal(suggestion.status, 201);
  assert.equal(((await DB.prepare("SELECT city FROM photos WHERE id=?").bind(id).first()) as { city: string } | null)?.city, "香港");

  const pending = await listDashboard(DB, { id: "alice", role: "contributor" });
  assert.equal(pending.reviews.length, 1);
  assert.equal((pending.photos[0] as { labels: string; glyph_count: number }).labels, "茶");
  assert.equal((pending.photos[0] as { glyph_count: number }).glyph_count, 1);
  const other = await listDashboard(DB, { id: "bob", role: "contributor" });
  assert.equal(other.reviews.length, 0);
  assert.equal(other.suggestions.length, 1);

  const edited = photoForm("茶");
  edited.set("city", "臺北");
  edited.set("city_key", "TW:Taipei");
  const approved = await approveCorrection(suggestion.id!, edited, { DB, IMAGES }, { id: "alice", role: "contributor" });
  assert.equal(approved.status, 200);
  assert.equal(((await DB.prepare("SELECT city FROM photos WHERE id=?").bind(id).first()) as { city: string } | null)?.city, "臺北");
  assert.equal(((await DB.prepare("SELECT status FROM corrections WHERE id=?").bind(suggestion.id).first()) as { status: string } | null)?.status, "approved");
  assert.ok(((await DB.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE photo_id=?").bind(id).first()) as { n: number }).n >= 2);
  assert.ok(before?.updated_at);
});

test("a live edit stale-closes a pending suggestion so approve cannot overwrite it", async t => {
  const { DB, IMAGES } = await withArchive(t);
  const created = await publish(photoForm("茶"), { DB, IMAGES }, "alice");
  const { id } = await created.json() as { id: string };
  const suggestion = await createCorrection(DB, id, "bob", {
    city: "臺北", occurrences: [{ label: "茶", ocr_raw_char: "茶", bbox: [0, 0, 1, 1] }],
  });
  const edited = photoForm("茶");
  edited.set("city", "香港");
  assert.equal((await updatePhoto(id, edited, { DB, IMAGES }, "alice")).status, 200);
  const row = await DB.prepare("SELECT status, review_note FROM corrections WHERE id=?").bind(suggestion.id)
    .first() as { status: string; review_note: string } | null;
  assert.equal(row?.status, "rejected");
  assert.equal(row?.review_note, "stale");
  const approve = await approveCorrection(suggestion.id!, photoForm("茶"), { DB, IMAGES }, { id: "alice", role: "contributor" });
  assert.equal(approve.status, 409);
  assert.equal(((await DB.prepare("SELECT city FROM photos WHERE id=?").bind(id).first()) as { city: string } | null)?.city, "香港");
});

test("unpublish keeps the photo id so the same image cannot be uploaded again", async t => {
  const { DB, IMAGES } = await withArchive(t);
  const created = await publish(photoForm("茶"), { DB, IMAGES }, "alice");
  const { id } = await created.json() as { id: string };
  assert.equal((await deletePhoto(id, { DB, IMAGES }, "mod", true)).status, 204);
  const row = await DB.prepare("SELECT status FROM photos WHERE id=?").bind(id).first() as { status: string } | null;
  assert.equal(row?.status, "rejected");
  assert.equal((await IMAGES.list()).objects.length, 0);
  assert.equal((await publish(photoForm("茶"), { DB, IMAGES }, "bob")).status, 409);
  const activity = await listDashboard(DB, { id: "alice", role: "contributor" });
  assert.ok(activity.activity.some(item => item.action === "photo_delete" && item.photo_id === id));
});

test("pending suggestion cap and reject leave the live photo unchanged", async t => {
  const { DB, IMAGES } = await withArchive(t);
  const created = await publish(photoForm("茶"), { DB, IMAGES }, "alice");
  const { id } = await created.json() as { id: string };
  const licence = await DB.prepare("SELECT licence_id FROM photos WHERE id=?").bind(id).first() as { licence_id: number } | null;
  for (let i = 0; i < 10; i++) {
    const photoId = i.toString(16).padStart(16, "0");
    await DB.prepare(`
      INSERT INTO photos (id, contributor_id, licence_id, city, r2_original_key, r2_thumb_key, status, published_at, updated_at)
      VALUES (?, 'alice', ?, ?, 'k', 'k', 'published', datetime('now'), datetime('now'))
    `).bind(photoId, licence!.licence_id, `City${i}`).run();
    const made = await createCorrection(DB, photoId, "bob", { city: "臺北", occurrences: [{ label: "茶", bbox: [0, 0, 1, 1] }] });
    assert.equal(made.status, 201);
  }
  const capped = await createCorrection(DB, id, "bob", { city: "臺北", occurrences: [{ label: "茶", bbox: [0, 0, 1, 1] }] });
  assert.equal(capped.status, 429);

  const first = await DB.prepare("SELECT id FROM corrections WHERE photo_id=?").bind("0000000000000000").first() as { id: number } | null;
  const rejected = await rejectCorrection(DB, first!.id, { id: "alice", role: "contributor" }, "no");
  assert.equal(rejected.status, 200);
  assert.equal(((await DB.prepare("SELECT city FROM photos WHERE id=?").bind("0000000000000000").first()) as { city: string } | null)?.city, "City0");
});

test("dashboard photo list pages past the first 36 rows", async t => {
  const { DB, IMAGES } = await withArchive(t);
  const created = await publish(photoForm("茶"), { DB, IMAGES }, "alice");
  const { id } = await created.json() as { id: string };
  const licence = await DB.prepare("SELECT licence_id FROM photos WHERE id=?").bind(id).first() as { licence_id: number } | null;
  for (let i = 0; i < 36; i++) {
    await DB.prepare(`
      INSERT INTO photos (id, contributor_id, licence_id, city, r2_original_key, r2_thumb_key, status, published_at, created_at, updated_at)
      VALUES (?, 'alice', ?, '香港', 'k', 'k', 'published', ?, ?, ?)
    `).bind(`p${i.toString().padStart(15, "0")}`, licence!.licence_id, `2026-01-01 00:00:${i.toString().padStart(2, "0")}`, `2026-01-01 00:00:${i.toString().padStart(2, "0")}`, `2026-01-01 00:00:${i.toString().padStart(2, "0")}`).run();
  }

  const first = await listDashboard(DB, { id: "alice", role: "contributor" });
  assert.equal(first.photos.length, 36);
  assert.equal(typeof first.next.photos, "string");
  const second = await listDashboard(DB, { id: "alice", role: "contributor" }, { photos: first.next.photos });
  assert.equal(second.photos.length, 1);
  assert.equal(second.next.photos, null);
  assert.equal(new Set([...first.photos, ...second.photos].map(row => (row as { id: string }).id)).size, 37);
});

test("admin audit list pages past the first 100 rows", async t => {
  const { DB } = await withArchive(t);
  for (let i = 0; i < 101; i++) {
    await DB.prepare(
      "INSERT INTO audit_events (actor_id, action, photo_id, created_at) VALUES ('alice', 'photo_publish', ?, ?)",
    ).bind(`a${i.toString().padStart(15, "0")}`, `2026-01-01 00:00:${(i % 60).toString().padStart(2, "0")}`).run();
  }
  const first = await listAudit(DB);
  assert.equal(first.items.length, 100);
  assert.equal(typeof first.next, "string");
  const second = await listAudit(DB, first.next);
  assert.equal(second.items.length, 1);
  assert.equal(second.next, null);
});

