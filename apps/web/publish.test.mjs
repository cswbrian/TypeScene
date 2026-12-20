import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { test } from "node:test";
import { deleteGlyph, deletePhoto, publish, updatePhoto } from "./lib/publish.ts";

const { Miniflare, convertV4MiniflareOptions } = createRequire(import.meta.resolve("@cloudflare/vite-plugin"))("miniflare");
const jpeg = Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAACAAIDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABgf/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCLAGVxf//Z", "base64");
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC", "base64");

test("publish a reviewed photo without overwriting existing media or losing repeated characters", async t => {
  const mf = new Miniflare(convertV4MiniflareOptions({
    modules: true, compatibilityDate: "2026-11-01",
    script: "export default { fetch() { return new Response(null, { status: 204 }); } }",
    d1Databases: ["DB"], r2Buckets: ["IMAGES"],
  }));
  t.after(() => mf.dispose());
  const DB = await mf.getD1Database("DB");
  const IMAGES = await mf.getR2Bucket("IMAGES");
  for (const name of ["0001_init.sql", "0002_city_key.sql", "0003_auth_and_quotas.sql", "0004_scale_and_browse.sql", "0005_fonts_and_categories.sql", "0006_router_engrave_craft.sql", "0007_calligrapher.sql"]) {
    const schema = await readFile(new URL(`../../packages/db/migrations/${name}`, import.meta.url), "utf8");
    await DB.exec(schema.replace(/--.*$/gm, "").replace(/\s+/g, " ").replaceAll(";", ";\n").trim());
  }
  const data = new FormData();
  data.set("licence_slug", "all-rights-reserved");
  data.set("category_slug", "shop-signs");
  data.set("city", "香港");
  for (const name of ["original", "thumb"]) data.set(name, new Blob([jpeg], { type: "image/jpeg" }));
  const first = { label: "髪", ocr_raw_char: "髮", cluster_id: 1, cluster_label: "麗星髪廊", bbox: [1, 1, 1, 1] };
  const second = { ...first, cluster_id: 2, ocr_raw_char: "", bbox: [0, 0, 1, 1] };
  for (const _ of [first, second]) data.append("crop", new Blob([jpeg], { type: "image/jpeg" }));
  const save = () => publish(data, { DB, IMAGES }, "founder");
  data.set("occurrences", JSON.stringify([first, { ...second, bbox: [2, 0, 1, 1] }]));
  assert.equal((await save()).status, 400);
  assert.equal((await IMAGES.list()).objects.length, 0);
  data.set("occurrences", JSON.stringify([first, second]));
  data.delete("crop");
  for (const _ of [first, second]) data.append("crop", new Blob([png], { type: "image/png" }));
  assert.equal((await save()).status, 400);
  data.delete("crop");
  for (const _ of [first, second]) data.append("crop", new Blob([jpeg], { type: "image/jpeg" }));
  data.set("date_photographed", "2026-02-29");
  assert.equal((await save()).status, 400);
  data.set("date_photographed", "2026-11-08");
  data.set("calligrapher", "x".repeat(81));
  assert.equal((await save()).status, 400);
  data.set("calligrapher", "歐陽詢");
  await assert.rejects(publish(data, { DB, IMAGES }, "invalid-contributor"));
  assert.equal((await IMAGES.list()).objects.length, 0);
  const response = await save();
  assert.equal(response.status, 201);
  const { id } = await response.json();
  const photo = await DB.prepare("SELECT * FROM photos WHERE id=? AND status='published'").bind(id).first();
  assert.equal(photo.contributor_id, "founder");
  assert.equal(photo.city, "香港");
  assert.equal(photo.date_photographed, "2026-11-08");
  assert.equal(photo.lat, null);
  assert.equal(photo.lng, null);
  assert.equal(photo.calligrapher, "歐陽詢");
  assert.equal((await save()).status, 409);
  const rows = (await DB.prepare("SELECT * FROM glyph_occurrences ORDER BY id").all()).results;
  assert.equal(rows.length, 2);
  assert.equal(rows[0].glyph_id, rows[1].glyph_id);
  assert.equal(rows[0].ocr_raw_char, "髮");
  assert.equal(rows[0].label, "髪");
  assert.equal(rows[0].recognition_status, "corrected");
  assert.equal(rows[0].bbox_x, 1);
  assert.equal(rows[1].cluster_id, 2);
  assert.match(rows[0].r2_crop_key, /\/crops\/0\.jpg$/);
  assert.match(rows[1].r2_crop_key, /\/crops\/1\.jpg$/);
  for (const key of [photo.r2_original_key, photo.r2_thumb_key, ...rows.map(r => r.r2_crop_key)]) {
    assert.ok(await IMAGES.head(key));
  }
  assert.equal((await deleteGlyph(rows[1].id, { DB, IMAGES }, "stranger")).status, 403);
  assert.equal((await deleteGlyph(rows[1].id, { DB, IMAGES }, "founder")).status, 204);
  assert.equal((await DB.prepare("SELECT COUNT(*) AS n FROM glyph_occurrences WHERE photo_id=?").bind(id).first()).n, 1);
  assert.equal(await IMAGES.head(rows[1].r2_crop_key), null);
  assert.ok(await DB.prepare("SELECT id FROM photos WHERE id=?").bind(id).first());

  const edited = new FormData();
  edited.set("licence_slug", "cc-by-4.0");
  edited.set("category_slug", "street-signs");
  edited.set("city", "臺北");
  edited.set("city_key", "TW:Taipei");
  edited.set("date_photographed", "2026-12-01");
  edited.set("calligrapher", "  王羲之  ");
  edited.set("occurrences", JSON.stringify([second]));
  for (const name of ["original", "thumb"]) edited.set(name, new Blob([jpeg], { type: "image/jpeg" }));
  edited.append("crop", new Blob([jpeg], { type: "image/jpeg" }));
  assert.equal((await updatePhoto(id, edited, { DB, IMAGES }, "stranger")).status, 403);
  assert.equal((await DB.prepare("SELECT date_photographed FROM photos WHERE id=?").bind(id).first()).date_photographed, "2026-11-08");
  assert.equal((await IMAGES.list()).objects.length, 3);
  const updated = await updatePhoto(id, edited, { DB, IMAGES }, "founder");
  assert.equal(updated.status, 200);
  const after = await DB.prepare("SELECT city, city_key, country, date_photographed, calligrapher, r2_original_key FROM photos WHERE id=?").bind(id).first();
  assert.equal(after.city, "臺北");
  assert.equal(after.city_key, "TW:Taipei");
  assert.equal(after.country, "台灣");
  assert.equal(after.date_photographed, "2026-12-01");
  assert.equal(after.calligrapher, "王羲之");
  assert.notEqual(after.r2_original_key, photo.r2_original_key);
  assert.equal(await IMAGES.head(photo.r2_original_key), null);
  assert.ok(await IMAGES.head(after.r2_original_key));
  const cleared = new FormData();
  cleared.set("licence_slug", "cc-by-4.0");
  cleared.set("category_slug", "street-signs");
  cleared.set("city", "臺北");
  cleared.set("city_key", "TW:Taipei");
  cleared.set("date_photographed", "2026-12-01");
  cleared.set("calligrapher", "   ");
  cleared.set("occurrences", JSON.stringify([second]));
  for (const name of ["original", "thumb"]) cleared.set(name, new Blob([jpeg], { type: "image/jpeg" }));
  cleared.append("crop", new Blob([jpeg], { type: "image/jpeg" }));
  assert.equal((await updatePhoto(id, cleared, { DB, IMAGES }, "founder")).status, 200);
  assert.equal((await DB.prepare("SELECT calligrapher FROM photos WHERE id=?").bind(id).first()).calligrapher, null);
  assert.equal((await DB.prepare("SELECT COUNT(*) AS n FROM glyph_occurrences WHERE photo_id=?").bind(id).first()).n, 1);
  assert.equal((await IMAGES.list()).objects.length, 3);

  const last = await DB.prepare("SELECT id FROM glyph_occurrences WHERE photo_id=?").bind(id).first();
  assert.equal((await deletePhoto(id, { DB, IMAGES }, "stranger")).status, 403);
  assert.equal((await deleteGlyph(last.id, { DB, IMAGES }, "stranger")).status, 403);
  assert.ok(await DB.prepare("SELECT id FROM photos WHERE id=?").bind(id).first());
  assert.equal((await deleteGlyph(last.id, { DB, IMAGES }, "founder")).status, 204);
  assert.equal(await DB.prepare("SELECT id FROM photos WHERE id=?").bind(id).first(), null);
  assert.equal((await DB.prepare("SELECT COUNT(*) AS n FROM glyph_occurrences WHERE photo_id=?").bind(id).first()).n, 0);
  assert.equal((await DB.prepare("SELECT COUNT(*) AS n FROM glyphs").first()).n, 0);
  assert.equal((await IMAGES.list()).objects.length, 0);
});

