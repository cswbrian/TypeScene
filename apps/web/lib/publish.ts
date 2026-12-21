import type { env } from "cloudflare:workers";
import { isFontTypeSlug, type FontTypeSlug } from "../app/collect/boxes.ts";
import { listCities, matchCity } from "../app/collect/cities.ts";
import { countryFromCityKey, parseCameraMetadataJson } from "./exif.ts";
import { purgePublicPaths } from "./cache.ts";
import { getAppEnv } from "./env.ts";
import { buildStatsSyncStatements } from "./stats.ts";
import { bumpPhotoUpdatedAt, photoSnapshot, staleClosePending, writeAudit } from "./audit.ts";

// Browse index pages show recent images, so purge them when photos change.
const INDEX_PREVIEW_PATHS = ["/fonts", "/cities", "/categories", "/calligraphers", "/contributors", "/api/collect/options"];

type Archive = Pick<typeof env, "DB" | "IMAGES">;

export type PublishOptions = {
  requireModeration?: boolean;
  asDraft?: boolean;
};

export const MAX_ORIGINAL_BYTES = 10 * 1024 * 1024;
export const MAX_THUMB_BYTES = 1 * 1024 * 1024;
export const MAX_CROP_BYTES = 2 * 1024 * 1024;
export const MAX_CROP_EDGE = 800;

type ValidatedOccurrence = {
  label: string;
  ocr_raw_char: string;
  cluster_label: string;
  cluster_id: number;
  bbox: [number, number, number, number];
  box_source: "vision" | null;
  font_type_slug: FontTypeSlug | null;
};

type ValidatedPayload = {
  original: File;
  thumb: File;
  crops: File[];
  width: number;
  height: number;
  occurrences: ValidatedOccurrence[];
  licenceId: number;
  categoryIds: number[];
  city: string | null;
  cityKey: string | null;
  country: string | null;
  calligrapher: string | null;
  date: string | null;
  latitude: number | null;
  longitude: number | null;
  metadataJson: string | null;
};

function invalid(reason?: string) {
  if (reason) console.warn("publish rejected (400):", reason);
  return new Response("請檢查相片、文字標註和授權。", { status: 400 });
}

// The editor exports canvas JPEGs (baseline or progressive), not arbitrary camera files.
async function dimensions(file: FormDataEntryValue | null) {
  if (!(file instanceof File) || file.type !== "image/jpeg") return null;
  const data = new DataView(await file.slice(0, 65536).arrayBuffer());
  if (data.byteLength < 12 || data.getUint16(0) !== 0xffd8) return null;
  for (let i = 2; i + 9 <= data.byteLength && data.getUint8(i) === 255;) {
    const marker = data.getUint8(i + 1);
    const size = data.getUint16(i + 2);
    if (size < 2 || i + size + 2 > data.byteLength) break;
    if (marker === 0xc0 || marker === 0xc2) {
      const width = data.getUint16(i + 7), height = data.getUint16(i + 5);
      return width && height ? { width, height } : null;
    }
    i += size + 2;
  }
  return null;
}

async function validCrop(file: FormDataEntryValue, w: number, h: number) {
  if (!(file instanceof File) || file.size < 1 || file.size > MAX_CROP_BYTES) return false;
  const crop = await dimensions(file);
  if (!crop || crop.width > MAX_CROP_EDGE || crop.height > MAX_CROP_EDGE) return false;
  // Crops may be sliced directly from the higher-res native photo; verify aspect ratio matches bbox within rounding.
  return Math.abs(crop.width * h - crop.height * w) <= Math.max(w, h, crop.width, crop.height) * 3;
}

