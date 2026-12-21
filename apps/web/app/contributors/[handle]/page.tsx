import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import PhotoGrid from "@/app/photo-grid";
import { getContributorStatByHandle, listPhotosByFilter } from "@/lib/db";
import { localeHref, parseLocale, t } from "@/lib/i18n";
import { localizedCanonical, seoAlternates } from "@/lib/seo";
import Breadcrumbs from "@/app/breadcrumbs";

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string }>;
  searchParams: Promise<{ after?: string }>;
}): Promise<Metadata> {
  const { handle } = await params;
  const decoded = decodeURIComponent(handle);
  const [stat, sp] = await Promise.all([getContributorStatByHandle(decoded), searchParams]);
  if (!stat) return {};
  const locale = parseLocale((await headers()).get("x-typescene-lang"));
  const title = t(locale, "contributor.title", { name: stat.display_name });
  const description = t(locale, "contributor.description", { name: stat.display_name, count: stat.photo_count });
  return {
    title,
    description,
    alternates: seoAlternates(`/contributors/${encodeURIComponent(decoded)}`, locale),
    robots: sp.after ? { index: false, follow: true } : undefined,
    openGraph: { title, description, url: localizedCanonical(`/contributors/${encodeURIComponent(decoded)}`, locale) },
  };
}

export default async function ContributorDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string }>;
  searchParams: Promise<{ after?: string }>;
}) {
  const { handle } = await params;
  const decoded = decodeURIComponent(handle);
  const stat = await getContributorStatByHandle(decoded);
  if (!stat) notFound();

  const sp = await searchParams;
  const locale = parseLocale((await headers()).get("x-typescene-lang"));
  const href = (path: string) => localeHref(path, locale);
  const page = await listPhotosByFilter({ contributorId: stat.id }, { cursor: sp.after ?? null, limit: 36 });

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: t(locale, "contributor.title", { name: stat.display_name }),
    url: localizedCanonical(`/contributors/${encodeURIComponent(decoded)}`, locale),
  };

  return (
    <main className="browse-page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <header className="browse-header">
        <Breadcrumbs label={t(locale, "nav.breadcrumb")} items={[{ label: t(locale, "nav.gallery"), href: href("/") }, { label: t(locale, "contributors.heading"), href: href("/contributors") }]} />
        <h1>{stat.display_name}</h1>
        <p className="meta">{`@${stat.handle} · ${t(locale, "browse.photoCount", { count: stat.photo_count })}`}</p>
      </header>
      <PhotoGrid
        photos={page.items}
        locale={locale}
        nextHref={page.nextCursor ? `/contributors/${encodeURIComponent(decoded)}?after=${encodeURIComponent(page.nextCursor)}` : null}
      />
    </main>
  );
}
