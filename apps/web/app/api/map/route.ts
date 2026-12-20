import { listMapPhotos, thumbUrl, type MapPhotoRow } from "@/lib/db";
import { cityLabel, parseLocale } from "@/lib/i18n";

export type MapPhotoPoint = {
  id: string;
  lat: number;
  lng: number;
  thumb: string;
  city: string | null;
};

export function toMapPhotoPoint(p: MapPhotoRow, locale: ReturnType<typeof parseLocale> = "zh-Hant"): MapPhotoPoint {
  return {
    id: p.id,
    lat: p.lat,
    lng: p.lng,
    thumb: thumbUrl(p),
    city: cityLabel(p.city_key, p.city, locale) || p.city,
  };
}

export async function GET(request: Request) {
  const locale = parseLocale(request.headers.get("x-typescene-lang"));
  const rows = await listMapPhotos();
  return Response.json(
    { photos: rows.map((row) => toMapPhotoPoint(row, locale)) },
    {
      headers: {
        "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=86400",
      },
    },
  );
}
