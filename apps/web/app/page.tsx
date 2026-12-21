import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { toWallTile } from "@/app/api/wall/route";
import {
  findGlyphStatsByLabels,
  getWallTotals,
  listWallPage,
  type WallSort,
} from "@/lib/db";
import { localeHref, parseLocale, t } from "@/lib/i18n";
import { localizedCanonical, seoAlternates } from "@/lib/seo";
import CharacterWall from "./character-wall";
import HomeSearch from "./home-search";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; sort?: string; after?: string }>;
}): Promise<Metadata> {
  const sp = await searchParams;
  const locale = parseLocale((await headers()).get("x-typescene-lang"));
  const noindex = Boolean(sp.q?.trim() || sp.after?.trim() || sp.sort === "recent");
  const title = t(locale, "home.title");
  const description = t(locale, "home.description");
  const url = localizedCanonical("/", locale);
  return {
    title,
    description,
    alternates: seoAlternates("/", locale),
    robots: noindex ? { index: false, follow: true } : undefined,
    openGraph: { title, description, url },
  };
}

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; sort?: string; after?: string }>;
}) {
  const sp = await searchParams;
  const locale = parseLocale((await headers()).get("x-typescene-lang"));
  const query = sp.q?.trim() ?? "";
  const sort: WallSort = sp.sort === "recent" ? "recent" : "popular";
  const after = sp.after?.trim() || null;
  const href = (path: string) => localeHref(path, locale);

  const queryChars = [...new Set(Array.from(query).filter((c) => !/\s/.test(c)))].slice(0, 20);
  const matchedGlyphs = queryChars.length > 0 ? await findGlyphStatsByLabels(queryChars) : [];

  const showingSearch = queryChars.length > 0 && matchedGlyphs.length > 0;
  const wallPage = showingSearch
    ? { items: matchedGlyphs, nextCursor: null }
    : await listWallPage({ sort, cursor: after, limit: 60 });

  const totals = showingSearch
    ? {
        glyphCount: matchedGlyphs.length,
        specimenCount: matchedGlyphs.reduce((sum, g) => sum + g.specimen_count, 0),
      }
    : await getWallTotals();

  const tiles = wallPage.items.map((g) => {
    const tile = toWallTile(g);
    return { ...tile, href: href(tile.href) };
  });

  return (
    <main className="home-gallery">
      <h1 className="sr-only">{t(locale, "home.heading")}</h1>

      <HomeSearch query={query} locale={locale} />

      {query && matchedGlyphs.length === 0 && (
        <p className="empty">
          {t(locale, "home.emptySearch", { query })}
          <Link href={href("/")} prefetch={false}>{t(locale, "home.clearSearch")}</Link>
          {locale === "zh-Hant" ? "。" : "."}
        </p>
      )}

      {tiles.length === 0 ? (
        <p className="empty">{t(locale, "home.empty")}</p>
      ) : (
        <>
          <div className="filter-summary">
            <span>{t(locale, "home.counts", { glyphs: totals.glyphCount, specimens: totals.specimenCount })}</span>
            {showingSearch ? (
              <div className="filter-links">
                <Link href={href("/")} prefetch={false}>{t(locale, "home.clearSearch")}</Link>
              </div>
            ) : (
              <nav className="sort-toggle" aria-label={t(locale, "home.sortLabel")}>
                <Link href={href("/")} prefetch={false} aria-current={sort === "popular" ? "page" : undefined}>
                  {t(locale, "home.popular")}
                </Link>
                <Link href={href("/?sort=recent")} prefetch={false} aria-current={sort === "recent" ? "page" : undefined}>
                  {t(locale, "home.recent")}
                </Link>
              </nav>
            )}
          </div>
          {!showingSearch && (
            <nav className="browse-by" aria-label={t(locale, "home.browseBy")}>
              <span>{t(locale, "home.browseBy")}</span>
              <Link href={href("/fonts")} prefetch={false}>{t(locale, "home.fonts")}</Link>
              <Link href={href("/cities")} prefetch={false}>{t(locale, "home.cities")}</Link>
              <Link href={href("/categories")} prefetch={false}>{t(locale, "home.categories")}</Link>
              <Link href={href("/calligraphers")} prefetch={false}>{t(locale, "home.calligraphers")}</Link>
              <Link href={href("/contributors")} prefetch={false}>{t(locale, "home.contributors")}</Link>
            </nav>
          )}
          <CharacterWall
            tiles={tiles}
            initialCursor={wallPage.nextCursor}
            sort={sort}
            canLoadMore={!showingSearch}
            locale={locale}
          />
        </>
      )}
    </main>
  );
}
