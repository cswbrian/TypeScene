import {
  listMapCities,
  listMapClusters,
  listMapPhotosInBounds,
  thumbUrl,
  type MapCityRow,
  type MapPhotoRow,
} from "@/lib/db";
import { cityLabel, parseLocale } from "@/lib/i18n";

export type MapPhotoPoint = {
  id: string;
  lat: number;
  lng: number;
  thumb: string;
  city: string | null;
};

export type MapClusterPoint = {
  lat: number;
  lng: number;
  count: number;
};

export type MapCityJump = {
  city: string;
  count: number;
  center: [number, number];
  bounds: [[number, number], [number, number]];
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

export function toMapCityJump(p: MapCityRow, locale: ReturnType<typeof parseLocale> = "zh-Hant"): MapCityJump | null {
  const city = cityLabel(p.city_key, p.city, locale) || p.city;
  if (!city) return null;
  return {
    city,
    count: p.count,
    center: [p.center_lng, p.center_lat],
    bounds: [[p.min_lng, p.min_lat], [p.max_lng, p.max_lat]],
  };
}

function numberParam(value: string | null): number | null {
  if (value === null || value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export async function GET(request: Request) {
  const locale = parseLocale(request.headers.get("x-typescene-lang"));
  const url = new URL(request.url);
  const mode = url.searchParams.get("mode") ?? "clusters";
  const headers = {
    "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=86400",
  };

  if (mode === "photos") {
    const west = numberParam(url.searchParams.get("west"));
    const south = numberParam(url.searchParams.get("south"));
    const east = numberParam(url.searchParams.get("east"));
    const north = numberParam(url.searchParams.get("north"));
    if (west === null || south === null || east === null || north === null
      || south < -90 || north > 90 || south > north
      || west < -180 || west > 180 || east < -180 || east > 180) {
      return Response.json({ error: "Map bounds are required" }, { status: 400, headers });
    }
    const limit = numberParam(url.searchParams.get("limit"));
    const rows = await listMapPhotosInBounds({ west, south, east, north, limit: limit ?? 80 });
    return Response.json({ photos: rows.map((row) => toMapPhotoPoint(row, locale)) }, { headers });
  }

  if (mode !== "clusters") return Response.json({ error: "Unknown map mode" }, { status: 400, headers });
  const zoom = numberParam(url.searchParams.get("zoom")) ?? 8;
  const [clusters, cityRows] = await Promise.all([listMapClusters(zoom), listMapCities()]);
  return Response.json({
    clusters,
    cities: cityRows.map((row) => toMapCityJump(row, locale)).filter((row): row is MapCityJump => row !== null),
  }, { headers });
}
