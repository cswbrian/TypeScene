import { listMapPhotos, thumbUrl, type MapPhotoRow } from "@/lib/db";

export type MapPhotoPoint = {
  id: string;
  lat: number;
  lng: number;
  thumb: string;
  city: string | null;
};

export function toMapPhotoPoint(p: MapPhotoRow): MapPhotoPoint {
  return {
    id: p.id,
    lat: p.lat,
    lng: p.lng,
    thumb: thumbUrl(p),
    city: p.city,
  };
}

export async function GET() {
  const rows = await listMapPhotos();
  return Response.json(
    { photos: rows.map(toMapPhotoPoint) },
    {
      headers: {
        "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=86400",
      },
    },
  );
}