async function validateSubmission(
  data: FormData,
  DB: Archive["DB"],
): Promise<{ payload: ValidatedPayload } | { response: Response }> {
  const original = data.get("original"), thumb = data.get("thumb");
  const cropEntries = data.getAll("crop");
  const licence = data.get("licence_slug");
  const categorySlugs = [
    ...new Set(
      data
        .getAll("category_slug")
        .filter((v): v is string => typeof v === "string")
        .map(v => v.trim())
        .filter(Boolean),
    ),
  ];
  if (categorySlugs.length > 4) return { response: invalid("too_many_categories") };
  if (
    typeof licence !== "string" ||
    !(original instanceof File) ||
    !(thumb instanceof File) ||
    !cropEntries.length ||
    cropEntries.length > 40
  ) {
    return { response: invalid("missing_files_or_licence") };
  }
  if (original.size > MAX_ORIGINAL_BYTES || thumb.size > MAX_THUMB_BYTES) {
    return { response: new Response("相片檔案過大。", { status: 413 }) };
  }
  const photo = await dimensions(original), preview = await dimensions(thumb);
  if (!photo || !preview || Math.max(preview.width, preview.height) > 800) {
    return { response: invalid(`bad_dimensions: photo=${JSON.stringify(photo)} preview=${JSON.stringify(preview)}`) };
  }
  const { width, height } = photo;
  let parsedOccurrences: unknown;
  try {
    parsedOccurrences = JSON.parse(String(data.get("occurrences")));
  } catch {
    return { response: invalid("bad_occurrences_json") };
  }
  if (!Array.isArray(parsedOccurrences) || parsedOccurrences.length !== cropEntries.length) {
    return { response: invalid("occurrences_crop_count_mismatch") };
  }
  const occurrences: ValidatedOccurrence[] = [];
  const crops: File[] = [];
  for (const [i, o] of parsedOccurrences.entries()) {
    if (
      !o ||
      typeof o.label !== "string" ||
      !/^\p{Script=Han}\p{Variation_Selector}?$/u.test(o.label) ||
      typeof o.ocr_raw_char !== "string" ||
      o.ocr_raw_char.length > 80 ||
      typeof o.cluster_label !== "string" ||
      o.cluster_label.length > 160 ||
      !Number.isSafeInteger(o.cluster_id) ||
      o.cluster_id < 0 ||
      !Array.isArray(o.bbox) ||
      o.bbox.length !== 4 ||
      !o.bbox.every(Number.isSafeInteger)
    ) {
      return { response: invalid(`bad_occurrence_${i}`) };
    }
    const [x, y, w, h] = o.bbox as [number, number, number, number];
    const cropFile = cropEntries[i];
    if (
      !(cropFile instanceof File) ||
      x < 0 ||
      y < 0 ||
      w < 1 ||
      h < 1 ||
      x + w > width ||
      y + h > height ||
      !(await validCrop(cropFile, w, h))
    ) {
      return { response: invalid(`bad_crop_${i}: bbox=${JSON.stringify(o.bbox)} size=${width}x${height}`) };
    }
    let fontTypeSlug: FontTypeSlug | null = null;
    if (o.font_type != null && o.font_type !== "") {
      if (!isFontTypeSlug(o.font_type)) {
        return { response: invalid(`bad_font_type_${i}`) };
      }
      fontTypeSlug = o.font_type;
    }
    crops.push(cropFile);
    occurrences.push({
      label: o.label,
      ocr_raw_char: o.ocr_raw_char,
      cluster_label: o.cluster_label,
      cluster_id: o.cluster_id,
      bbox: [x, y, w, h],
      box_source: o.box_source === "vision" ? "vision" : null,
      font_type_slug: fontTypeSlug,
    });
  }

  const licenceId = await DB.prepare("SELECT id FROM licences WHERE slug=?").bind(licence).first<number>("id");
  const categoryIds: number[] = [];
  if (categorySlugs.length > 0) {
    const placeholders = categorySlugs.map(() => "?").join(", ");
    const catRes = await DB.prepare(`SELECT id, slug FROM categories WHERE slug IN (${placeholders})`)
      .bind(...categorySlugs)
      .all<{ id: number; slug: string }>();
    const bySlug = new Map((catRes.results ?? []).map(r => [r.slug, r.id]));
    for (const slug of categorySlugs) {
      const id = bySlug.get(slug);
      if (!id) return { response: invalid(`bad_category: ${slug}`) };
      categoryIds.push(id);
    }
  }
  if (!licenceId) {
    return { response: invalid(`bad_licence: ${licence}`) };
  }

  const cities = await listCities();
  const rawCityKey = String(data.get("city_key") ?? "").trim();
  let city = String(data.get("city") ?? "").trim();
  const listed = rawCityKey ? cities.find(c => c.key === rawCityKey) : matchCity(city, cities);
  if (rawCityKey && !listed) return { response: invalid(`unknown_city_key: ${rawCityKey}`) };
  if (listed) city = listed.name;
  let country = String(data.get("country") ?? "").trim();
  if (listed) country = countryFromCityKey(listed.key) ?? "";

  const rawDate = data.get("date_photographed");
  if (
    rawDate &&
    (typeof rawDate !== "string" ||
      !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(rawDate) ||
      !Number.isFinite(Date.parse(rawDate)) ||
      !new Date(rawDate).toISOString().startsWith(rawDate))
  ) {
    return { response: invalid(`bad_date: ${String(rawDate)}`) };
  }
  if (city.length > 100 || country.length > 100) return { response: invalid("city_or_country_too_long") };

  const rawCalligrapher = data.get("calligrapher");
  if (rawCalligrapher != null && typeof rawCalligrapher !== "string") {
    return { response: invalid("bad_calligrapher") };
  }
  const calligrapher = typeof rawCalligrapher === "string" ? rawCalligrapher.trim() : "";
  if (calligrapher.length > 80) return { response: invalid("calligrapher_too_long") };

  const lat = data.get("lat"), lng = data.get("lng");
  const latitude = lat ? Number(lat) : null, longitude = lng ? Number(lng) : null;
  if (
    (lat || lng) &&
    (!Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      Math.abs(latitude!) > 90 ||
      Math.abs(longitude!) > 180 ||
      (!latitude && !longitude))
  ) {
    return { response: invalid(`bad_coords: ${lat},${lng}`) };
  }

  const rawMeta = data.get("metadata_json");
  let metadataJson: string | null = null;
  if (rawMeta != null && String(rawMeta).trim()) {
    const parsedMeta = parseCameraMetadataJson(String(rawMeta));
    if (!parsedMeta) return { response: invalid("bad_metadata_json") };
    metadataJson = JSON.stringify(parsedMeta);
  }

  return {
    payload: {
      original,
      thumb,
      crops,
      width,
      height,
      occurrences,
      licenceId,
      categoryIds,
      city: city || null,
      cityKey: listed?.key ?? null,
      country: country || null,
      calligrapher: calligrapher || null,
      date: typeof rawDate === "string" && rawDate ? rawDate : null,
      latitude,
      longitude,
      metadataJson,
    },
  };
}

