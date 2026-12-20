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
};

export default function AdminView({ locale }: { locale: Locale }) {
  const [ready, setReady] = useState(false);
  const [forbidden, setForbidden] = useState(false);
  const [events, setEvents] = useState<EventRow[]>([]);

  useEffect(() => {
    fetchClientUser().then(async (user) => {
      if (!user || (user.role !== "admin" && user.role !== "founder")) {
        setForbidden(true);
        setReady(true);
        return;
      }
      const response = await fetch("/api/admin/audit");
      if (!response.ok) setForbidden(true);
      else setEvents(((await response.json()) as { events: EventRow[] }).events);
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
        <ul className="me-list">
          {events.map(item => (
            <li key={item.id}>
              {item.actor_name || "—"}
              {" · "}{auditLabel(locale, item.action)}
              {" · "}
              {item.photo_id && item.photo_status === "published"
                ? <a href={localeHref(`/photos/${item.photo_id}`, locale)}>{item.photo_id}</a>
                : <span>{item.photo_id} · {t(locale, "me.removed")}</span>}
              {" · "}{item.created_at}
            </li>
          ))}
        </ul>
      ) : <p className="meta">{t(locale, "me.empty")}</p>}
    </main>
  );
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
