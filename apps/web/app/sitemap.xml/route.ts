import { env } from "cloudflare:workers";
import { buildMediaUrl } from "@/lib/media";
import { localeHref } from "@/lib/i18n";
import { canonicalUrl } from "@/lib/seo";

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function sitemapEntries(path: string, extra = ""): string {
  const zh = canonicalUrl(path);
  const en = canonicalUrl(localeHref(path, "en"));
  const alts =
    `<xhtml:link rel="alternate" hreflang="zh-Hant" href="${escapeXml(zh)}"/>` +
    `<xhtml:link rel="alternate" hreflang="en" href="${escapeXml(en)}"/>` +
    `<xhtml:link rel="alternate" hreflang="x-default" href="${escapeXml(zh)}"/>`;
  return `<url><loc>${escapeXml(zh)}</loc>${alts}${extra}</url>\n<url><loc>${escapeXml(en)}</loc>${alts}${extra}</url>`;
}

export async function GET() {
  const mediaBase = (env as { MEDIA_BASE_URL?: string }).MEDIA_BASE_URL;
  const [glyphsRes, citiesRes, catsRes, fontsRes, calligraphersRes, photosRes] = await Promise.all([
    env.DB.prepare("SELECT label, last_added_at FROM glyph_stats ORDER BY specimen_count DESC LIMIT 5000")
      .all<{ label: string; last_added_at: string }>(),
    env.DB.prepare("SELECT city_key FROM city_stats ORDER BY photo_count DESC LIMIT 1000")
      .all<{ city_key: string }>(),
    env.DB.prepare("SELECT slug FROM categories ORDER BY sort_order").all<{ slug: string }>(),
    env.DB.prepare("SELECT slug FROM font_types ORDER BY sort_order").all<{ slug: string }>(),
    env.DB.prepare(
      "SELECT DISTINCT calligrapher FROM photos WHERE status = 'published' AND calligrapher IS NOT NULL AND calligrapher != '' ORDER BY calligrapher LIMIT 1000",
    ).all<{ calligrapher: string }>(),
    env.DB.prepare(
      "SELECT id, r2_thumb_key, published_at FROM photos WHERE status = 'published' ORDER BY published_at DESC LIMIT 5000",
    ).all<{ id: string; r2_thumb_key: string; published_at: string | null }>(),
  ]);

  const urls: string[] = [
    sitemapEntries("/", "<changefreq>hourly</changefreq><priority>1.0</priority>"),
    sitemapEntries("/fonts", "<changefreq>weekly</changefreq><priority>0.8</priority>"),
    sitemapEntries("/cities", "<changefreq>daily</changefreq><priority>0.7</priority>"),
    sitemapEntries("/map", "<changefreq>daily</changefreq><priority>0.8</priority>"),
    sitemapEntries("/categories", "<changefreq>weekly</changefreq><priority>0.7</priority>"),
    sitemapEntries("/calligraphers", "<changefreq>weekly</changefreq><priority>0.6</priority>"),
  ];

  for (const f of fontsRes.results ?? []) {
    urls.push(sitemapEntries(`/fonts/${encodeURIComponent(f.slug)}`, "<changefreq>daily</changefreq>"));
  }

  for (const c of calligraphersRes.results ?? []) {
    urls.push(sitemapEntries(`/calligraphers/${encodeURIComponent(c.calligrapher)}`, "<changefreq>daily</changefreq>"));
  }

  for (const c of citiesRes.results ?? []) {
    urls.push(sitemapEntries(`/cities/${encodeURIComponent(c.city_key)}`, "<changefreq>daily</changefreq>"));
  }
  for (const cat of catsRes.results ?? []) {
    urls.push(sitemapEntries(`/categories/${encodeURIComponent(cat.slug)}`, "<changefreq>weekly</changefreq>"));
  }
  for (const g of glyphsRes.results ?? []) {
    urls.push(sitemapEntries(`/glyphs/${encodeURIComponent(g.label)}`, `<lastmod>${escapeXml(g.last_added_at.slice(0, 10))}</lastmod>`));
  }
  for (const p of photosRes.results ?? []) {
    const thumb = buildMediaUrl(p.r2_thumb_key, mediaBase);
    const lastmod = p.published_at ? `<lastmod>${escapeXml(p.published_at.slice(0, 10))}</lastmod>` : "";
    urls.push(
      sitemapEntries(`/photos/${p.id}`, `${lastmod}<image:image><image:loc>${escapeXml(thumb)}</image:loc></image:image>`),
    );
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join("\n")}\n</urlset>`;

  return new Response(xml, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=86400",
    },
  });
}
