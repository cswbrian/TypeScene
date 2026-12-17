"use client";

import { useEffect, useState } from "react";
import { fetchClientUser, resetClientUserCache, type ClientUser } from "@/lib/client-auth";

export default function HeaderAccount() {
  const [user, setUser] = useState<ClientUser | undefined>(undefined);

  useEffect(() => {
    fetchClientUser().then(setUser);
  }, []);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    resetClientUserCache();
    setUser(null);
    if (window.location.pathname === "/collect") {
      window.location.reload();
    }
  }

  if (user === undefined) return null;

  if (!user) {
    return (
      <a href="/api/auth/google" className="nav-account">
        登入
      </a>
    );
  }

  return (
    <span className="nav-account">
      <span>{user.display_name}</span>
      <button type="button" onClick={logout}>
        登出
      </button>
    </span>
  );
}
