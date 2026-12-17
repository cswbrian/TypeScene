import Link from "next/link";
import { thumbUrl, type PhotoSummary } from "@/lib/db";

export default function PhotoGrid({
  photos,
  nextHref,
  emptyMessage = "暫無相片。",
}: {
  photos: PhotoSummary[];
  nextHref?: string | null;
  emptyMessage?: string;
}) {
  if (photos.length === 0) {
    return <p className="empty">{emptyMessage}</p>;
  }

  return (
    <>
      <div className="browse-photo-grid">
        {photos.map((photo, index) => {
          const location = [photo.city, photo.country].filter(Boolean).join(", ");
          const caption = [location, photo.category_name, photo.date_photographed].filter(Boolean).join(" · ");
          return (
            <article key={photo.id} className="browse-photo-card">
              <Link href={`/photos/${photo.id}`}>
                <img
                  src={thumbUrl(photo)}
                  alt={caption || "街頭字景相片"}
                  loading={index < 6 ? "eager" : "lazy"}
                  decoding="async"
                />
                {caption && <span className="browse-photo-caption">{caption}</span>}
              </Link>
            </article>
          );
        })}
      </div>
      {nextHref && (
        <div className="wall-pagination">
          <Link href={nextHref} className="wall-more">
            下一頁
          </Link>
        </div>
      )}
    </>
  );
}
