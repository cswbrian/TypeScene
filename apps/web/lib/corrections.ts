import type { env } from "cloudflare:workers";
import {
  bumpPhotoUpdatedAt,
  canReviewCorrection,
  canSuggestPhoto,
  photoSnapshot,
  staleClosePending,
  writeAudit,
  type Actor,
} from "./audit.ts";
import { isAdminRole } from "./auth-core.ts";
import { updatePhoto } from "./publish.ts";

type Archive = Pick<typeof env, "DB" | "IMAGES">;
type DB = Archive["DB"];

export { canEditPhoto, canReviewCorrection, canSuggestPhoto } from "./audit.ts";

export const MAX_PENDING_SUGGESTIONS = 10;

export type SuggestionPayload = {
  city?: string | null;
  city_key?: string | null;
  country?: string | null;
  date_photographed?: string | null;
  calligrapher?: string | null;
  category_slugs?: string[];
  lat?: number | null;
  lng?: number | null;
  occurrences?: {
    label: string;
    ocr_raw_char?: string;
    bbox: [number, number, number, number];
    cluster_label?: string | null;
    box_source?: "vision" | null;
    font_type?: string | null;
  }[];
  note?: string | null;
};

function asPayload(value: unknown): SuggestionPayload | null {
  if (!value || typeof value !== "object") return null;
  return value as SuggestionPayload;
}

export async function createCorrection(DB: DB, photoId: string, userId: string, raw: unknown) {
  const payload = asPayload(raw);
  if (!payload) return { status: 400 as const };
  const photo = await DB.prepare(
    "SELECT id, contributor_id, status, updated_at FROM photos WHERE id = ?",
  ).bind(photoId).first<{ id: string; contributor_id: string | null; status: string; updated_at: string }>();
  if (!photo || photo.status !== "published") return { status: 404 as const };
  if (!canSuggestPhoto(userId, photo.contributor_id)) return { status: 403 as const };

  const pendingUser = await DB.prepare(
    "SELECT COUNT(*) AS n FROM corrections WHERE proposer_id = ? AND status = 'pending'",
  ).bind(userId).first<{ n: number }>();
  if ((pendingUser?.n ?? 0) >= MAX_PENDING_SUGGESTIONS) return { status: 429 as const };

  const pendingPhoto = await DB.prepare(
    "SELECT id FROM corrections WHERE photo_id = ? AND status = 'pending'",
  ).bind(photoId).first();
  if (pendingPhoto) return { status: 409 as const };

  const snapshot = await photoSnapshot(DB, photoId);
  const stored = {
    city: payload.city ?? snapshot?.city ?? null,
    city_key: payload.city_key ?? snapshot?.city_key ?? null,
    country: payload.country ?? snapshot?.country ?? null,
    date_photographed: payload.date_photographed ?? snapshot?.date_photographed ?? null,
    calligrapher: payload.calligrapher ?? snapshot?.calligrapher ?? null,
    category_slugs: payload.category_slugs ?? snapshot?.category_slugs ?? [],
    lat: payload.lat ?? snapshot?.lat ?? null,
    lng: payload.lng ?? snapshot?.lng ?? null,
    occurrences: payload.occurrences ?? snapshot?.occurrences ?? [],
  };
  const note = typeof payload.note === "string" ? payload.note.trim().slice(0, 280) : null;
  const result = await DB.prepare(
    `INSERT INTO corrections (photo_id, proposer_id, payload_json, base_updated_at, note, status)
     VALUES (?, ?, ?, ?, ?, 'pending')`,
  ).bind(photoId, userId, JSON.stringify(stored), photo.updated_at, note).run();
  return { status: 201 as const, id: Number(result.meta.last_row_id) };
}

