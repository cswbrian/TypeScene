"use client";

import { useEffect, useState } from "react";
import { fetchClientUser } from "@/lib/client-auth";

export default function OwnerEdit({
  photoId,
  occurrenceId,
  contributorId,
}: {
  photoId: string;
  occurrenceId?: number;
  contributorId?: string | null;
}) {
  const [owned, setOwned] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const glyph = occurrenceId != null;

  useEffect(() => {
    if (!contributorId) {
      setOwned(false);
      return;
    }
    fetchClientUser().then((user) => setOwned(Boolean(user && user.id === contributorId)));
  }, [contributorId]);

  async function remove() {
    setError("");
    const response = await fetch(glyph ? `/api/glyphs/${occurrenceId}` : `/api/photos/${photoId}`, { method: "DELETE" });
    if (response.ok) {
      if (glyph) window.location.reload();
      else window.location.assign("/");
      return;
    }
    setConfirming(false);
    setError(response.status === 403
      ? `你沒有權限刪除${glyph ? "這個字例" : "這張相片"}。`
      : "無法刪除。請再試一次。");
  }

  if (!owned) return null;
  const editLabel = glyph ? "編輯字例" : "編輯相片";
  const deleteLabel = glyph ? "刪除字例" : "刪除相片";

  return (
    <span className={glyph ? "owner-actions is-compact" : "owner-actions"}>
      {confirming ? (
        <span className="owner-confirm">
          <span role="alert">
            {glyph ? "刪除此字？" : "確定刪除相片？"}
          </span>
          <button type="button" className="owner-text-btn" onClick={() => setConfirming(false)}>取消</button>
          <button type="button" className="owner-text-btn is-danger" onClick={remove}>刪除</button>
        </span>
      ) : (
        <>
          <a
            className="owner-icon-btn edit-photo"
            href={`/collect?edit=${photoId}`}
            aria-label={editLabel}
            title="編輯"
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
            title="刪除"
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
