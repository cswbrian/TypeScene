import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { toWallTile } from "@/app/api/wall/route";
import {
  findGlyphStatsByLabels,
  getWallTotals,
  listWallPage,
  type WallSort,
} from "@/lib/db";
import { canonicalUrl } from "@/lib/seo";
import CharacterWall from "./character-wall";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; sort?: string; after?: string }>;
}): Promise<Metadata> {
  const sp = await searchParams;
  const noindex = Boolean(sp.q?.trim() || sp.after?.trim() || sp.sort);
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
  const sort: WallSort = sp.sort === "popular" ? "popular" : "recent";
  const after = sp.after?.trim() || null;

  const queryChars = [...new Set(Array.from(query).filter((c) => !/\s/.test(c)))].slice(0, 20);
  const matchedGlyphs = queryChars.length > 0 ? await findGlyphStatsByLabels(queryChars) : [];

  // Single-character search with a match jumps straight to its glyph page.
  if (queryChars.length === 1 && matchedGlyphs.length === 1) {
    redirect(`/glyphs/${encodeURIComponent(matchedGlyphs[0].label)}`);
  }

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

      <form key={query} className="filters" method="get" action="/" role="search">
        <input
          type="search"
          name="q"
          aria-label="搜尋文字"
          placeholder="搜尋文字，如：龍、龍城"
          defaultValue={query}
          autoComplete="off"
        />
        <button type="submit">搜尋</button>
      </form>

      {query && matchedGlyphs.length === 0 && (
        <p className="empty">
          圖庫中暫時沒有「{query}」。以下是已收錄的字，或<Link href="/">清除搜尋</Link>。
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
                <Link href="/">清除搜尋</Link>
              ) : (
                <>
                  <Link href="/?sort=recent" aria-current={sort === "recent" ? "page" : undefined}>
                    最新
                  </Link>
                  <Link href="/?sort=popular" aria-current={sort === "popular" ? "page" : undefined}>
                    最多字例
                  </Link>
                  <Link href="/fonts">字體</Link>
                  <Link href="/cities">城市</Link>
                  <Link href="/categories">類別</Link>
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
