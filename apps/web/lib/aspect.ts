// Layout aspect ratio (width / height) for a crop or photo. Clamped so a
// sliver or banner-shaped crop cannot dominate a justified row; the image is
// letterboxed with object-fit: contain when the clamp applies.
export function layoutAspect(width: number | null | undefined, height: number | null | undefined): number {
  if (!width || !height || width <= 0 || height <= 0) return 1;
  return Math.round(Math.min(2.5, Math.max(0.4, width / height)) * 1000) / 1000;
}

export function aspectStyle(width: number | null | undefined, height: number | null | undefined) {
  return { "--ar": layoutAspect(width, height) } as React.CSSProperties;
}