export async function getCorrection(DB: DB, id: number, actor: Actor) {
  const row = await DB.prepare(
    `SELECT c.*, p.contributor_id, p.status AS photo_status, p.updated_at AS photo_updated_at, p.r2_original_key
     FROM corrections c JOIN photos p ON p.id = c.photo_id WHERE c.id = ?`,
  ).bind(id).first<{
    id: number;
    photo_id: string;
    proposer_id: string;
    payload_json: string;
    base_updated_at: string;
    note: string | null;
    status: string;
    reviewer_id: string | null;
    review_note: string | null;
    contributor_id: string | null;
    photo_status: string;
    photo_updated_at: string;
    r2_original_key: string;
  }>();
  if (!row) return null;
  const allowed = actor.id === row.proposer_id || canReviewCorrection(actor.id, actor.role, row.contributor_id);
  if (!allowed) return null;
  return row;
}

export async function approveCorrection(
  id: number,
  data: FormData,
  archive: Archive,
  actor: Actor,
) {
  const row = await getCorrection(archive.DB, id, actor);
  if (!row) return new Response(null, { status: 404 });
  if (!canReviewCorrection(actor.id, actor.role, row.contributor_id)) return new Response(null, { status: 403 });
  if (row.status !== "pending" || row.photo_status !== "published" || row.photo_updated_at !== row.base_updated_at) {
    return new Response("stale", { status: 409 });
  }
  const before = await photoSnapshot(archive.DB, row.photo_id);
  const updated = await updatePhoto(row.photo_id, data, archive, actor.id, true, id);
  if (!updated.ok) return updated;
  await archive.DB.prepare(
    `UPDATE corrections SET status = 'approved', reviewer_id = ?, reviewed_at = datetime('now') WHERE id = ? AND status = 'pending'`,
  ).bind(actor.id, id).run();
  await writeAudit(archive.DB, {
    actorId: actor.id,
    action: "correction_approve",
    photoId: row.photo_id,
    correctionId: id,
    before,
    after: await photoSnapshot(archive.DB, row.photo_id),
  });
  return updated;
}

export async function rejectCorrection(DB: DB, id: number, actor: Actor, reason?: string | null) {
  const row = await getCorrection(DB, id, actor);
  if (!row) return { status: 404 as const };
  if (!canReviewCorrection(actor.id, actor.role, row.contributor_id)) return { status: 403 as const };
  if (row.status !== "pending") return { status: 409 as const };
  const note = reason?.trim().slice(0, 280) || null;
  await DB.prepare(
    `UPDATE corrections SET status = 'rejected', reviewer_id = ?, review_note = ?, reviewed_at = datetime('now')
     WHERE id = ? AND status = 'pending'`,
  ).bind(actor.id, note, id).run();
  await writeAudit(DB, {
    actorId: actor.id,
    action: "correction_reject",
    photoId: row.photo_id,
    correctionId: id,
    before: { status: "pending" },
    after: { status: "rejected", review_note: note },
  });
  return { status: 200 as const };
}

const DASH_PAGE = 50;
const PHOTO_PAGE = 36;
const AUDIT_PAGE = 100;

function parseCursor(cursor?: string | null) {
  if (!cursor) return { date: null as string | null, id: null as string | null };
  const sep = cursor.indexOf("|");
  if (sep <= 0) return { date: null as string | null, id: null as string | null };
  return { date: cursor.slice(0, sep), id: cursor.slice(sep + 1) };
}

function pageOf<T extends { id: string | number }>(rows: T[], limit: number, date: (row: T) => string | null) {
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const last = items[items.length - 1];
  const stamp = last ? date(last) : null;
  return { items, next: hasMore && last && stamp ? `${stamp}|${last.id}` : null };
}

export type DashboardSection = "reviews" | "suggestions" | "photos" | "activity";

type DashboardCursors = Partial<Record<DashboardSection, string | null>>;
type DashboardRow = {
  id: string | number;
  created_at?: string | null;
  published_at?: string | null;
  [key: string]: unknown;
};
type DashboardPage = { items: DashboardRow[]; next: string | null };
const DASHBOARD_SECTIONS: DashboardSection[] = ["reviews", "suggestions", "photos", "activity"];

