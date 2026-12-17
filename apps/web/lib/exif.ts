export type CameraMetadata = {
  make?: string;
  model?: string;
  lens?: string;
  focal_length?: string;
  aperture?: string;
  exposure?: string;
  iso?: number;
};

export const MAX_METADATA_JSON_BYTES = 2048;

const STRING_KEYS = ["make", "model", "lens", "focal_length", "aperture", "exposure"] as const;
const MAX_VALUE_LEN = 80;

// City-states / SARs where city already names the territory (avoid "香港, 香港").
const OMIT_COUNTRY_PREFIXES = new Set(["HK", "MO", "SG"]);

function cleanString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim().replace(/\s+/g, " ");
  if (!trimmed) return undefined;
  return trimmed.slice(0, MAX_VALUE_LEN);
}

/** Validate and strip unknown fields from camera EXIF metadata. Returns null if empty or invalid. */
export function sanitizeCameraMetadata(raw: unknown): CameraMetadata | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const src = raw as Record<string, unknown>;
  const clean: CameraMetadata = {};

  for (const key of STRING_KEYS) {
    const val = cleanString(src[key]);
    if (val) clean[key] = val;
  }

  if (typeof src.iso === "number" && Number.isFinite(src.iso) && src.iso >= 1 && src.iso <= 1_000_000) {
    clean.iso = Math.round(src.iso);
  }

  if (Object.keys(clean).length === 0) return null;
  if (new TextEncoder().encode(JSON.stringify(clean)).byteLength > MAX_METADATA_JSON_BYTES) {
    return null;
  }
  return clean;
}

export function parseCameraMetadataJson(raw: string | null | undefined): CameraMetadata | null {
  if (!raw || !raw.trim()) return null;
  if (new TextEncoder().encode(raw).byteLength > MAX_METADATA_JSON_BYTES) return null;
  try {
    return sanitizeCameraMetadata(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function formatCameraSummary(meta: CameraMetadata | null): string[] {
  if (!meta) return [];
  const items: string[] = [];
  if (meta.make && meta.model) {
    const label = meta.model.toLowerCase().startsWith(meta.make.toLowerCase())
      ? meta.model
      : `${meta.make} ${meta.model}`;
    items.push(label);
  } else if (meta.model || meta.make) {
    items.push((meta.model ?? meta.make)!);
  }
  if (meta.lens) items.push(meta.lens);
  if (meta.focal_length) items.push(meta.focal_length);
  if (meta.aperture) items.push(meta.aperture);
  if (meta.exposure) items.push(meta.exposure);
  if (meta.iso != null) items.push(`ISO ${meta.iso}`);
  return items;
}

export function formatFocalLength(value: unknown): string | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || value > 5000) return undefined;
  return `${Math.round(value)} mm`;
}

export function formatAperture(value: unknown): string | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || value > 128) return undefined;
  return `f/${Number(value.toFixed(1))}`;
}

export function formatExposure(value: unknown): string | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || value > 3600) return undefined;
  if (value >= 1) return `${Number(value.toFixed(1))} s`;
  return `1/${Math.max(1, Math.round(1 / value))} s`;
}

/** Derive Traditional Chinese country/region name from a city_key (e.g. "TW:Taipei" -> "台灣"). */
export function countryFromCityKey(cityKey: string | null | undefined): string | null {
  if (!cityKey) return null;
  const iso2 = cityKey.split(":")[0]?.trim().toUpperCase();
  if (!iso2 || !/^[A-Z]{2}$/.test(iso2) || OMIT_COUNTRY_PREFIXES.has(iso2)) return null;
  try {
    const names = new Intl.DisplayNames(["zh-Hant"], { type: "region" });
    const label = names.of(iso2);
    return label && label !== iso2 ? label : null;
  } catch {
    return null;
  }
}
