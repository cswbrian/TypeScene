import { env } from "cloudflare:workers";
import { buildMediaUrl } from "@/lib/media";
import { canonicalUrl } from "@/lib/seo";

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export async function GET() {
  const mediaBase = (env as { MEDIA_BASE_URL?: string }).MEDIA_BASE_URL;
  const [glyphsRes, citiesRes, catsRes, fontsRes, photosRes] = await Promise.all([
    env.DB.prepare("SELECT label, last_added_at FROM glyph_stats ORDER BY specimen_count DESC LIMIT 5000")
      .all<{ label: string; last_added_at: string }>(),
    env.DB.prepare("SELECT city_key FROM city_stats ORDER BY photo_count DESC LIMIT 1000")
      .all<{ city_key: string }>(),
    env.DB.prepare("SELECT slug FROM categories ORDER BY sort_order").all<{ slug: string }>(),
    env.DB.prepare("SELECT slug FROM font_types ORDER BY sort_order").all<{ slug: string }>(),
    env.DB.prepare(
      "SELECT id, r2_thumb_key, published_at FROM photos WHERE status = 'published' ORDER BY published_at DESC LIMIT 5000",
    ).all<{ id: string; r2_thumb_key: string; published_at: string | null }>(),
  ]);

  const urls: string[] = [
    `<url><loc>${escapeXml(canonicalUrl("/"))}</loc><changefreq>hourly</changefreq><priority>1.0</priority></url>`,
    `<url><loc>${escapeXml(canonicalUrl("/fonts"))}</loc><changefreq>weekly</changefreq><priority>0.8</priority></url>`,
    `<url><loc>${escapeXml(canonicalUrl("/cities"))}</loc><changefreq>daily</changefreq><priority>0.7</priority></url>`,
    `<url><loc>${escapeXml(canonicalUrl("/map"))}</loc><changefreq>daily</changefreq><priority>0.8</priority></url>`,
    `<url><loc>${escapeXml(canonicalUrl("/categories"))}</loc><changefreq>weekly</changefreq><priority>0.7</priority></url>`,
  ];

  for (const f of fontsRes.results ?? []) {
    urls.push(`<url><loc>${escapeXml(canonicalUrl(`/fonts/${encodeURIComponent(f.slug)}`))}</loc><changefreq>daily</changefreq></url>`);
  }

  for (const c of citiesRes.results ?? []) {
    urls.push(`<url><loc>${escapeXml(canonicalUrl(`/cities/${encodeURIComponent(c.city_key)}`))}</loc><changefreq>daily</changefreq></url>`);
  }
  for (const cat of catsRes.results ?? []) {
    urls.push(`<url><loc>${escapeXml(canonicalUrl(`/categories/${encodeURIComponent(cat.slug)}`))}</loc><changefreq>weekly</changefreq></url>`);
  }
  for (const g of glyphsRes.results ?? []) {
    urls.push(
      `<url><loc>${escapeXml(canonicalUrl(`/glyphs/${encodeURIComponent(g.label)}`))}</loc><lastmod>${escapeXml(g.last_added_at.slice(0, 10))}</lastmod></url>`,
    );
  }
  for (const p of photosRes.results ?? []) {
    const thumb = buildMediaUrl(p.r2_thumb_key, mediaBase);
    const lastmod = p.published_at ? `<lastmod>${escapeXml(p.published_at.slice(0, 10))}</lastmod>` : "";
    urls.push(
      `<url><loc>${escapeXml(canonicalUrl(`/photos/${p.id}`))}</loc>${lastmod}<image:image><image:loc>${escapeXml(thumb)}</image:loc></image:image></url>`,
    );
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${urls.join("\n")}\n</urlset>`;

  return new Response(xml, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=86400",
    },
  });
}
