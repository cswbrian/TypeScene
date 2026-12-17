export const SITE_ORIGIN = "https://typescene.monsoonclub.co";
export const SITE_NAME = "字景 / TypeScene";

export function canonicalUrl(path: string): string {
  return `${SITE_ORIGIN}${path.startsWith("/") ? path : `/${path}`}`;
}

export function licenceUrl(slug: string | null): string | undefined {
  if (slug === "cc-by-4.0") return "https://creativecommons.org/licenses/by/4.0/";
  if (slug === "cc-by-nc-4.0") return "https://creativecommons.org/licenses/by-nc/4.0/";
  return undefined;
}
