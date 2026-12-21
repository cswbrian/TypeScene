import Link from "next/link";
import { thumbUrl, type PhotoSummary } from "@/lib/db";
import { localeHref, localizedName, placeLabel, t, type Locale } from "@/lib/i18n";

export default function PhotoGrid({
  photos,
  nextHref,
  emptyMessage,
  locale = "zh-Hant",
}: {
  photos: PhotoSummary[];
  nextHref?: string | null;
  emptyMessage?: string;
  locale?: Locale;
}) {
  if (photos.length === 0) {
    return <p className="empty">{emptyMessage ?? t(locale, "browse.emptyPhotos")}</p>;
  }

  return (
    <>
      <div className="browse-photo-grid">
        {photos.map((photo, index) => {
          const location = placeLabel(photo.city, photo.city_key, photo.country, locale);
          const category = localizedName({ name_zh: photo.category_name, name_en: photo.category_name_en }, locale);
          const caption = [location, category, photo.date_photographed].filter(Boolean).join(" · ");
          return (
            <Link key={photo.id} href={localeHref(`/photos/${photo.id}`, locale)} className="browse-photo-card" prefetch={false}>
              <img
                src={thumbUrl(photo)}
                width={photo.width ?? undefined}
                height={photo.height ?? undefined}
                alt={caption || t(locale, "browse.photoAlt")}
                loading={index < 6 ? "eager" : "lazy"}
                decoding="async"
              />
            </Link>
          );
        })}
      </div>
      {nextHref && (
        <div className="wall-pagination">
          <Link href={localeHref(nextHref, locale)} className="wall-more" prefetch={false}>
            {t(locale, "browse.nextPage")}
          </Link>
        </div>
      )}
    </>
  );
}
