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
            <Link key={photo.id} href={`/photos/${photo.id}`} className="browse-photo-card" prefetch={false}>
              <img
                src={thumbUrl(photo)}
                alt={caption || "街頭字景相片"}
                loading={index < 6 ? "eager" : "lazy"}
                decoding="async"
              />
            </Link>
          );
        })}
      </div>
      {nextHref && (
        <div className="wall-pagination">
          <Link href={nextHref} className="wall-more" prefetch={false}>
            下一頁
          </Link>
        </div>
      )}
    </>
  );
}
