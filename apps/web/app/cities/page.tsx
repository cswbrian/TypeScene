import type { Metadata } from "next";
import Link from "next/link";
import { listCityStats } from "@/lib/db";
import { canonicalUrl } from "@/lib/seo";

export const metadata: Metadata = {
  title: "城市｜字景 TypeScene",
  description: "依城市瀏覽街頭中文字體相片檔案。",
  alternates: { canonical: canonicalUrl("/cities") },
};

export default async function CitiesIndexPage() {
  const cities = await listCityStats();
  return (
    <main className="browse-page">
      <header className="browse-header">
        <Link className="back" href="/" prefetch={false}>← 圖庫</Link>
        <h1>城市</h1>
        <p className="meta">{`${cities.length} 個城市`}</p>
      </header>
      {cities.length === 0 ? (
        <p className="empty">尚未收錄城市資料。</p>
      ) : (
        <ul className="browse-index-list">
          {cities.map((c) => (
            <li key={c.city_key}>
              <Link href={`/cities/${encodeURIComponent(c.city_key)}`} prefetch={false}>
                <span>{c.city_name}</span>
                <span className="meta">{`${c.photo_count} 張相片`}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