async function listDashboardSection(DB: DB, actor: Actor, section: DashboardSection, cursor?: string | null): Promise<DashboardPage> {
  const parsed = parseCursor(cursor);
  if (section === "reviews") {
    const admin = isAdminRole(actor.role);
    const rows = await DB.prepare(
      admin
        ? `SELECT c.id, c.photo_id, c.proposer_id, c.note, c.created_at, u.display_name AS proposer_name,
                  (SELECT group_concat(label, '') FROM (
                     SELECT label FROM glyph_occurrences WHERE photo_id = c.photo_id ORDER BY id
                   )) AS labels
           FROM corrections c JOIN users u ON u.id = c.proposer_id
           WHERE c.status = 'pending'
             AND (? IS NULL OR c.created_at < ? OR (c.created_at = ? AND c.id < ?))
           ORDER BY c.created_at DESC, c.id DESC LIMIT ?`
        : `SELECT c.id, c.photo_id, c.proposer_id, c.note, c.created_at, u.display_name AS proposer_name,
                  (SELECT group_concat(label, '') FROM (
                     SELECT label FROM glyph_occurrences WHERE photo_id = c.photo_id ORDER BY id
                   )) AS labels
           FROM corrections c
           JOIN photos p ON p.id = c.photo_id
           JOIN users u ON u.id = c.proposer_id
           WHERE c.status = 'pending' AND p.contributor_id = ?
             AND (? IS NULL OR c.created_at < ? OR (c.created_at = ? AND c.id < ?))
           ORDER BY c.created_at DESC, c.id DESC LIMIT ?`,
    ).bind(...(admin
      ? [parsed.date, parsed.date, parsed.date, parsed.id, DASH_PAGE + 1]
      : [actor.id, parsed.date, parsed.date, parsed.date, parsed.id, DASH_PAGE + 1])).all<DashboardRow>();
    const page = pageOf(rows.results ?? [], DASH_PAGE, row => String(row.created_at));
    return { items: page.items, next: page.next };
  }

  if (section === "suggestions") {
    const rows = await DB.prepare(
      `SELECT c.id, c.photo_id, c.status, c.review_note, c.created_at, c.reviewed_at, p.status AS photo_status,
              (SELECT group_concat(label, '') FROM (
                 SELECT label FROM glyph_occurrences WHERE photo_id = c.photo_id ORDER BY id
               )) AS labels
       FROM corrections c JOIN photos p ON p.id = c.photo_id
       WHERE c.proposer_id = ?
         AND (? IS NULL OR c.created_at < ? OR (c.created_at = ? AND c.id < ?))
       ORDER BY c.created_at DESC, c.id DESC LIMIT ?`,
    ).bind(actor.id, parsed.date, parsed.date, parsed.date, parsed.id, DASH_PAGE + 1).all<DashboardRow>();
    const page = pageOf(rows.results ?? [], DASH_PAGE, row => String(row.created_at));
    return { items: page.items, next: page.next };
  }

  if (section === "photos") {
    const rows = await DB.prepare(
      `SELECT p.id, p.city, p.status, p.published_at, p.created_at, p.calligrapher,
              (SELECT COUNT(*) FROM glyph_occurrences o WHERE o.photo_id = p.id) AS glyph_count,
              (SELECT group_concat(label, '') FROM (
                 SELECT label FROM glyph_occurrences WHERE photo_id = p.id ORDER BY id
               )) AS labels,
              (SELECT group_concat(name_zh, '、') FROM (
                 SELECT DISTINCT ft.name_zh FROM glyph_occurrences o
                 JOIN font_types ft ON ft.slug = o.font_type_slug
                 WHERE o.photo_id = p.id
               )) AS font_types_zh,
              (SELECT group_concat(name_en, ', ') FROM (
                 SELECT DISTINCT ft.name_en FROM glyph_occurrences o
                 JOIN font_types ft ON ft.slug = o.font_type_slug
                 WHERE o.photo_id = p.id
               )) AS font_types_en
       FROM photos p
       WHERE p.contributor_id = ? AND p.status = 'published'
         AND (? IS NULL OR p.published_at < ? OR (p.published_at = ? AND p.id < ?))
       ORDER BY p.published_at DESC, p.id DESC LIMIT ?`,
    ).bind(actor.id, parsed.date, parsed.date, parsed.date, parsed.id, PHOTO_PAGE + 1).all<DashboardRow>();
    const page = pageOf(rows.results ?? [], PHOTO_PAGE, row => row.published_at ? String(row.published_at) : null);
    return { items: page.items, next: page.next };
  }

  const rows = await DB.prepare(
    `SELECT a.id, a.actor_id, a.action, a.photo_id, a.occurrence_id, a.correction_id,
            a.before_json, a.after_json, a.created_at, p.status AS photo_status, u.display_name AS actor_name
     FROM audit_events a
     LEFT JOIN photos p ON p.id = a.photo_id
     LEFT JOIN users u ON u.id = a.actor_id
     WHERE (a.actor_id = ? OR p.contributor_id = ?)
       AND (? IS NULL OR a.created_at < ? OR (a.created_at = ? AND a.id < ?))
     ORDER BY a.created_at DESC, a.id DESC LIMIT ?`,
  ).bind(actor.id, actor.id, parsed.date, parsed.date, parsed.date, parsed.id, DASH_PAGE + 1).all<DashboardRow>();
  const page = pageOf(rows.results ?? [], DASH_PAGE, row => String(row.created_at));
  return { items: page.items, next: page.next };
}

