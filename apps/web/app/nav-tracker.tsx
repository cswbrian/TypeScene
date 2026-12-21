"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

export const PREV_KEY = "ts:prev";
const CUR_KEY = "ts:cur";

// Remembers the previous in-site URL for this tab so breadcrumbs can go back
// in history (keeping search, sort, and scroll) instead of reloading a page.
export default function NavTracker() {
  const pathname = usePathname();
  useEffect(() => {
    try {
      const cur = `${window.location.pathname}${window.location.search}`;
      const last = sessionStorage.getItem(CUR_KEY);
      if (last && last.split("?")[0] !== window.location.pathname) sessionStorage.setItem(PREV_KEY, last);
      sessionStorage.setItem(CUR_KEY, cur);
    } catch {
      // Storage can be unavailable (privacy modes); breadcrumbs fall back to plain links.
    }
  }, [pathname]);
  return null;
}
