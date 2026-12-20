"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { switchLocaleHref, t, type Locale } from "@/lib/i18n";

export default function LangSwitch({
  locale,
  pathname,
  search,
}: {
  locale: Locale;
  pathname: string;
  search: string;
}) {
  const routePath = usePathname();
  const routeSearch = useSearchParams();
  const [live, setLive] = useState({ pathname, search, hash: "" });

  useEffect(() => {
    const sync = () => {
      setLive({
        pathname: window.location.pathname,
        search: window.location.search,
        hash: window.location.hash,
      });
    };
    sync();
    window.addEventListener("hashchange", sync);
    window.addEventListener("popstate", sync);
    return () => {
      window.removeEventListener("hashchange", sync);
      window.removeEventListener("popstate", sync);
    };
  }, [routePath, routeSearch]);

  return (
    <span className="lang-switch" role="group" aria-label={t(locale, "lang.switch")}>
      <a
        href={switchLocaleHref(live.pathname, live.search, "zh-Hant", live.hash)}
        hrefLang="zh-Hant"
        aria-current={locale === "zh-Hant" ? "true" : undefined}
        lang="zh-Hant"
      >
        {t(locale, "lang.zh")}
      </a>
      <a
        href={switchLocaleHref(live.pathname, live.search, "en", live.hash)}
        hrefLang="en"
        aria-current={locale === "en" ? "true" : undefined}
        lang="en"
      >
        {t(locale, "lang.en")}
      </a>
    </span>
  );
}
