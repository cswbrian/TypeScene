import type { Metadata } from "next";
import Link from "next/link";
import { toWallTile } from "@/app/api/wall/route";
import {
  findGlyphStatsByLabels,
  getWallTotals,
  listWallPage,
  type WallSort,
} from "@/lib/db";
import { canonicalUrl } from "@/lib/seo";
import CharacterWall from "./character-wall";
import HomeSearch from "./home-search";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; sort?: string; after?: string }>;
}): Promise<Metadata> {
  const sp = await searchParams;
  const noindex = Boolean(sp.q?.trim() || sp.after?.trim() || sp.sort === "recent");
  return {
    title: "字景 / TypeScene — 中文字體圖庫",
    description: "中文字體的社區檔案——收集街頭招牌、店面與日常中文字景。",
    alternates: { canonical: canonicalUrl("/") },
    robots: noindex ? { index: false, follow: true } : undefined,
    openGraph: {
      title: "字景 / TypeScene — 中文字體圖庫",
      description: "中文字體的社區檔案——收集街頭招牌、店面與日常中文字景。",
      url: canonicalUrl("/"),
    },
  };
}

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; sort?: string; after?: string }>;
}) {
  const sp = await searchParams;
  const query = sp.q?.trim() ?? "";
  const sort: WallSort = sp.sort === "recent" ? "recent" : "popular";
  const after = sp.after?.trim() || null;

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

  const tiles = wallPage.items.map(toWallTile);

  return (
    <main className="home-gallery">
      <h1 className="sr-only">字景——中文字體圖庫</h1>

      <HomeSearch query={query} />

      {query && matchedGlyphs.length === 0 && (
        <p className="empty">
          圖庫中暫時沒有「{query}」。以下是已收錄的字，或<Link href="/" prefetch={false}>清除搜尋</Link>。
        </p>
      )}

      {tiles.length === 0 ? (
        <p className="empty">尚未發佈任何字。</p>
      ) : (
        <>
          <div className="filter-summary">
            <span>{`${totals.glyphCount} 隻字，${totals.specimenCount} 款字例`}</span>
            <div className="filter-links">
              {showingSearch ? (
                <Link href="/" prefetch={false}>清除搜尋</Link>
              ) : (
                <>
                  <Link href="/?sort=recent" prefetch={false} aria-current={sort === "recent" ? "page" : undefined}>
                    最新
                  </Link>
                  <Link href="/" prefetch={false} aria-current={sort === "popular" ? "page" : undefined}>
                    最多字例
                  </Link>
                  <Link href="/fonts" prefetch={false}>字體</Link>
                  <Link href="/cities" prefetch={false}>城市</Link>
                  <Link href="/map" prefetch={false}>地圖</Link>
                  <Link href="/categories" prefetch={false}>類別</Link>
                </>
              )}
            </div>
          </div>
          <CharacterWall
            tiles={tiles}
            initialCursor={wallPage.nextCursor}
            sort={sort}
            canLoadMore={!showingSearch}
          />
        </>
      )}
    </main>
  );
}