function buildOccurrenceStatements(DB: Archive["DB"], photoId: string, occurrences: ValidatedOccurrence[], cropKeys: string[]) {
  const statements = [];
  for (const [i, o] of occurrences.entries()) {
    const corrected = o.ocr_raw_char && o.ocr_raw_char !== o.label;
    statements.push(
      DB.prepare("INSERT INTO glyphs (character) VALUES (?) ON CONFLICT(character) DO NOTHING").bind(o.label),
      DB.prepare(`
        INSERT INTO glyph_occurrences (photo_id, glyph_id, ocr_raw_char, label, bbox_x, bbox_y, bbox_w, bbox_h,
          r2_crop_key, recognition_status, focus_rank, cluster_id, cluster_label, box_source, font_type_slug)
        VALUES (?, (SELECT id FROM glyphs WHERE character=?), ?, ?, ?, ?, ?, ?, ?, ?, 'primary', ?, ?, ?, ?)`)
        .bind(
          photoId,
          o.label,
          o.ocr_raw_char,
          o.label,
          ...o.bbox,
          cropKeys[i],
          corrected ? "corrected" : "approved",
          o.cluster_id,
          o.cluster_label,
          o.box_source,
          o.font_type_slug,
        ),
    );
  }
  return statements;
}

function buildPhotoCategoryStatements(DB: Archive["DB"], photoId: string, categoryIds: number[]) {
  return [
    DB.prepare("DELETE FROM photo_categories WHERE photo_id = ?").bind(photoId),
    ...categoryIds.map(catId =>
      DB.prepare("INSERT INTO photo_categories (photo_id, category_id) VALUES (?, ?)").bind(photoId, catId),
    ),
  ];
}

