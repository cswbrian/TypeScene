"use client";

import { useEffect, useState } from "react";
import { fetchClientUser } from "@/lib/client-auth";
import { localeHref, t, type Locale } from "@/lib/i18n";

type EventRow = {
  id: number;
  action: string;
  photo_id: string | null;
  photo_status: string | null;
  created_at: string;
  actor_name: string | null;
  before_json: string | null;
  after_json: string | null;
};

export default function AdminView({ locale }: { locale: Locale }) {
  const [ready, setReady] = useState(false);
  const [forbidden, setForbidden] = useState(false);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [next, setNext] = useState<string | null>(null);

  useEffect(() => {
    fetchClientUser().then(async (user) => {
      if (!user || (user.role !== "admin" && user.role !== "founder")) {
        setForbidden(true);
        setReady(true);
        return;
      }
      const after = new URLSearchParams(window.location.search).get("after");
      const response = await fetch(after ? `/api/admin/audit?after=${encodeURIComponent(after)}` : "/api/admin/audit");
      if (!response.ok) setForbidden(true);
      else {
        const body = await response.json() as { events: EventRow[]; next: string | null };
        setEvents(body.events);
        setNext(body.next);
      }
      setReady(true);
    });
  }, []);

  if (!ready) return <main className="browse-page"><p>{t(locale, "collect.loading")}</p></main>;
  if (forbidden) {
    return (
      <main className="browse-page">
        <h1>{t(locale, "admin.heading")}</h1>
        <p>{t(locale, "admin.forbidden")}</p>
      </main>
    );
  }

  return (
    <main className="browse-page me-page">
      <header className="browse-header"><h1>{t(locale, "admin.heading")}</h1></header>
      {events.length ? (
        <div className="me-table-wrap">
          <table className="me-table">
            <thead>
              <tr>
                <th scope="col">{t(locale, "me.actor")}</th>
                <th scope="col">{t(locale, "me.action")}</th>
                <th scope="col">{t(locale, "me.chars")}</th>
                <th scope="col">{t(locale, "me.when")}</th>
              </tr>
            </thead>
            <tbody>
              {events.map(item => {
                const labels = snapshotLabels(item.before_json) || snapshotLabels(item.after_json);
                return (
                  <tr key={item.id}>
                    <td>{item.actor_name || "—"}</td>
                    <td>{auditLabel(locale, item.action)}</td>
                    <td>
                      {item.photo_id && item.photo_status === "published"
                        ? <a href={localeHref(`/photos/${item.photo_id}`, locale)}>{labels || item.photo_id}</a>
                        : <>{labels || item.photo_id || "—"} · {t(locale, "me.removed")}</>}
                    </td>
                    <td>{item.created_at}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : <p className="meta">{t(locale, "me.empty")}</p>}
      {next && (
        <div className="wall-pagination">
          <a href={localeHref(`/admin?after=${encodeURIComponent(next)}`, locale)} className="wall-more">{t(locale, "browse.nextPage")}</a>
        </div>
      )}
    </main>
  );
}

function snapshotLabels(raw: string | null) {
  if (!raw) return "";
  try {
    const parsed = JSON.parse(raw) as { labels?: string[] };
    return parsed.labels?.join("") ?? "";
  } catch {
    return "";
  }
}

function auditLabel(locale: Locale, action: string) {
  if (action === "photo_publish") return t(locale, "audit.photo_publish");
  if (action === "photo_edit") return t(locale, "audit.photo_edit");
  if (action === "photo_delete") return t(locale, "audit.photo_delete");
  if (action === "glyph_delete") return t(locale, "audit.glyph_delete");
  if (action === "correction_approve") return t(locale, "audit.correction_approve");
  if (action === "correction_reject") return t(locale, "audit.correction_reject");
  return action;
}
