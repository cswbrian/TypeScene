import type { Metadata } from "next";
import { headers } from "next/headers";
import IndexCard from "@/app/index-card";
import { listCategoryStats, listPreviews } from "@/lib/db";
import { localeHref, localizedName, parseLocale, t } from "@/lib/i18n";
import { seoAlternates } from "@/lib/seo";
import Breadcrumbs from "@/app/breadcrumbs";

export async function generateMetadata(): Promise<Metadata> {
  const locale = parseLocale((await headers()).get("x-typescene-lang"));
  return {
    title: t(locale, "categories.title"),
    description: t(locale, "categories.description"),
    alternates: seoAlternates("/categories", locale),
  };
}

export default async function CategoriesIndexPage() {
  const locale = parseLocale((await headers()).get("x-typescene-lang"));
  const href = (path: string) => localeHref(path, locale);
  const categories = await listCategoryStats();
  const previews = await listPreviews("category", categories.map((c) => c.id), 3);
  const contextCats = categories.filter((c) => c.group_kind !== "craft");
  const craftCats = categories.filter((c) => c.group_kind === "craft");

  return (
    <main className="browse-page">
      <header className="browse-header">
        <Breadcrumbs label={t(locale, "nav.breadcrumb")} items={[{ label: t(locale, "nav.gallery"), href: href("/") }]} />
        <h1>{t(locale, "categories.heading")}</h1>
        <p className="meta">{t(locale, "categories.count", { count: categories.length })}</p>
      </header>

      <h2 className="browse-section-title">{t(locale, "categories.context")}</h2>
      <ul className="browse-index-list">
        {contextCats.map((c) => (
          <IndexCard
            key={c.id}
            href={href(`/categories/${encodeURIComponent(c.slug)}`)}
            title={localizedName(c, locale)}
            meta={t(locale, "browse.photoCount", { count: c.photo_count })}
            previews={previews.get(c.id)}
          />
        ))}
      </ul>

      {craftCats.length > 0 && (
        <>
          <h2 className="browse-section-title">{t(locale, "categories.craft")}</h2>
          <ul className="browse-index-list">
            {craftCats.map((c) => (
              <IndexCard
                key={c.id}
                href={href(`/categories/${encodeURIComponent(c.slug)}`)}
                title={localizedName(c, locale)}
                meta={t(locale, "browse.photoCount", { count: c.photo_count })}
                previews={previews.get(c.id)}
              />
            ))}
          </ul>
        </>
      )}
    </main>
  );
}
