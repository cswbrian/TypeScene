"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { localeHref, stripLocalePrefix, t, type Locale } from "@/lib/i18n";
import HeaderAccount from "./header-account";
import LangSwitch from "./lang-switch";

export default function HeaderNav({
  locale,
  pathname,
  search,
}: {
  locale: Locale;
  pathname: string;
  search: string;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  // The layout is not re-rendered on client navigation, so read the live path.
  const livePath = stripLocalePrefix(usePathname() || pathname);
  const section = navSection(livePath);
  const current = (name: Exclude<NavSection, null>) =>
    section !== name ? undefined : livePath === NAV_ROOTS[name] ? "page" : "true";

  useEffect(() => {
    setOpen(false);
  }, [pathname, search, section]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  function closeMenu() {
    // Close after the click so a display:none link still navigates.
    window.setTimeout(() => setOpen(false), 0);
  }

  return (
    <>
      <nav id={panelId} className={open ? "is-open" : undefined}>
        <Link className="nav-gallery" href={localeHref("/", locale)} prefetch={false} onClick={closeMenu} aria-current={current("gallery")}>
          {t(locale, "nav.gallery")}
        </Link>
        <Link className="nav-map" href={localeHref("/map", locale)} prefetch={false} onClick={closeMenu} aria-current={current("map")}>
          {t(locale, "nav.map")}
        </Link>
        <Link className="nav-collect" href={localeHref("/collect", locale)} prefetch={false} onClick={closeMenu} aria-current={current("collect")}>
          {t(locale, "nav.collect")}
        </Link>
        <span className="nav-util">
          <LangSwitch locale={locale} pathname={pathname} search={search} />
          <HeaderAccount locale={locale} />
        </span>
      </nav>
      <button
        type="button"
        className="nav-toggle"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={t(locale, open ? "nav.closeMenu" : "nav.menu")}
        onClick={() => setOpen((v) => !v)}
      >
        <span />
      </button>
    </>
  );
}

type NavSection = "gallery" | "map" | "collect" | null;

const NAV_ROOTS: Record<Exclude<NavSection, null>, string> = { gallery: "/", map: "/map", collect: "/collect" };

const GALLERY_SECTIONS = ["/glyphs", "/photos", "/fonts", "/cities", "/categories", "/calligraphers", "/contributors"];

function navSection(path: string): NavSection {
  if (path === "/") return "gallery";
  const under = (base: string) => path === base || path.startsWith(`${base}/`);
  if (under("/map")) return "map";
  if (under("/collect")) return "collect";
  return GALLERY_SECTIONS.some(under) ? "gallery" : null;
}
