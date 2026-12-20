"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { localeHref, t, type Locale } from "@/lib/i18n";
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

  useEffect(() => {
    setOpen(false);
  }, [pathname, search]);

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
        <Link className="nav-gallery" href={localeHref("/", locale)} prefetch={false} onClick={closeMenu}>
          {t(locale, "nav.gallery")}
        </Link>
        <Link className="nav-map" href={localeHref("/map", locale)} prefetch={false} onClick={closeMenu}>
          {t(locale, "nav.map")}
        </Link>
        <Link className="nav-collect" href={localeHref("/collect", locale)} prefetch={false} onClick={closeMenu}>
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
