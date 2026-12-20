import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { listCategoryStats } from "@/lib/db";
import { localeHref, localizedName, parseLocale, t } from "@/lib/i18n";
import { seoAlternates } from "@/lib/seo";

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
  const contextCats = categories.filter((c) => c.group_kind !== "craft");
  const craftCats = categories.filter((c) => c.group_kind === "craft");

  return (
    <main className="browse-page">
      <header className="browse-header">
        <Link className="back" href={href("/")} prefetch={false}>{t(locale, "browse.backGallery")}</Link>
        <h1>{t(locale, "categories.heading")}</h1>
        <p className="meta">{t(locale, "categories.count", { count: categories.length })}</p>
      </header>

      <h2 className="browse-section-title">{t(locale, "categories.context")}</h2>
      <ul className="browse-index-list">
        {contextCats.map((c) => (
          <li key={c.id}>
            <Link href={href(`/categories/${encodeURIComponent(c.slug)}`)} prefetch={false}>
              <span>{localizedName(c, locale)}</span>
              <span className="meta">{t(locale, "browse.photoCount", { count: c.photo_count })}</span>
            </Link>
          </li>
        ))}
      </ul>

      {craftCats.length > 0 && (
        <>
          <h2 className="browse-section-title">{t(locale, "categories.craft")}</h2>
          <ul className="browse-index-list">
            {craftCats.map((c) => (
              <li key={c.id}>
                <Link href={href(`/categories/${encodeURIComponent(c.slug)}`)} prefetch={false}>
                  <span>{localizedName(c, locale)}</span>
                  <span className="meta">{t(locale, "browse.photoCount", { count: c.photo_count })}</span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  );
}
