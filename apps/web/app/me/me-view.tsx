"use client";

import { useEffect, useState } from "react";
import { fetchClientUser } from "@/lib/client-auth";
import { localeHref, t, type Locale } from "@/lib/i18n";

type Dash = {
  reviews: { id: number; photo_id: string; proposer_name: string; note: string | null; created_at: string }[];
  suggestions: { id: number; photo_id: string; status: string; review_note: string | null; photo_status: string }[];
  photos: { id: string; city: string | null; published_at: string | null }[];
  activity: { id: number; action: string; photo_id: string | null; photo_status: string | null; created_at: string; actor_name: string | null; before_json: string | null }[];
};

export default function MeView({ locale }: { locale: Locale }) {
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [dash, setDash] = useState<Dash | null>(null);

  useEffect(() => {
    fetchClientUser().then(async (user) => {
      setSignedIn(Boolean(user));
      if (!user) {
        setReady(true);
        return;
      }
      const response = await fetch("/api/me");
      setDash(response.ok ? await response.json() as Dash : null);
      setReady(true);
    });
  }, []);

  if (!ready) return <main className="browse-page"><p>{t(locale, "collect.loading")}</p></main>;
  if (!signedIn) {
    return (
      <main className="browse-page">
        <h1>{t(locale, "me.heading")}</h1>
        <p>{t(locale, "me.signIn")}</p>
        <a href="/api/auth/google">{t(locale, "nav.signIn")}</a>
      </main>
    );
  }

  const empty = <p className="meta">{t(locale, "me.empty")}</p>;
  return (
    <main className="browse-page me-page">
      <header className="browse-header"><h1>{t(locale, "me.heading")}</h1></header>

      <section>
        <h2>{t(locale, "me.reviews")}</h2>
        {dash?.reviews.length ? (
          <ul className="me-list">
            {dash.reviews.map(item => (
              <li key={item.id}>
                <a href={localeHref(`/collect?review=${item.id}`, locale)}>{t(locale, "me.review")}</a>
                {" · "}
                <a href={localeHref(`/photos/${item.photo_id}`, locale)}>{item.photo_id}</a>
                {" · "}{item.proposer_name}
                {item.note ? ` · ${item.note}` : ""}
              </li>
            ))}
          </ul>
        ) : empty}
      </section>

      <section>
        <h2>{t(locale, "me.suggestions")}</h2>
        {dash?.suggestions.length ? (
          <ul className="me-list">
            {dash.suggestions.map(item => (
              <li key={item.id}>
                {item.photo_status === "published"
                  ? <a href={localeHref(`/photos/${item.photo_id}`, locale)}>{item.photo_id}</a>
                  : <span>{item.photo_id} · {t(locale, "me.removed")}</span>}
                {" · "}{statusLabel(locale, item.status, item.review_note)}
              </li>
            ))}
          </ul>
        ) : empty}
      </section>

      <section>
        <h2>{t(locale, "me.photos")}</h2>
        {dash?.photos.length ? (
          <ul className="me-list">
            {dash.photos.map(item => (
              <li key={item.id}>
                <a href={localeHref(`/photos/${item.id}`, locale)}>{item.city || item.id}</a>
              </li>
            ))}
          </ul>
        ) : empty}
      </section>

      <section>
        <h2>{t(locale, "me.activity")}</h2>
        {dash?.activity.length ? (
          <ul className="me-list">
            {dash.activity.map(item => {
              const labels = snapshotLabels(item.before_json);
              return (
                <li key={item.id}>
                  {actionLabel(locale, item.action)}
                  {" · "}
                  {item.photo_id && item.photo_status === "published"
                    ? <a href={localeHref(`/photos/${item.photo_id}`, locale)}>{labels || item.photo_id}</a>
                    : <span>{labels || item.photo_id} · {t(locale, "me.removed")}</span>}
                  {" · "}{item.created_at}
                </li>
              );
            })}
          </ul>
        ) : empty}
      </section>
    </main>
  );
}

function statusLabel(locale: Locale, status: string, reviewNote: string | null) {
  if (reviewNote === "stale") return t(locale, "me.stale");
  if (status === "approved") return t(locale, "me.status.approved");
  if (status === "rejected") return t(locale, "me.status.rejected");
  return t(locale, "me.status.pending");
}

function actionLabel(locale: Locale, action: string) {
  if (action === "photo_publish") return t(locale, "audit.photo_publish");
  if (action === "photo_edit") return t(locale, "audit.photo_edit");
  if (action === "photo_delete") return t(locale, "audit.photo_delete");
  if (action === "glyph_delete") return t(locale, "audit.glyph_delete");
  if (action === "correction_approve") return t(locale, "audit.correction_approve");
  if (action === "correction_reject") return t(locale, "audit.correction_reject");
  return action;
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
