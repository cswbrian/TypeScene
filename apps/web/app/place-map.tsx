import { t, type Locale } from "@/lib/i18n";

export default function PlaceMap({
  lat,
  lng,
  label,
  locale = "zh-Hant",
}: {
  lat: number;
  lng: number;
  label?: string;
  locale?: Locale;
}) {
  const pad = 0.0015;
  const src = `https://www.openstreetmap.org/export/embed.html?bbox=${lng - pad},${lat - pad},${lng + pad},${lat + pad}&layer=mapnik&marker=${lat},${lng}`;
  const title = label ? t(locale, "photo.locationOf", { label }) : t(locale, "photo.location");
  return (
    <a className="place-map" href={`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`}
      target="_blank" rel="noreferrer">
      <iframe title={title} src={src} loading="lazy" tabIndex={-1} />
      <span>{label || t(locale, "photo.location")}</span>
    </a>
  );
}
