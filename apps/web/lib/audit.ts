import type { env } from "cloudflare:workers";
import { isAdminRole } from "./auth-core.ts";

type DB = typeof env.DB;

export type AuditAction =
  | "photo_publish"
  | "photo_edit"
  | "photo_delete"
  | "glyph_delete"
  | "correction_approve"
  | "correction_reject";

export type Actor = { id: string; role: string };

export function canEditPhoto(userId: string, role: string, contributorId: string | null | undefined): boolean {
  return Boolean(contributorId && (userId === contributorId || isAdminRole(role)));
}

export function canSuggestPhoto(userId: string, contributorId: string | null | undefined): boolean {
  return Boolean(contributorId && userId !== contributorId);
}

export function canReviewCorrection(userId: string, role: string, contributorId: string | null | undefined): boolean {
  return canEditPhoto(userId, role, contributorId);
}

export async function photoSnapshot(DB: DB, photoId: string) {
  const photo = await DB.prepare(
    `SELECT city, city_key, country, date_photographed, calligrapher, lat, lng, status, updated_at, contributor_id
     FROM photos WHERE id = ?`,
  ).bind(photoId).first<{
    city: string | null;
    city_key: string | null;
    country: string | null;
    date_photographed: string | null;
    calligrapher: string | null;
    lat: number | null;
    lng: number | null;
    status: string;
    updated_at: string | null;
    contributor_id: string | null;
  }>();
  if (!photo) return null;
  const [occurrences, categories] = await Promise.all([
    DB.prepare(
      "SELECT label, bbox_x, bbox_y, bbox_w, bbox_h, font_type_slug FROM glyph_occurrences WHERE photo_id = ? ORDER BY id",
    ).bind(photoId).all<{ label: string; bbox_x: number; bbox_y: number; bbox_w: number; bbox_h: number; font_type_slug: string | null }>(),
    DB.prepare(
      `SELECT c.slug FROM photo_categories pc JOIN categories c ON c.id = pc.category_id WHERE pc.photo_id = ? ORDER BY c.sort_order`,
    ).bind(photoId).all<{ slug: string }>(),
  ]);
  return {
    ...photo,
    category_slugs: (categories.results ?? []).map(row => row.slug),
    labels: (occurrences.results ?? []).map(row => row.label),
    occurrences: (occurrences.results ?? []).map(row => ({
      label: row.label,
      bbox: [row.bbox_x, row.bbox_y, row.bbox_w, row.bbox_h],
      font_type: row.font_type_slug,
    })),
  };
}

export async function writeAudit(
  DB: DB,
  event: {
    actorId: string;
    action: AuditAction;
    photoId?: string | null;
    occurrenceId?: number | null;
    correctionId?: number | null;
    before?: unknown;
    after?: unknown;
  },
) {
  await DB.prepare(
    `INSERT INTO audit_events (actor_id, action, photo_id, occurrence_id, correction_id, before_json, after_json)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).bind(
    event.actorId,
    event.action,
    event.photoId ?? null,
    event.occurrenceId ?? null,
    event.correctionId ?? null,
    event.before == null ? null : JSON.stringify(event.before),
    event.after == null ? null : JSON.stringify(event.after),
  ).run();
}

export async function staleClosePending(DB: DB, photoId: string) {
  await DB.prepare(
    `UPDATE corrections
     SET status = 'rejected', review_note = 'stale', reviewed_at = datetime('now')
     WHERE photo_id = ? AND status = 'pending'`,
  ).bind(photoId).run();
}

export async function bumpPhotoUpdatedAt(DB: DB, photoId: string) {
  await DB.prepare("UPDATE photos SET updated_at = datetime('now') WHERE id = ?").bind(photoId).run();
}
