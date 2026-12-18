import type { Metadata } from "next";
import { toMapPhotoPoint } from "@/app/api/map/route";
import { listMapPhotos } from "@/lib/db";
import { canonicalUrl } from "@/lib/seo";
import PhotoMap from "./photo-map";

export const metadata: Metadata = {
  title: "地圖｜字景 TypeScene",
  description: "在世界地圖上探索已定位的街頭中文字體相片，縮放瀏覽熱點與縮圖。",
  alternates: { canonical: canonicalUrl("/map") },
  openGraph: {
    title: "地圖｜字景 TypeScene",
    description: "在世界地圖上探索已定位的街頭中文字體相片，縮放瀏覽熱點與縮圖。",
    url: canonicalUrl("/map"),
  },
};

export default async function MapPage() {
  const photos = (await listMapPhotos()).map(toMapPhotoPoint);

  return (
    <main className="world-map-page">
      <h1 className="sr-only">世界字景地圖</h1>
      {photos.length === 0 ? (
        <p className="empty">暫無附有定位資料的相片。</p>
      ) : (
        <PhotoMap photos={photos} />
      )}
    </main>
  );
}
