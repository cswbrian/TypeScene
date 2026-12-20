import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import PlaceMap from "@/app/place-map";
import { cropUrl, getPhoto, listOccurrences, listPhotoCategories, originalUrl, thumbUrl } from "@/lib/db";
import { formatCameraSummary, parseCameraMetadataJson } from "@/lib/exif";
import { cityLabel, licenceLabel, localeHref, localizedName, pageTitle, parseLocale, placeLabel, t } from "@/lib/i18n";
import { licenceUrl, localizedCanonical, seoAlternates } from "@/lib/seo";
import OwnerEdit from "./owner-edit";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const locale = parseLocale((await headers()).get("x-typescene-lang"));
  const photo = await getPhoto(id);
  if (!photo) return {};
  const location = placeLabel(photo.city, photo.city_key, photo.country, locale);
  const category = localizedName({ name_zh: photo.category_name, name_en: photo.category_name_en }, locale);
  const title = pageTitle(photo.description || location || t(locale, "photo.fallbackTitle"), locale);
  const description = [location, category, photo.contributor_name ? t(locale, "photo.uploadedBy", { name: photo.contributor_name }) : null]
    .filter(Boolean)
    .join(" · ") || t(locale, "photo.fallbackDescription");
  const url = localizedCanonical(`/photos/${photo.id}`, locale);
  return {
    title,
    description,
    alternates: seoAlternates(`/photos/${photo.id}`, locale),
    openGraph: {
      title,
      description,
      url,
      images: [{ url: thumbUrl(photo), alt: title }],
    },
  };
}

export default async function PhotoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const locale = parseLocale((await headers()).get("x-typescene-lang"));
  const href = (path: string) => localeHref(path, locale);
  const photo = await getPhoto(id);
  if (!photo) notFound();
  const [occurrences, categories] = await Promise.all([
    listOccurrences(id),
    listPhotoCategories(id),
  ]);
  const characters = occurrences.map((occ) => occ.label).join("");
  const location = placeLabel(photo.city, photo.city_key, photo.country, locale);
  const title = photo.description || characters || location || t(locale, "photo.fallbackTitle");
  const cameraItems = formatCameraSummary(parseCameraMetadataJson(photo.metadata_json));
  const contributor = photo.contributor_name?.trim() || null;

  const categoryLinks = categories.length > 0
    ? categories.map((c) => ({ text: localizedName(c, locale), href: href(`/categories/${encodeURIComponent(c.slug)}`) }))
    : photo.category_name
      ? [{
          text: localizedName({ name_zh: photo.category_name, name_en: photo.category_name_en }, locale),
          href: photo.category_slug ? href(`/categories/${encodeURIComponent(photo.category_slug)}`) : undefined,
        }]
      : [];

  type MetaLinkItem = { text: string; href?: string };
  const licence = licenceLabel(photo.licence_slug, locale);
  const metaRows: { label: string; items: MetaLinkItem[] }[] = [
    location
      ? {
          label: t(locale, "photo.place"),
          items: [{ text: location, href: photo.city_key ? href(`/cities/${encodeURIComponent(photo.city_key)}`) : undefined }],
        }
      : null,
    photo.date_photographed ? { label: t(locale, "photo.date"), items: [{ text: photo.date_photographed }] } : null,
    categoryLinks.length > 0 ? { label: t(locale, "photo.categories"), items: categoryLinks } : null,
    photo.calligrapher
      ? { label: t(locale, "photo.calligrapher"), items: [{ text: photo.calligrapher, href: href(`/calligraphers/${encodeURIComponent(photo.calligrapher)}`) }] }
      : null,
    contributor
      ? {
          label: t(locale, "photo.contributor"),
          items: [{ text: contributor, href: photo.contributor_handle ? href(`/contributors/${encodeURIComponent(photo.contributor_handle)}`) : undefined }],
        }
      : null,
    cameraItems.length > 0 ? { label: t(locale, "photo.camera"), items: [{ text: cameraItems.join(" · ") }] } : null,
    licence ? { label: t(locale, "photo.licence"), items: [{ text: licence }] } : null,
  ].filter((row): row is { label: string; items: MetaLinkItem[] } => row !== null);

  const pageUrl = localizedCanonical(`/photos/${photo.id}`, locale);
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
          <Link className="back" href={href("/")} prefetch={false}>{t(locale, "browse.backGallery")}</Link>
          <OwnerEdit photoId={photo.id} contributorId={photo.contributor_id} locale={locale} />
        </div>

        {occurrences.length > 0 && (
          <section className="photo-glyphs">
            <div className="glyph-grid">
              {occurrences.map((occ) => (
                <div key={occ.id} className="glyph-grid-item">
                  <Link href={href(`/glyphs/${encodeURIComponent(occ.label)}`)} prefetch={false}>
                    <img src={cropUrl(occ)} alt={occ.label} />
                  </Link>
                  {occ.font_type_slug && (occ.font_type_name || occ.font_type_name_en) && (
                    <Link className="glyph-font-tag" href={href(`/fonts/${encodeURIComponent(occ.font_type_slug)}`)} prefetch={false}>
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19 12 5l8 14" /><path d="M7.5 14h9" /></svg>
                      {localizedName({ name_zh: occ.font_type_name, name_en: occ.font_type_name_en }, locale)}
                    </Link>
                  )}
                  {photo.calligrapher && (
                    <Link className="glyph-font-tag" href={href(`/calligraphers/${encodeURIComponent(photo.calligrapher)}`)} prefetch={false}>
                      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3" /><path d="M5 19c1.5-3 3.8-4.5 7-4.5S17.5 16 19 19" /></svg>
                      {photo.calligrapher}
                    </Link>
                  )}
                </div>
              ))}
            </div>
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
          <PlaceMap lat={photo.lat} lng={photo.lng} label={cityLabel(photo.city_key, photo.city, locale) || undefined} locale={locale} />
        )}

        {photo.extracted_text_raw && (
          <details>
            <summary>{t(locale, "photo.extractedText")}</summary>
            <pre>{photo.extracted_text_raw}</pre>
          </details>
        )}
      </div>
    </main>
  );
}
