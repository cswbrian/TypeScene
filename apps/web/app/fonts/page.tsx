import type { Metadata } from "next";
import Link from "next/link";
import { listFontStats } from "@/lib/db";
import { canonicalUrl } from "@/lib/seo";

export const metadata: Metadata = {
  title: "字體｜字景 TypeScene",
  description: "依楷書、北魏、隸書、黑體、圓體、美術字等書體瀏覽街頭中文字例。",
  alternates: { canonical: canonicalUrl("/fonts") },
};

export default async function FontsIndexPage() {
  const fonts = await listFontStats();
  return (
    <main className="browse-page">
      <header className="browse-header">
        <Link className="back" href="/" prefetch={false}>← 圖庫</Link>
        <h1>字體</h1>
        <p className="meta">{`${fonts.length} 種書體分類`}</p>
      </header>
      <ul className="browse-index-list">
        {fonts.map((f) => (
          <li key={f.slug}>
            <Link href={`/fonts/${encodeURIComponent(f.slug)}`} prefetch={false}>
              <span>{f.name_zh}</span>
              <span className="meta">{`${f.specimen_count} 款字例`}</span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
