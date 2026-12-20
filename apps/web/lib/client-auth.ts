"use client";

export type ClientUser = { id: string; display_name: string; status: string; role?: string; pending_reviews?: number } | null;

let pendingMe: Promise<ClientUser> | null = null;

export function hasSignedInHint(): boolean {
  if (typeof document === "undefined") return false;
  if (document.cookie.split(";").some((c) => c.trim().startsWith("ts_signed_in="))) {
    return true;
  }
  const host = window.location.hostname;
  return host === "localhost" || host === "127.0.0.1";
}

/** Deduplicated client-side `/api/auth/me` lookup; skips network entirely for anonymous prod visitors. */
export function fetchClientUser(): Promise<ClientUser> {
  if (!hasSignedInHint()) return Promise.resolve(null);
  if (!pendingMe) {
    pendingMe = fetch("/api/auth/me")
      .then((res) => (res.ok ? (res.json() as Promise<{ user?: ClientUser }>) : null))
      .then((data) => data?.user ?? null)
      .catch(() => null);
  }
  return pendingMe;
}

export function resetClientUserCache() {
  pendingMe = null;
}
