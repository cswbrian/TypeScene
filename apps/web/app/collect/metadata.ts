import {
  formatAperture,
  formatExposure,
  formatFocalLength,
  sanitizeCameraMetadata,
  type CameraMetadata,
} from "../../lib/exif.ts";

export type PhotoMetadata = {
  city?: string; city_key?: string; date_photographed?: string;
  category_slug?: string; category_slugs?: string[];
  latitude?: number; longitude?: number;
  camera?: CameraMetadata;
};

export async function suggestLocation(latitude: number, longitude: number): Promise<PhotoMetadata> {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
      Math.abs(latitude) > 90 || Math.abs(longitude) > 180 || (!latitude && !longitude)) return {};

  const { iso1A2Code } = await import("@rapideditor/country-coder");
  const region = iso1A2Code([longitude, latitude], { level: "territory" });
  if (!region) return {};
  const { listedCity } = await import("./cities.ts");
  if (region === "HK" || region === "MO") {
    const listed = await listedCity(region, region === "HK" ? "Hong Kong" : "Macau");
    return listed ? { city: listed.name, city_key: listed.key } : {};
  }

  const { default: cities } = await import("city-timezones");
  // shortcut: nearest listed city within 30 km, use municipal boundaries if finer precision is needed.
  let nearest = 30;
  let found: (typeof cities.cityMapping)[number] | undefined;
  const scale = Math.cos(latitude * Math.PI / 180);
  for (const place of cities.cityMapping) {
    if (place.iso2 !== region) continue;
    const distance = 111 * Math.hypot(place.lat - latitude, (place.lng - longitude) * scale);
    if (distance < nearest) {
      nearest = distance;
      found = place;
    }
  }
  const listed = found ? await listedCity(found.iso2, found.city, found.province) : undefined;
  return listed ? { city: listed.name, city_key: listed.key } : found ? { city: found.city } : {};
}

export async function photoMetadata(file: File | Uint8Array): Promise<PhotoMetadata> {
  const tags = await import("exifr").then(({ default: exifr }) => exifr.parse(file, {
    pick: [
      "DateTimeOriginal",
      "GPSLatitude",
      "GPSLatitudeRef",
      "GPSLongitude",
      "GPSLongitudeRef",
      "Make",
      "Model",
      "LensModel",
      "FocalLength",
      "FNumber",
      "ExposureTime",
      "ISO",
    ],
    reviveValues: false, // Keep the calendar day where the photo was taken.
  })).catch(() => null);
  if (!tags) return {};
  const result = await suggestLocation(tags.latitude, tags.longitude).catch((): PhotoMetadata => ({}));
  if (Number.isFinite(tags.latitude) && Number.isFinite(tags.longitude)
      && Math.abs(tags.latitude) <= 90 && Math.abs(tags.longitude) <= 180
      && (tags.latitude || tags.longitude)) {
    result.latitude = tags.latitude;
    result.longitude = tags.longitude;
  }
  const day = typeof tags.DateTimeOriginal === "string" ? tags.DateTimeOriginal.slice(0, 10).replaceAll(":", "-") : "";
  if (/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(day)) &&
      new Date(day).toISOString().startsWith(day)) result.date_photographed = day;

  const camera = sanitizeCameraMetadata({
    make: tags.Make,
    model: tags.Model,
    lens: tags.LensModel,
    focal_length: formatFocalLength(tags.FocalLength),
    aperture: formatAperture(tags.FNumber),
    exposure: formatExposure(tags.ExposureTime),
    iso: tags.ISO,
  });
  if (camera) result.camera = camera;
  return result;
}
