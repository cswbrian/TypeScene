import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import PlaceMap from "@/app/place-map";
import { cropUrl, getPhoto, listOccurrences, listPhotoCategories, originalUrl, thumbUrl } from "@/lib/db";
import { formatCameraSummary, parseCameraMetadataJson } from "@/lib/exif";
import { canonicalUrl, licenceUrl } from "@/lib/seo";
import OwnerEdit from "./owner-edit";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const photo = await getPhoto(id);
  if (!photo) return {};
  const location = [photo.city, photo.country].filter(Boolean).join(", ");
  const title = `${photo.description || location || "相片"}｜字景 TypeScene`;
  const description = [location, photo.category_name, photo.contributor_name ? `由 ${photo.contributor_name} 上載` : null]
    .filter(Boolean)
    .join(" · ") || "街頭中文字體相片檔案。";
  const url = canonicalUrl(`/photos/${photo.id}`);
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      title,
      description,
      url,
      images: [{ url: thumbUrl(photo), alt: title }],
    },
  };
}

function licenceLabel(slug: string | null) {
  if (slug === "cc-by-4.0") return "創用 CC 姓名標示 4.0";
  if (slug === "cc-by-nc-4.0") return "創用 CC 姓名標示—非商業性 4.0";
  if (slug === "all-rights-reserved") return "保留所有權利";
  return slug;
}

export default async function PhotoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const photo = await getPhoto(id);
  if (!photo) notFound();
  const [occurrences, categories] = await Promise.all([
    listOccurrences(id),
    listPhotoCategories(id),
  ]);
  const characters = occurrences.map((occ) => occ.label).join("");
  const location = [photo.city, photo.country].filter(Boolean).join(", ");
  const title = photo.description || characters || location || "相片";
  const cameraItems = formatCameraSummary(parseCameraMetadataJson(photo.metadata_json));
  const contributor = photo.contributor_name?.trim() || null;

  const categoryLinks = categories.length > 0
    ? categories.map((c) => ({ text: c.name_zh, href: `/categories/${encodeURIComponent(c.slug)}` }))
    : photo.category_name
      ? [{ text: photo.category_name, href: photo.category_slug ? `/categories/${encodeURIComponent(photo.category_slug)}` : undefined }]
      : [];

  type MetaLinkItem = { text: string; href?: string };
  const metaRows: { label: string; items: MetaLinkItem[] }[] = [
    location
      ? {
          label: "地點",
          items: [{ text: location, href: photo.city_key ? `/cities/${encodeURIComponent(photo.city_key)}` : undefined }],
        }
      : null,
    photo.date_photographed ? { label: "拍攝日期", items: [{ text: photo.date_photographed }] } : null,
    categoryLinks.length > 0 ? { label: "類別", items: categoryLinks } : null,
    contributor
      ? {
          label: "上載者",
          items: [{ text: contributor, href: photo.contributor_handle ? `/contributors/${encodeURIComponent(photo.contributor_handle)}` : undefined }],
        }
      : null,
    cameraItems.length > 0 ? { label: "相機", items: [{ text: cameraItems.join(" · ") }] } : null,
    licenceLabel(photo.licence_slug) ? { label: "授權", items: [{ text: licenceLabel(photo.licence_slug)! }] } : null,
  ].filter((row): row is { label: string; items: MetaLinkItem[] } => row !== null);

  const pageUrl = canonicalUrl(`/photos/${photo.id}`);
  const licUrl = licenceUrl(photo.licence_slug);
  const imageLd = {
    "@context": "https://schema.org",
    "@type": "ImageObject",
    contentUrl: originalUrl(photo),
    thumbnailUrl: thumbUrl(photo),
    name: title,
    url: pageUrl,
    ...(photo.width ? { width: photo.width } : {}),
    ...(photo.height ? { height: photo.height } : {}),
    ...(photo.date_photographed ? { dateCreated: photo.date_photographed } : {}),
    ...(contributor ? { creator: { "@type": "Person", name: contributor } } : {}),
    ...(location ? { contentLocation: { "@type": "Place", name: location } } : {}),
    ...(licUrl ? { license: licUrl, acquireLicensePage: pageUrl } : {}),
  };

  return (
    <main className="photo-page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(imageLd) }} />
      <img className="photo-hero" src={originalUrl(photo)} alt={title} />
      <div className="photo-info">
        <h1 className="sr-only">{title}</h1>
        <div className="photo-actions">
          <Link className="back" href="/" prefetch={false}>← 圖庫</Link>
          <OwnerEdit photoId={photo.id} contributorId={photo.contributor_id} />
        </div>

        {occurrences.length > 0 && (
          <section className="photo-glyphs">
            <div className="glyph-grid">
              {occurrences.map((occ) => (
                <div key={occ.id} className="glyph-grid-item">
                  <Link href={`/glyphs/${encodeURIComponent(occ.label)}`} prefetch={false}>
                    <img src={cropUrl(occ)} alt={occ.label} />
                  </Link>
                  {occ.font_type_slug && occ.font_type_name && (
                    <Link className="glyph-font-tag" href={`/fonts/${encodeURIComponent(occ.font_type_slug)}`} prefetch={false}>
                      {occ.font_type_name}
                    </Link>
                  )}
                </div>
              ))}
            </div>
            <p className="meta">文字標註未必正確。</p>
          </section>
        )}

        {metaRows.length > 0 && (
          <dl className="photo-meta-list">
            {metaRows.map((row) => (
              <div key={row.label}>
                <dt>{row.label}</dt>
                <dd>
                  {row.items.map((item, idx) => (
                    <span key={`${item.text}-${idx}`}>
                      {idx > 0 ? " · " : ""}
                      {item.href ? <Link href={item.href} prefetch={false}>{item.text}</Link> : item.text}
                    </span>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        )}

        {photo.lat != null && photo.lng != null && (
          <PlaceMap lat={photo.lat} lng={photo.lng} label={photo.city ?? undefined} />
        )}

        {photo.extracted_text_raw && (
          <details>
            <summary>提取文字</summary>
            <pre>{photo.extracted_text_raw}</pre>
          </details>
        )}
      </div>
    </main>
  );
}