export async function publish(
  data: FormData,
  { DB, IMAGES }: Archive,
  contributorId: string,
  options: PublishOptions = {},
) {
  const validated = await validateSubmission(data, DB);
  if ("response" in validated) return validated.response;
  const p = validated.payload;

  const digest = await crypto.subtle.digest("SHA-256", await p.original.arrayBuffer());
  const id = Array.from(new Uint8Array(digest, 0, 8), n => n.toString(16).padStart(2, "0")).join("");
  const prefix = `photos/${id}`;
  const keys = [`${prefix}/original.jpg`, `${prefix}/thumb.jpg`, ...p.crops.map((_, i) => `${prefix}/crops/${i}.jpg`)];
  const duplicate = () => Response.json({ id }, { status: 409 });
  if (await DB.prepare("SELECT id FROM photos WHERE id=?").bind(id).first()) return duplicate();

  const status = options.asDraft ? "draft" : options.requireModeration ? "pending" : "published";
  const statements = [
    DB.prepare(`
      INSERT INTO photos (id, contributor_id, category_id, licence_id, city, city_key, country, calligrapher, lat, lng,
        date_photographed, width, height, metadata_json, r2_original_key, r2_thumb_key, status, published_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ${status === "published" ? "datetime('now')" : "NULL"}, datetime('now'))`)
      .bind(
        id,
        contributorId,
        p.categoryIds[0] ?? null,
        p.licenceId,
        p.city,
        p.cityKey,
        p.country,
        p.calligrapher,
        p.latitude,
        p.longitude,
        p.date,
        p.width,
        p.height,
        p.metadataJson,
        keys[0],
        keys[1],
        status,
      ),
    ...buildPhotoCategoryStatements(DB, id, p.categoryIds),
    ...buildOccurrenceStatements(DB, id, p.occurrences, keys.slice(2)),
    ...(status === "published"
      ? buildStatsSyncStatements(DB, {
          labels: p.occurrences.map(o => o.label),
          cityKeys: [p.cityKey],
          categoryIds: p.categoryIds,
          contributorIds: [contributorId],
          fontSlugs: p.occurrences.map(o => o.font_type_slug),
        })
      : []),
  ];

  // Never overwrite an import or delete another request's objects on rollback.
  const written: string[] = [];
  try {
    for (const [i, file] of [p.original, p.thumb, ...p.crops].entries()) {
      const stored = await IMAGES.put(keys[i], await file.arrayBuffer(), {
        onlyIf: { etagDoesNotMatch: "*" },
        httpMetadata: {
          contentType: file.type,
          cacheControl: "public, max-age=31536000, immutable",
        },
      });
      if (!stored) {
        if (!i) return duplicate();
        throw new Error("Image path already occupied");
      }
      written.push(keys[i]);
    }
    await DB.batch(statements);
  } catch (error) {
    if (written.length && !(await DB.prepare("SELECT id FROM photos WHERE id=?").bind(id).first())) {
      await IMAGES.delete(written);
    }
    throw error;
  }
  if (status === "published") {
    await writeAudit(DB, {
      actorId: contributorId,
      action: "photo_publish",
      photoId: id,
      after: await photoSnapshot(DB, id),
    });
  }
  return Response.json({ id, status }, { status: 201 });
}

