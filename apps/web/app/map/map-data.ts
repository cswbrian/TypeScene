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

export type MapZoomMode = "heatmap" | "thumbnails";

export const THUMB_MIN_ZOOM = 10;

export function mapZoomMode(zoom: number): MapZoomMode {
  return zoom < THUMB_MIN_ZOOM ? "heatmap" : "thumbnails";
}

export function hasMapHash(hash: string): boolean {
  return /^#\d+(?:\.\d+)?\/-?\d+(?:\.\d+)?\/-?\d+(?:\.\d+)?(?:\/|$)/.test(hash);
}

export function photoBounds(
  photos: Pick<MapPhotoPoint, "lat" | "lng">[],
): [[number, number], [number, number]] | null {
  if (photos.length === 0) return null;
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;
  for (const p of photos) {
    if (p.lng < minLng) minLng = p.lng;
    if (p.lat < minLat) minLat = p.lat;
    if (p.lng > maxLng) maxLng = p.lng;
    if (p.lat > maxLat) maxLat = p.lat;
  }
  return [
    [minLng, minLat],
    [maxLng, maxLat],
  ];
}

export function visiblePhotosInBounds(
  photos: MapPhotoPoint[],
  bounds: { west: number; south: number; east: number; north: number },
  limit = 80,
): MapPhotoPoint[] {
  const out: MapPhotoPoint[] = [];
  for (const p of photos) {
    if (p.lat < bounds.south || p.lat > bounds.north) continue;
    const inLng =
      bounds.west <= bounds.east
        ? p.lng >= bounds.west && p.lng <= bounds.east
        : p.lng >= bounds.west || p.lng <= bounds.east;
    if (!inLng) continue;
    out.push(p);
    if (out.length >= limit) break;
  }
  return out;
}

export function toPhotoGeoJson(photos: MapPhotoPoint[]) {
  return {
    type: "FeatureCollection" as const,
    features: photos.map((p) => ({
      type: "Feature" as const,
      geometry: {
        type: "Point" as const,
        coordinates: [p.lng, p.lat] as [number, number],
      },
      properties: {
        id: p.id,
        city: p.city ?? "",
      },
    })),
  };
}

export function toClusterGeoJson(clusters: MapClusterPoint[]) {
  return {
    type: "FeatureCollection" as const,
    features: clusters.map((cluster) => ({
      type: "Feature" as const,
      geometry: {
        type: "Point" as const,
        coordinates: [cluster.lng, cluster.lat] as [number, number],
      },
      properties: { count: cluster.count },
    })),
  };
}

export type MapCityJump = {
  city: string;
  count: number;
  center: [number, number];
  bounds: [[number, number], [number, number]];
};

export function groupMapCities(photos: MapPhotoPoint[]): MapCityJump[] {
  const byCity = new Map<string, MapPhotoPoint[]>();
  for (const p of photos) {
    const name = p.city?.trim();
    if (!name) continue;
    const list = byCity.get(name);
    if (list) list.push(p);
    else byCity.set(name, [p]);
  }
  const cities: MapCityJump[] = [];
  for (const [city, list] of byCity) {
    const bounds = photoBounds(list)!;
    const lng = list.reduce((s, p) => s + p.lng, 0) / list.length;
    const lat = list.reduce((s, p) => s + p.lat, 0) / list.length;
    cities.push({ city, count: list.length, center: [lng, lat], bounds });
  }
  return cities.sort((a, b) => b.count - a.count || a.city.localeCompare(b.city, "zh-Hant"));
}
