import { parseCameraMetadataJson } from "@/lib/exif";
import { requireActiveUser } from "@/lib/auth";
import { isAllowedOrigin } from "@/lib/auth-core";
import { getAppEnv } from "@/lib/env";
import { buildMediaUrl } from "@/lib/media";
import { deletePhoto, updatePhoto } from "@/lib/publish";

const PHOTO_ID = /^[0-9a-f]{16}$/;

type EditPhoto = {
  id: string;
  city: string | null;
  city_key: string | null;
  country: string | null;
  date_photographed: string | null;
  calligrapher: string | null;
  lat: number | null;
  lng: number | null;
  metadata_json: string | null;
  r2_original_key: string;
  category_slug: string | null;
  licence_slug: string;
  status: string;
};

type EditOccurrence = {
  label: string;
  ocr_raw_char: string;
  bbox_x: number;
  bbox_y: number;
  bbox_w: number;
  bbox_h: number;
  cluster_label: string | null;
  box_source: string | null;
  font_type_slug: string | null;
};

export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const headers = { "Cache-Control": "no-store" };
  if (!PHOTO_ID.test(id)) return new Response(null, { status: 404, headers });

  const auth = await requireActiveUser(request);
  if ("response" in auth) return auth.response;

  const { DB } = getAppEnv();
  const photo = await DB.prepare(
    `
    SELECT p.id, p.city, p.city_key, p.country, p.date_photographed, p.calligrapher, p.lat, p.lng,
           p.metadata_json, p.r2_original_key, p.status,
           c.slug AS category_slug, l.slug AS licence_slug
    FROM photos p
    LEFT JOIN categories c ON c.id = p.category_id
    JOIN licences l ON l.id = p.licence_id
    WHERE p.id = ? AND p.contributor_id = ? AND p.status != 'rejected'
    `,
  )
    .bind(id, auth.user.id)
    .first<EditPhoto>();
  if (!photo) return new Response(null, { status: 404, headers });

  const [occurrences, catRows] = await Promise.all([
    DB.prepare(
      `
      SELECT label, ocr_raw_char, bbox_x, bbox_y, bbox_w, bbox_h, cluster_label, box_source, font_type_slug
      FROM glyph_occurrences
      WHERE photo_id = ?
      ORDER BY id
      `,
    )
      .bind(id)
      .all<EditOccurrence>(),
    DB.prepare(
      `
      SELECT c.slug
      FROM photo_categories pc
      JOIN categories c ON c.id = pc.category_id
      WHERE pc.photo_id = ?
      ORDER BY c.sort_order
      `,
    )
      .bind(id)
      .all<{ slug: string }>(),
  ]);
  const categorySlugs = (catRows.results ?? []).map(r => r.slug);
  if (categorySlugs.length === 0 && photo.category_slug) {
    categorySlugs.push(photo.category_slug);
  }

  return Response.json(
    {
      id: photo.id,
      original_url: buildMediaUrl(photo.r2_original_key),
      city: photo.city,
      city_key: photo.city_key,
      country: photo.country,
      date_photographed: photo.date_photographed,
      calligrapher: photo.calligrapher,
      category_slug: categorySlugs[0] ?? null,
      category_slugs: categorySlugs,
      licence_slug: photo.licence_slug,
      status: photo.status,
      lat: photo.lat,
      lng: photo.lng,
      camera: parseCameraMetadataJson(photo.metadata_json),
      occurrences: (occurrences.results ?? []).map(o => ({
        label: o.label,
        ocr_raw_char: o.ocr_raw_char,
        bbox: [o.bbox_x, o.bbox_y, o.bbox_w, o.bbox_h],
        cluster_label: o.cluster_label,
        box_source: o.box_source === "vision" ? "vision" : null,
        font_type: o.font_type_slug,
      })),
    },
    { headers },
  );
}

export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const env = getAppEnv();
  if (!isAllowedOrigin(request, env.APP_ORIGIN)) return new Response(null, { status: 403 });

  const { id } = await ctx.params;
  if (!PHOTO_ID.test(id)) return new Response("找不到這張相片。", { status: 404 });

  const auth = await requireActiveUser(request);
  if ("response" in auth) return auth.response;

  const size = Number(request.headers.get("content-length"));
  if (size && size > 24 * 1024 * 1024) return new Response(null, { status: 413 });
  if (!request.headers.get("content-type")?.startsWith("multipart/form-data;")) {
    return new Response(null, { status: 415 });
  }

  const data = await request.formData().catch(() => null);
  if (!data) return new Response(null, { status: 400 });

  try {
    return await updatePhoto(id, data, env, auth.user.id);
  } catch (error) {
    console.error("Photo update failed", error);
    return new Response(null, { status: 500 });
  }
}

export async function DELETE(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const env = getAppEnv();
  if (!isAllowedOrigin(request, env.APP_ORIGIN)) return new Response(null, { status: 403 });

  const { id } = await ctx.params;
  if (!PHOTO_ID.test(id)) return new Response("找不到這張相片。", { status: 404 });

  const auth = await requireActiveUser(request);
  if ("response" in auth) return auth.response;

  try {
    return await deletePhoto(id, env, auth.user.id);
  } catch (error) {
    console.error("Photo delete failed", error);
    return new Response(null, { status: 500 });
  }
}
