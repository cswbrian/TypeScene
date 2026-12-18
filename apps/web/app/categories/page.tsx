import type { Metadata } from "next";
import Link from "next/link";
import { listCategoryStats } from "@/lib/db";
import { canonicalUrl } from "@/lib/seo";

export const metadata: Metadata = {
  title: "類別｜字景 TypeScene",
  description: "依招牌店面、建築門額、霓虹燈、鑼機字等場景與工藝瀏覽中文字體相片檔案。",
  alternates: { canonical: canonicalUrl("/categories") },
};

export default async function CategoriesIndexPage() {
  const categories = await listCategoryStats();
  const contextCats = categories.filter((c) => c.group_kind !== "craft");
  const craftCats = categories.filter((c) => c.group_kind === "craft");

  return (
    <main className="browse-page">
      <header className="browse-header">
        <Link className="back" href="/" prefetch={false}>← 圖庫</Link>
        <h1>類別</h1>
        <p className="meta">{`${categories.length} 個場景與工藝標籤`}</p>
      </header>

      <h2 className="browse-section-title">場景／載體</h2>
      <ul className="browse-index-list">
        {contextCats.map((c) => (
          <li key={c.id}>
            <Link href={`/categories/${encodeURIComponent(c.slug)}`} prefetch={false}>
              <span>{c.name_zh}</span>
              <span className="meta">{`${c.photo_count} 張相片`}</span>
            </Link>
          </li>
        ))}
      </ul>

      {craftCats.length > 0 && (
        <>
          <h2 className="browse-section-title">工藝／材質</h2>
          <ul className="browse-index-list">
            {craftCats.map((c) => (
              <li key={c.id}>
                <Link href={`/categories/${encodeURIComponent(c.slug)}`} prefetch={false}>
                  <span>{c.name_zh}</span>
                  <span className="meta">{`${c.photo_count} 張相片`}</span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  );
}
