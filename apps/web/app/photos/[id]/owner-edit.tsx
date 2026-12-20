"use client";

import { useEffect, useState } from "react";
import { fetchClientUser } from "@/lib/client-auth";
import { localeHref, t, type Locale } from "@/lib/i18n";

export default function OwnerEdit({
  photoId,
  occurrenceId,
  contributorId,
  locale = "zh-Hant",
}: {
  photoId: string;
  occurrenceId?: number;
  contributorId?: string | null;
  locale?: Locale;
}) {
  const [mode, setMode] = useState<"none" | "edit" | "suggest">("none");
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const glyph = occurrenceId != null;

  useEffect(() => {
    fetchClientUser().then((user) => {
      if (!user || user.status !== "active") {
        setMode("none");
        return;
      }
      const admin = user.role === "admin" || user.role === "founder";
      if (contributorId && (user.id === contributorId || admin)) setMode("edit");
      else if (contributorId && user.id !== contributorId) setMode("suggest");
      else setMode("none");
    });
  }, [contributorId]);

  async function remove() {
    setError("");
    const response = await fetch(glyph ? `/api/glyphs/${occurrenceId}` : `/api/photos/${photoId}`, { method: "DELETE" });
    if (response.ok) {
      if (glyph) window.location.reload();
      else window.location.assign(localeHref("/", locale));
      return;
    }
    setConfirming(false);
    setError(response.status === 403
      ? t(locale, glyph ? "owner.forbiddenGlyph" : "owner.forbiddenPhoto")
      : t(locale, "owner.failed"));
  }

  if (mode === "none") return null;
  if (mode === "suggest") {
    const label = t(locale, glyph ? "owner.suggestGlyph" : "owner.suggestPhoto");
    return (
      <span className={glyph ? "owner-actions is-compact" : "owner-actions"}>
        <a
          className="owner-icon-btn"
          href={localeHref(`/collect?suggest=${photoId}`, locale)}
          aria-label={label}
          title={t(locale, "owner.suggest")}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 20h4l11-11-4-4L4 16v4Z" />
            <path d="M13 7l4 4" />
          </svg>
        </a>
      </span>
    );
  }

  const editLabel = t(locale, glyph ? "owner.editGlyph" : "owner.editPhoto");
  const deleteLabel = t(locale, glyph ? "owner.deleteGlyph" : "owner.deletePhoto");

  return (
    <span className={glyph ? "owner-actions is-compact" : "owner-actions"}>
      {confirming ? (
        <span className="owner-confirm">
          <span role="alert">
            {t(locale, glyph ? "owner.confirmGlyph" : "owner.confirmPhoto")}
          </span>
          <button type="button" className="owner-text-btn" onClick={() => setConfirming(false)}>{t(locale, "owner.cancel")}</button>
          <button type="button" className="owner-text-btn is-danger" onClick={remove}>{t(locale, "owner.delete")}</button>
        </span>
      ) : (
        <>
          <a
            className="owner-icon-btn edit-photo"
            href={localeHref(`/collect?edit=${photoId}`, locale)}
            aria-label={editLabel}
            title={t(locale, "owner.edit")}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 20h4l11-11-4-4L4 16v4Z" />
              <path d="M13 7l4 4" />
            </svg>
          </a>
          <button
            type="button"
            className="owner-icon-btn"
            aria-label={deleteLabel}
            title={t(locale, "owner.delete")}
            onClick={() => { setError(""); setConfirming(true); }}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 7h16" />
              <path d="M9 7V4h6v3" />
              <path d="M6 7l1 13h10l1-13" />
              <path d="M10 11v5M14 11v5" />
            </svg>
          </button>
        </>
      )}
      {error ? <span role="status" className="owner-error">{error}</span> : null}
    </span>
  );
}
