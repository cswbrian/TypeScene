export function appHeaders(origin: string, cookie?: string): HeadersInit {
  return {
    Origin: origin,
    ...(cookie ? { Cookie: cookie } : {}),
  };
}

export async function postVision(origin: string, jpeg: Uint8Array, cookie?: string) {
  const response = await fetch(`${origin}/api/collect/characters`, {
    method: "POST",
    headers: { ...appHeaders(origin, cookie), "Content-Type": "image/jpeg" },
    body: Buffer.from(jpeg),
  });
  if (!response.ok) throw new Error(`vision ${response.status}`);
  return response.json() as Promise<{
    boxes: { text: string; x: number; y: number; w: number; h: number; font_type?: string; group?: string; weight?: number }[];
    category_slugs: string[];
  }>;
}

export function resolveOrigin(argv: string[]): string {
  const i = argv.indexOf("--origin");
  return i >= 0 && argv[i + 1] ? argv[i + 1] : "http://localhost:5173";
}

export function resolveBatchOrigin(argv: string[]): string {
  const i = argv.indexOf("--origin");
  return i >= 0 && argv[i + 1] ? argv[i + 1] : "https://typescene.monsoonclub.co";
}

export function requireBatchCookie(origin: string, cookie: string | undefined) {
  const host = new URL(origin).hostname;
  if (host !== "localhost" && host !== "127.0.0.1" && !cookie) {
    throw new Error("production batch needs TYPESCENE_SESSION or --cookie with the founder __Host-session");
  }
}

export function resolveCookie(argv: string[]): string | undefined {
  const i = argv.indexOf("--cookie");
  const cookie = i >= 0 && argv[i + 1] ? argv[i + 1] : process.env.TYPESCENE_SESSION;
  return cookie || undefined;
}

export function absoluteMediaUrl(origin: string, url: string): string {
  if (url.startsWith("http")) return url;
  return `${origin}${url}`;
}
