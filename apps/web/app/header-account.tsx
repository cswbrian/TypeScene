"use client";

import { useEffect, useState } from "react";
import { fetchClientUser, resetClientUserCache, type ClientUser } from "@/lib/client-auth";
import { localeHref, stripLocalePrefix, t, type Locale } from "@/lib/i18n";

function localeHrefSafe(locale: Locale) {
  return localeHref("/me", locale);
}

export default function HeaderAccount({ locale }: { locale: Locale }) {
  const [user, setUser] = useState<ClientUser | undefined>(undefined);

  useEffect(() => {
    fetchClientUser().then(setUser);
  }, []);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    resetClientUserCache();
    setUser(null);
    if (stripLocalePrefix(window.location.pathname) === "/collect") {
      window.location.reload();
    }
  }

  if (user === undefined) return null;

  if (!user) {
    return (
      <a href="/api/auth/google" className="nav-account">
        {t(locale, "nav.signIn")}
      </a>
    );
  }

  const pending = user.pending_reviews ?? 0;
  const admin = user.role === "admin" || user.role === "founder";
  return (
    <span className="nav-account">
      <a href={localeHrefSafe(locale)}>
        {user.display_name}
        {pending > 0 ? ` (${pending})` : ""}
      </a>
      {admin ? <a href={locale === "en" ? "/en/admin" : "/admin"}>{t(locale, "nav.admin")}</a> : null}
      <button type="button" onClick={logout}>
        {t(locale, "nav.signOut")}
      </button>
    </span>
  );
}
