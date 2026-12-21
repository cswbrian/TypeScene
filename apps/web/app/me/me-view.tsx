"use client";

import { useEffect, useState } from "react";
import { fetchClientUser } from "@/lib/client-auth";
import { localeHref, t, type Locale } from "@/lib/i18n";

type Dash = {
  reviews: { id: number; photo_id: string; proposer_name: string; note: string | null; created_at: string; labels: string | null }[];
  suggestions: { id: number; photo_id: string; status: string; review_note: string | null; photo_status: string; created_at: string; labels: string | null }[];
  photos: {
    id: string;
    city: string | null;
    published_at: string | null;
    created_at: string | null;
    calligrapher: string | null;
    glyph_count: number;
    labels: string | null;
    font_types_zh: string | null;
    font_types_en: string | null;
  }[];
  activity: { id: number; action: string; photo_id: string | null; photo_status: string | null; created_at: string; actor_name: string | null; before_json: string | null; after_json: string | null }[];
  next: { reviews: string | null; suggestions: string | null; photos: string | null; activity: string | null };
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
      const sections = ["reviews", "suggestions", "photos", "activity"] as const;
      const search = new URLSearchParams(window.location.search);
      const responses = await Promise.all(sections.map(async section => {
        const cursor = search.get(section);
        const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
        const response = await fetch(`/api/me/${section}${query}`);
        return response.ok ? await response.json() as Partial<Dash> : null;
      }));
      if (responses.every(Boolean)) {
        setDash({
          reviews: responses[0]?.reviews ?? [],
          suggestions: responses[1]?.suggestions ?? [],
          photos: responses[2]?.photos ?? [],
          activity: responses[3]?.activity ?? [],
          next: {
            reviews: responses[0]?.next?.reviews ?? null,
            suggestions: responses[1]?.next?.suggestions ?? null,
            photos: responses[2]?.next?.photos ?? null,
            activity: responses[3]?.next?.activity ?? null,
          },
        });
      } else {
        setDash(null);
      }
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
        <h2 id="me-reviews">{t(locale, "me.reviews")}</h2>
        {dash?.reviews.length ? (
          <div className="me-table-wrap">
            <table className="me-table" aria-labelledby="me-reviews">
              <thead>
                <tr>
                  <th scope="col">{t(locale, "me.review")}</th>
                  <th scope="col">{t(locale, "me.chars")}</th>
                  <th scope="col">{t(locale, "me.proposer")}</th>
                  <th scope="col">{t(locale, "me.note")}</th>
                  <th scope="col">{t(locale, "me.when")}</th>
                </tr>
              </thead>
              <tbody>
                {dash.reviews.map(item => (
                  <tr key={item.id}>
                    <td><a href={localeHref(`/collect?review=${item.id}`, locale)}>{t(locale, "me.review")}</a></td>
                    <td><a href={localeHref(`/photos/${item.photo_id}`, locale)}>{item.labels || item.photo_id}</a></td>
                    <td>{item.proposer_name}</td>
                    <td>{item.note || "—"}</td>
                    <td>{item.created_at}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : empty}
        <NextPage locale={locale} section="reviews" cursor={dash?.next.reviews ?? null} />
      </section>

      <section>
        <h2 id="me-suggestions">{t(locale, "me.suggestions")}</h2>
        {dash?.suggestions.length ? (
          <div className="me-table-wrap">
            <table className="me-table" aria-labelledby="me-suggestions">
              <thead>
                <tr>
                  <th scope="col">{t(locale, "me.chars")}</th>
                  <th scope="col">{t(locale, "me.status")}</th>
                  <th scope="col">{t(locale, "me.note")}</th>
                  <th scope="col">{t(locale, "me.when")}</th>
                </tr>
              </thead>
              <tbody>
                {dash.suggestions.map(item => (
                  <tr key={item.id}>
                    <td>
                      {item.photo_status === "published"
                        ? <a href={localeHref(`/photos/${item.photo_id}`, locale)}>{item.labels || item.photo_id}</a>
                        : <>{item.labels || item.photo_id} · {t(locale, "me.removed")}</>}
                    </td>
                    <td>{statusLabel(locale, item.status, item.review_note)}</td>
                    <td>{item.review_note && item.review_note !== "stale" ? item.review_note : "—"}</td>
                    <td>{item.created_at}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : empty}
        <NextPage locale={locale} section="suggestions" cursor={dash?.next.suggestions ?? null} />
      </section>

      <section>
        <h2 id="me-photos">{t(locale, "me.photos")}</h2>
        {dash?.photos.length ? (
          <div className="me-table-wrap">
            <table className="me-table" aria-labelledby="me-photos">
              <thead>
                <tr>
                  <th scope="col">{t(locale, "me.chars")}</th>
                  <th scope="col">{t(locale, "photo.place")}</th>
                  <th scope="col">{t(locale, "me.count")}</th>
                  <th scope="col">{t(locale, "me.created")}</th>
                  <th scope="col">{t(locale, "collect.font")}</th>
                  <th scope="col">{t(locale, "photo.calligrapher")}</th>
                </tr>
              </thead>
              <tbody>
                {dash.photos.map(item => (
                  <tr key={item.id}>
                    <td>
                      <a href={localeHref(`/photos/${item.id}`, locale)}>{item.labels || item.id}</a>
                    </td>
                    <td>{item.city || "—"}</td>
                    <td>{item.glyph_count}</td>
                    <td>{item.created_at || "—"}</td>
                    <td>{(locale === "en" ? item.font_types_en : item.font_types_zh) || "—"}</td>
                    <td>{item.calligrapher || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : empty}
        <NextPage locale={locale} section="photos" cursor={dash?.next.photos ?? null} />
      </section>

      <section>
        <h2 id="me-activity">{t(locale, "me.activity")}</h2>
        {dash?.activity.length ? (
          <div className="me-table-wrap">
            <table className="me-table" aria-labelledby="me-activity">
              <thead>
                <tr>
                  <th scope="col">{t(locale, "me.action")}</th>
                  <th scope="col">{t(locale, "me.chars")}</th>
                  <th scope="col">{t(locale, "me.when")}</th>
                </tr>
              </thead>
              <tbody>
                {dash.activity.map(item => {
                  const labels = snapshotLabels(item.before_json) || snapshotLabels(item.after_json);
                  return (
                    <tr key={item.id}>
                      <td>{actionLabel(locale, item.action)}</td>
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
        ) : empty}
        <NextPage locale={locale} section="activity" cursor={dash?.next.activity ?? null} />
      </section>
    </main>
  );
}

function NextPage({ locale, section, cursor }: { locale: Locale; section: string; cursor: string | null }) {
  if (!cursor) return null;
  const params = new URLSearchParams(window.location.search);
  params.set(section, cursor);
  return (
    <div className="wall-pagination">
      <a href={localeHref(`/me?${params}`, locale)} className="wall-more">{t(locale, "browse.nextPage")}</a>
    </div>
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