export async function listDashboard(
  DB: DB,
  actor: Actor,
  cursors: DashboardCursors = {},
  sections: readonly DashboardSection[] = DASHBOARD_SECTIONS,
) {
  const selected = new Set(sections);
  const pages = await Promise.all(
    DASHBOARD_SECTIONS.map(section => selected.has(section)
      ? listDashboardSection(DB, actor, section, cursors[section])
      : Promise.resolve({ items: [], next: null } as DashboardPage)),
  );
  const bySection = Object.fromEntries(DASHBOARD_SECTIONS.map((section, index) => [section, pages[index]])) as Record<DashboardSection, DashboardPage>;
  return {
    reviews: bySection.reviews.items,
    suggestions: bySection.suggestions.items,
    photos: bySection.photos.items,
    activity: bySection.activity.items,
    next: {
      reviews: bySection.reviews.next,
      suggestions: bySection.suggestions.next,
      photos: bySection.photos.next,
      activity: bySection.activity.next,
    },
  };
}

export async function listAudit(DB: DB, cursor?: string | null) {
  const parsed = parseCursor(cursor);
  const rows = await DB.prepare(
    `SELECT a.id, a.actor_id, a.action, a.photo_id, a.occurrence_id, a.correction_id,
            a.before_json, a.after_json, a.created_at, p.status AS photo_status, u.display_name AS actor_name
     FROM audit_events a
     LEFT JOIN photos p ON p.id = a.photo_id
     LEFT JOIN users u ON u.id = a.actor_id
     WHERE (? IS NULL OR a.created_at < ? OR (a.created_at = ? AND a.id < ?))
     ORDER BY a.created_at DESC, a.id DESC LIMIT ?`,
  ).bind(parsed.date, parsed.date, parsed.date, parsed.id, AUDIT_PAGE + 1).all<{ id: number; created_at: string }>();
  return pageOf(rows.results ?? [], AUDIT_PAGE, row => row.created_at);
}

export async function pendingReviewCount(DB: DB, actor: Actor) {
  const row = isAdminRole(actor.role)
    ? await DB.prepare("SELECT COUNT(*) AS n FROM corrections WHERE status = 'pending'").first<{ n: number }>()
    : await DB.prepare(
      `SELECT COUNT(*) AS n FROM corrections c JOIN photos p ON p.id = c.photo_id
       WHERE c.status = 'pending' AND p.contributor_id = ?`,
    ).bind(actor.id).first<{ n: number }>();
  return row?.n ?? 0;
}

export { bumpPhotoUpdatedAt, staleClosePending };
