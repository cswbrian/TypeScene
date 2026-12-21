import type { Metadata } from "next";
import { headers } from "next/headers";
import Breadcrumbs from "@/app/breadcrumbs";
import IndexCard from "@/app/index-card";
import { listContributorStats, listPreviews } from "@/lib/db";
import { localeHref, parseLocale, t } from "@/lib/i18n";
import { seoAlternates } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const locale = parseLocale((await headers()).get("x-typescene-lang"));
  return {
    title: t(locale, "contributors.title"),
    description: t(locale, "contributors.description"),
    alternates: seoAlternates("/contributors", locale),
  };
}

export default async function ContributorsIndexPage() {
  const locale = parseLocale((await headers()).get("x-typescene-lang"));
  const href = (path: string) => localeHref(path, locale);
  const contributors = await listContributorStats();
  const previews = await listPreviews("contributor", contributors.map((c) => c.id), 3);
  return (
    <main className="browse-page">
      <header className="browse-header">
        <Breadcrumbs label={t(locale, "nav.breadcrumb")} items={[{ label: t(locale, "nav.gallery"), href: href("/") }]} />
        <h1>{t(locale, "contributors.heading")}</h1>
        <p className="meta">{t(locale, "contributors.count", { count: contributors.length })}</p>
      </header>
      {contributors.length === 0 ? (
        <p className="empty">{t(locale, "contributors.empty")}</p>
      ) : (
        <ul className="browse-index-list">
          {contributors.map((c) => (
            <IndexCard
              key={c.id}
              href={href(`/contributors/${encodeURIComponent(c.handle)}`)}
              title={c.display_name}
              meta={t(locale, "browse.photoCount", { count: c.photo_count })}
              previews={previews.get(c.id)}
            />
          ))}
        </ul>
      )}
    </main>
  );
}
