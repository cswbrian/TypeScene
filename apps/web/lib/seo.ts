import { localeHref, type Locale } from "./i18n.ts";

export const SITE_ORIGIN = "https://typescene.monsoonclub.co";
export const SITE_NAME = "字景 / TypeScene";

export function canonicalUrl(path: string): string {
  return `${SITE_ORIGIN}${path.startsWith("/") ? path : `/${path}`}`;
}

export function localizedCanonical(path: string, locale: Locale): string {
  return canonicalUrl(localeHref(path, locale));
}

export function seoAlternates(path: string, locale: Locale) {
  const languages = {
    "zh-Hant": localizedCanonical(path, "zh-Hant"),
    en: localizedCanonical(path, "en"),
    "x-default": localizedCanonical(path, "zh-Hant"),
  };
  return {
    canonical: locale === "en" ? languages.en : languages["zh-Hant"],
    languages,
  };
}

export function licenceUrl(slug: string | null): string | undefined {
  if (slug === "cc-by-4.0") return "https://creativecommons.org/licenses/by/4.0/";
  if (slug === "cc-by-nc-4.0") return "https://creativecommons.org/licenses/by-nc/4.0/";
  return undefined;
}
