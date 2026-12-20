"use client";

import { useEffect, useState } from "react";
import { fetchClientUser, resetClientUserCache, type ClientUser } from "@/lib/client-auth";
import { stripLocalePrefix, t, type Locale } from "@/lib/i18n";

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

  return (
    <span className="nav-account">
      <span>{user.display_name}</span>
      <button type="button" onClick={logout}>
        {t(locale, "nav.signOut")}
      </button>
    </span>
  );
}