export async function updatePhoto(
  photoId: string,
  data: FormData,
  { DB, IMAGES }: Archive,
  userId: string,
  admin = false,
  keepCorrectionId?: number,
) {
  const existing = await DB.prepare(
    "SELECT id, contributor_id, category_id, city_key, calligrapher, r2_original_key, r2_thumb_key, status FROM photos WHERE id = ?",
  )
    .bind(photoId)
    .first<{
      id: string;
      contributor_id: string | null;
      category_id: number | null;
      city_key: string | null;
      calligrapher: string | null;
      r2_original_key: string;
      r2_thumb_key: string;
      status: string;
    }>();

  if (!existing || existing.status === "rejected") {
    return new Response("找不到這張相片。", { status: 404 });
  }
  if (!admin && (!existing.contributor_id || existing.contributor_id !== userId)) {
    return new Response("你沒有權限編輯這張相片。", { status: 403 });
  }
  const before = await photoSnapshot(DB, photoId);

  const validated = await validateSubmission(data, DB);
  if ("response" in validated) return validated.response;
  const p = validated.payload;
  const nextStatus = existing.status === "draft" && data.get("publish") === "1" ? "published" : existing.status;
  const syncPublic = nextStatus === "published";

  const [oldCrops, oldCats] = await Promise.all([
    DB.prepare("SELECT label, r2_crop_key, font_type_slug FROM glyph_occurrences WHERE photo_id = ?")
      .bind(photoId)
      .all<{ label: string; r2_crop_key: string; font_type_slug: string | null }>(),
    DB.prepare("SELECT category_id FROM photo_categories WHERE photo_id = ?")
      .bind(photoId)
      .all<{ category_id: number }>(),
  ]);
  const oldKeys = [
    existing.r2_original_key,
    existing.r2_thumb_key,
    ...(oldCrops.results ?? []).map(r => r.r2_crop_key),
  ];
  const oldLabels = (oldCrops.results ?? []).map(r => r.label);
  const oldFonts = (oldCrops.results ?? []).map(r => r.font_type_slug);
  const oldCatIds = (oldCats.results ?? []).map(r => r.category_id);

  // Use a fresh revision path so `Cache-Control: immutable` browsers/CDNs immediately fetch updated crops/photos.
  const revBytes = new Uint8Array(4);
  crypto.getRandomValues(revBytes);
  const rev = Array.from(revBytes, b => b.toString(16).padStart(2, "0")).join("");
  const prefix = `photos/${photoId}/${rev}`;
  const keys = [`${prefix}/original.jpg`, `${prefix}/thumb.jpg`, ...p.crops.map((_, i) => `${prefix}/crops/${i}.jpg`)];

  const statements = [
    DB.prepare(`
      UPDATE photos
      SET category_id = ?, licence_id = ?, city = ?, city_key = ?, country = ?, calligrapher = ?,
          lat = ?, lng = ?, date_photographed = ?, width = ?, height = ?,
          metadata_json = COALESCE(?, metadata_json),
          r2_original_key = ?, r2_thumb_key = ?,
          status = ?,
          published_at = CASE WHEN ? = 'published' AND published_at IS NULL THEN datetime('now') ELSE published_at END,
          updated_at = datetime('now')
      WHERE id = ?
    `).bind(
      p.categoryIds[0] ?? null,
      p.licenceId,
      p.city,
      p.cityKey,
      p.country,
      p.calligrapher,
      p.latitude,
      p.longitude,
      p.date,
      p.width,
      p.height,
      p.metadataJson,
      keys[0],
      keys[1],
      nextStatus,
      nextStatus,
      photoId,
    ),
    ...buildPhotoCategoryStatements(DB, photoId, p.categoryIds),
    DB.prepare("DELETE FROM glyph_occurrences WHERE photo_id = ?").bind(photoId),
    ...buildOccurrenceStatements(DB, photoId, p.occurrences, keys.slice(2)),
    DB.prepare("DELETE FROM glyphs WHERE id NOT IN (SELECT DISTINCT glyph_id FROM glyph_occurrences)"),
    ...(syncPublic
      ? buildStatsSyncStatements(DB, {
          labels: [...oldLabels, ...p.occurrences.map(o => o.label)],
          cityKeys: [existing.city_key, p.cityKey],
          categoryIds: [existing.category_id, ...oldCatIds, ...p.categoryIds],
          contributorIds: [existing.contributor_id],
          fontSlugs: [...oldFonts, ...p.occurrences.map(o => o.font_type_slug)],
        })
      : []),
  ];

  const written: string[] = [];
  try {
    for (const [i, file] of [p.original, p.thumb, ...p.crops].entries()) {
      await IMAGES.put(keys[i], await file.arrayBuffer(), {
        httpMetadata: {
          contentType: file.type,
          cacheControl: "public, max-age=31536000, immutable",
        },
      });
      written.push(keys[i]);
    }
    await DB.batch(statements);
  } catch (error) {
    if (written.length) {
      await IMAGES.delete(written).catch(() => undefined);
    }
    throw error;
  }

  const obsolete = oldKeys.filter(k => !keys.includes(k));
  if (obsolete.length) {
    await IMAGES.delete(obsolete).catch(() => undefined);
  }
  if (syncPublic) {
    await purgePublicPaths(getAppEnv().APP_ORIGIN, [
      `/photos/${photoId}`,
      ...new Set([...oldLabels, ...p.occurrences.map(o => o.label)]).values(),
    ].map(x => (x.startsWith("/") ? x : `/glyphs/${encodeURIComponent(x)}`)).concat(
      [...new Set([existing.calligrapher, p.calligrapher].filter((name): name is string => !!name))]
        .map(name => `/calligraphers/${encodeURIComponent(name)}`),
    ).concat(INDEX_PREVIEW_PATHS), getAppEnv().CF_VERSION_METADATA?.id);
  }

  if (keepCorrectionId) {
    await DB.prepare(
      `UPDATE corrections SET status = 'rejected', review_note = 'stale', reviewed_at = datetime('now')
       WHERE photo_id = ? AND status = 'pending' AND id != ?`,
    ).bind(photoId, keepCorrectionId).run();
  } else {
    await staleClosePending(DB, photoId);
  }
  if (nextStatus === "published" && existing.status !== "published") {
    await writeAudit(DB, { actorId: userId, action: "photo_publish", photoId, before, after: await photoSnapshot(DB, photoId) });
  } else {
    await writeAudit(DB, { actorId: userId, action: "photo_edit", photoId, before, after: await photoSnapshot(DB, photoId) });
  }

  return Response.json({ id: photoId, status: nextStatus }, { status: 200 });
}

