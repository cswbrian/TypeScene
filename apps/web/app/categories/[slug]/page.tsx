import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import PhotoGrid from "@/app/photo-grid";
import { getCategoryStatBySlug, listPhotosByFilter } from "@/lib/db";
import { localeHref, localizedName, pageTitle, parseLocale, t } from "@/lib/i18n";
import { localizedCanonical, seoAlternates } from "@/lib/seo";
import Breadcrumbs from "@/app/breadcrumbs";

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ after?: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const decoded = decodeURIComponent(slug);
  const [stat, sp] = await Promise.all([getCategoryStatBySlug(decoded), searchParams]);
  if (!stat) return {};
  const locale = parseLocale((await headers()).get("x-typescene-lang"));
  const name = localizedName(stat, locale);
  const title = pageTitle(name, locale);
  const description = t(locale, "categories.detailDescription", { name, count: stat.photo_count });
  return {
    title,
    description,
    alternates: seoAlternates(`/categories/${encodeURIComponent(decoded)}`, locale),
    robots: sp.after ? { index: false, follow: true } : undefined,
    openGraph: { title, description, url: localizedCanonical(`/categories/${encodeURIComponent(decoded)}`, locale) },
  };
}

export default async function CategoryDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ after?: string }>;
}) {
  const { slug } = await params;
  const decoded = decodeURIComponent(slug);
  const stat = await getCategoryStatBySlug(decoded);
  if (!stat) notFound();

  const sp = await searchParams;
  const locale = parseLocale((await headers()).get("x-typescene-lang"));
  const href = (path: string) => localeHref(path, locale);
  const name = localizedName(stat, locale);
  const page = await listPhotosByFilter({ categoryId: stat.id }, { cursor: sp.after ?? null, limit: 36 });

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: pageTitle(name, locale),
    url: localizedCanonical(`/categories/${encodeURIComponent(decoded)}`, locale),
  };

  return (
    <main className="browse-page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <header className="browse-header">
        <Breadcrumbs label={t(locale, "nav.breadcrumb")} items={[{ label: t(locale, "nav.gallery"), href: href("/") }, { label: t(locale, "categories.heading"), href: href("/categories") }]} />
        <h1>{name}</h1>
        <p className="meta">{t(locale, "browse.photoCount", { count: stat.photo_count })}</p>
      </header>
      <PhotoGrid
        photos={page.items}
        locale={locale}
        nextHref={page.nextCursor ? `/categories/${encodeURIComponent(decoded)}?after=${encodeURIComponent(page.nextCursor)}` : null}
      />
    </main>
  );
}
