export default function PlaceMap({ lat, lng, label }: { lat: number; lng: number; label?: string }) {
  const pad = 0.0015;
  const src = `https://www.openstreetmap.org/export/embed.html?bbox=${lng - pad},${lat - pad},${lng + pad},${lat + pad}&layer=mapnik&marker=${lat},${lng}`;
  return (
    <a className="place-map" href={`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`}
      target="_blank" rel="noreferrer">
      <iframe title={label ? `${label} 的位置` : "相片位置"} src={src} loading="lazy" tabIndex={-1} />
      <span>{label || "相片位置"}</span>
    </a>
  );
}