export async function deletePhoto(
  photoId: string,
  { DB, IMAGES }: Archive,
  userId: string,
  admin = false,
) {
  const existing = await DB.prepare(
    "SELECT id, contributor_id, category_id, city_key, calligrapher, r2_original_key, r2_thumb_key, status FROM photos WHERE id = ?",
  )
    .bind(photoId)
    .first<{
      id: string;
      contributor_id: string | null;
      category_id: number | null;
      city_key: string | null;
      calligrapher: string | null;
      r2_original_key: string;
      r2_thumb_key: string;
      status: string;
    }>();

  if (!existing || existing.status === "rejected") return new Response("找不到這張相片。", { status: 404 });
  if (!admin && (!existing.contributor_id || existing.contributor_id !== userId)) {
    return new Response("你沒有權限刪除這張相片。", { status: 403 });
  }
  const before = await photoSnapshot(DB, photoId);

  const [crops, oldCats] = await Promise.all([
    DB.prepare("SELECT label, r2_crop_key, font_type_slug FROM glyph_occurrences WHERE photo_id = ?")
      .bind(photoId)
      .all<{ label: string; r2_crop_key: string; font_type_slug: string | null }>(),
    DB.prepare("SELECT category_id FROM photo_categories WHERE photo_id = ?")
      .bind(photoId)
      .all<{ category_id: number }>(),
  ]);
  const keys = [existing.r2_original_key, existing.r2_thumb_key, ...(crops.results ?? []).map(r => r.r2_crop_key)];
  const labels = (crops.results ?? []).map(r => r.label);
  const fontSlugs = (crops.results ?? []).map(r => r.font_type_slug);
  const catIds = (oldCats.results ?? []).map(r => r.category_id);

  await DB.batch([
    DB.prepare("UPDATE photos SET status = 'rejected', updated_at = datetime('now') WHERE id = ?").bind(photoId),
    ...buildStatsSyncStatements(DB, {
      labels,
      cityKeys: [existing.city_key],
      categoryIds: [existing.category_id, ...catIds],
      contributorIds: [existing.contributor_id],
      fontSlugs,
    }),
  ]);

  if ((await DB.prepare("SELECT status FROM photos WHERE id = ?").bind(photoId).first<{ status: string }>())?.status !== "rejected") {
    return new Response("無法刪除這張相片。", { status: 409 });
  }

  await staleClosePending(DB, photoId);
  await writeAudit(DB, { actorId: userId, action: "photo_delete", photoId, before, after: { status: "rejected" } });

  // shortcut: a failed object delete leaves unused files in storage, retry the delete if the bucket grows.
  if (keys.length) await IMAGES.delete(keys).catch(() => undefined);
  await purgePublicPaths(getAppEnv().APP_ORIGIN, [
    `/photos/${photoId}`,
    ...[...new Set(labels)].map(l => `/glyphs/${encodeURIComponent(l)}`),
    ...(existing.calligrapher ? [`/calligraphers/${encodeURIComponent(existing.calligrapher)}`] : []),
    ...INDEX_PREVIEW_PATHS,
  ], getAppEnv().CF_VERSION_METADATA?.id);
  return new Response(null, { status: 204 });
}