test("draft publish stays hidden until the owner publishes", async t => {
  const mf = new Miniflare(convertV4MiniflareOptions({
    modules: true, compatibilityDate: "2026-11-01",
    script: "export default { fetch() { return new Response(null, { status: 204 }); } }",
    d1Databases: ["DB"], r2Buckets: ["IMAGES"],
  }));
  t.after(() => mf.dispose());
  const DB = await mf.getD1Database("DB");
  const IMAGES = await mf.getR2Bucket("IMAGES");
  for (const name of ["0001_init.sql", "0002_city_key.sql", "0003_auth_and_quotas.sql", "0004_scale_and_browse.sql", "0005_fonts_and_categories.sql", "0006_router_engrave_craft.sql", "0007_calligrapher.sql"]) {
    const schema = await readFile(new URL(`../../packages/db/migrations/${name}`, import.meta.url), "utf8");
    await DB.exec(schema.replace(/--.*$/gm, "").replace(/\s+/g, " ").replaceAll(";", ";\n").trim());
  }
  const data = new FormData();
  data.set("licence_slug", "cc-by-nc-4.0");
  data.set("category_slug", "shop-signs");
  data.set("city", "香港");
  data.set("occurrences", JSON.stringify([{ label: "茶", ocr_raw_char: "茶", cluster_id: 0, cluster_label: "茶", bbox: [0, 0, 1, 1] }]));
  for (const name of ["original", "thumb"]) data.set(name, new Blob([jpeg], { type: "image/jpeg" }));
  data.append("crop", new Blob([jpeg], { type: "image/jpeg" }));
  const created = await publish(data, { DB, IMAGES }, "founder", { asDraft: true });
  assert.equal(created.status, 201);
  const { id, status } = await created.json();
  assert.equal(status, "draft");
  const draft = await DB.prepare("SELECT status, published_at FROM photos WHERE id=?").bind(id).first();
  assert.equal(draft.status, "draft");
  assert.equal(draft.published_at, null);
  assert.equal(await DB.prepare("SELECT id FROM photos WHERE id=? AND status='published'").bind(id).first(), null);
  assert.equal((await DB.prepare("SELECT COUNT(*) AS n FROM glyph_stats").first()).n, 0);

  const edited = new FormData();
  edited.set("licence_slug", "cc-by-nc-4.0");
  edited.set("category_slug", "shop-signs");
  edited.set("city", "香港");
  edited.set("occurrences", JSON.stringify([{ label: "茶", ocr_raw_char: "茶", cluster_id: 0, cluster_label: "茶", bbox: [0, 0, 1, 1] }]));
  for (const name of ["original", "thumb"]) edited.set(name, new Blob([jpeg], { type: "image/jpeg" }));
  edited.append("crop", new Blob([jpeg], { type: "image/jpeg" }));
  const saved = await updatePhoto(id, edited, { DB, IMAGES }, "founder");
  assert.equal(saved.status, 200);
  assert.equal((await saved.json()).status, "draft");
  assert.equal((await DB.prepare("SELECT status FROM photos WHERE id=?").bind(id).first()).status, "draft");
  assert.equal((await DB.prepare("SELECT COUNT(*) AS n FROM glyph_stats").first()).n, 0);

  edited.set("publish", "1");
  const published = await updatePhoto(id, edited, { DB, IMAGES }, "founder");
  assert.equal(published.status, 200);
  assert.equal((await published.json()).status, "published");
  const live = await DB.prepare("SELECT status, published_at FROM photos WHERE id=?").bind(id).first();
  assert.equal(live.status, "published");
  assert.ok(live.published_at);
  assert.equal((await DB.prepare("SELECT specimen_count FROM glyph_stats WHERE label=?").bind("茶").first()).specimen_count, 1);
});