export async function deleteGlyph(
  occurrenceId: number,
  archive: Archive,
  userId: string,
  admin = false,
) {
  const { DB, IMAGES } = archive;
  const row = await DB.prepare(
    `
    SELECT o.id, o.photo_id, o.label, o.r2_crop_key, o.font_type_slug, p.contributor_id, p.calligrapher
    FROM glyph_occurrences o
    JOIN photos p ON p.id = o.photo_id
    WHERE o.id = ?
    `,
  )
    .bind(occurrenceId)
    .first<{
      id: number;
      photo_id: string;
      label: string;
      r2_crop_key: string;
      font_type_slug: string | null;
      contributor_id: string | null;
      calligrapher: string | null;
    }>();

  if (!row) return new Response("找不到這個字例。", { status: 404 });
  if (!admin && (!row.contributor_id || row.contributor_id !== userId)) {
    return new Response("你沒有權限刪除這個字例。", { status: 403 });
  }

  const count = await DB.prepare("SELECT COUNT(*) AS n FROM glyph_occurrences WHERE photo_id = ?")
    .bind(row.photo_id)
    .first<{ n: number }>();
  if ((count?.n ?? 0) <= 1) return deletePhoto(row.photo_id, archive, userId, admin);

  const before = await photoSnapshot(DB, row.photo_id);
  await DB.batch([
    DB.prepare("DELETE FROM glyph_occurrences WHERE id = ?").bind(occurrenceId),
    DB.prepare("DELETE FROM glyphs WHERE id NOT IN (SELECT DISTINCT glyph_id FROM glyph_occurrences)"),
    DB.prepare("UPDATE photos SET updated_at = datetime('now') WHERE id = ?").bind(row.photo_id),
    ...buildStatsSyncStatements(DB, { labels: [row.label], fontSlugs: [row.font_type_slug] }),
  ]);
  if (await DB.prepare("SELECT id FROM glyph_occurrences WHERE id = ?").bind(occurrenceId).first()) {
    return new Response("無法刪除這個字例。", { status: 409 });
  }
  await staleClosePending(DB, row.photo_id);
  await writeAudit(DB, {
    actorId: userId,
    action: "glyph_delete",
    photoId: row.photo_id,
    occurrenceId,
    before,
    after: await photoSnapshot(DB, row.photo_id),
  });
  await IMAGES.delete([row.r2_crop_key]).catch(() => undefined);
  await purgePublicPaths(getAppEnv().APP_ORIGIN, [
    `/photos/${row.photo_id}`,
    `/glyphs/${encodeURIComponent(row.label)}`,
    ...(row.calligrapher ? [`/calligraphers/${encodeURIComponent(row.calligrapher)}`] : []),
    ...INDEX_PREVIEW_PATHS,
  ], getAppEnv().CF_VERSION_METADATA?.id);
  return new Response(null, { status: 204 });
}
