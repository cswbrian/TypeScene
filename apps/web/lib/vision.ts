import { FONT_TYPE_SLUGS, fromVision, type Suggestion } from "../app/collect/boxes.ts";

export const VISION_CATEGORIES = [
  "shop-signs",
  "street-signs",
  "architecture",
  "transit",
  "posters-print",
  "packaging-objects",
  "neon",
  "lightbox-acrylic",
  "carved-3d",
  "hand-painted",
  "router-engrave",
] as const;

export const DEFAULT_VISION_MODEL = "google/gemini-3.8-flash";
export const FALLBACK_VISION_MODEL = "qwen/qwen2.5-vl-72b-instruct";
export const MAX_VISION_IMAGE_BYTES = 5_000_000;

export const VISION_PROMPT = `Locate individual Chinese characters in the whole photograph across all signs and text sizes.
Return up to 40 specimens, prominent lettering first, then smaller lettering. Include repeated occurrences.
Each item represents ONE Han character, not a word or a sign. Group is the text of its sign in reading order.
Weight is visual prominence from 0 (background fine print) to 1 (main lettering).
Give characters on the same line the same weight and list them in reading order.
Measure the actual position of each character, even for vertical or right-to-left signs. Include all strokes
and flourishes with a small margin. Do not divide a sign into equal strips.
Preserve variants and Traditional or Simplified forms. Leave uncertain text empty.
Classify each character's font_type from: ${FONT_TYPE_SLUGS.join(", ")} (kaishu=regular brush, beiwei=sharp angular wedge stele signboard script, lishu=wide clerical wave script, xingcao=running/cursive, zhuanshu=seal script, songming=serif Song/Ming, heiti=squared sans-serif/stencil gothic, yuanti=rounded monoline/neon tube, meishuzi=decorative/vernacular art lettering). Omit font_type if uncertain.
Suggest 1 to 3 category_slugs for the photograph (combine context + craft when applicable, e.g. ["shop-signs","neon"]; router-engrave=Hong Kong 鑼機 routed acrylic plaque lettering): ${VISION_CATEGORIES.join(", ")}.
Return only JSON: {"category_slugs":["shop-signs","neon"],"items":[{"text":"字","group":"字景","font_type":"beiwei","weight":0.9,"box_2d":[ymin,xmin,ymax,xmax]}]}.
Coordinates are integers from 0 to 1000 relative to the whole image. If none, use an empty items array.`;

export function resolveVisionModel(configured?: string | null): string {
  const trimmed = configured?.trim();
  // The original batch config named a model with no remaining OpenRouter endpoints.
  if (!trimmed || trimmed === "google/gemini-2.5-flash") return DEFAULT_VISION_MODEL;
  return trimmed;
}

/** Stream-read a request body up to maxBytes without trusting Content-Length. Returns null if exceeded. */
export async function readBoundedBody(request: Request, maxBytes: number): Promise<Uint8Array | null> {
  if (!request.body) return new Uint8Array(0);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

export function isJpegBytes(bytes: Uint8Array): boolean {
  return bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xd8;
}

export function uint8ToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function callOpenRouter(params: {
  base64Jpeg: string;
  apiKey: string;
  model: string;
  fetchImpl: typeof fetch;
}): Promise<{ boxes: Suggestion[]; category_slugs: string[]; category_slug: string }> {
  const response = await params.fetchImpl("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.apiKey}`,
      "Content-Type": "application/json",
    },
    signal: AbortSignal.timeout(60_000),
    body: JSON.stringify({
      model: params.model,
      response_format: { type: "json_object" },
      temperature: 0.1,
      max_tokens: 4096,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: VISION_PROMPT },
            { type: "image_url", image_url: { url: `data:image/jpeg;base64,${params.base64Jpeg}` } },
          ],
        },
      ],
    }),
  });
  if (!response.ok) {
    const detail = (await response.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 240);
    throw new Error(`OpenRouter returned ${response.status} for ${params.model}${detail ? `: ${detail}` : ""}`);
  }
  const result = (await response.json()) as { choices?: { message?: { content?: string } }[] };
  const content = result.choices?.[0]?.message?.content;
  if (!content) throw new Error("Empty OpenRouter response");
  const data = JSON.parse(content) as { category_slugs?: unknown; category_slug?: unknown; items?: unknown };
  const boxes = fromVision(data);
  const rawCats = Array.isArray(data.category_slugs)
    ? data.category_slugs
    : typeof data.category_slug === "string"
      ? [data.category_slug]
      : [];
  const category_slugs = [
    ...new Set(
      rawCats.filter(
        (s): s is string => typeof s === "string" && (VISION_CATEGORIES as readonly string[]).includes(s),
      ),
    ),
  ].slice(0, 4);
  return { boxes, category_slugs, category_slug: category_slugs[0] ?? "" };
}

function logVision(event: "vision_ok" | "vision_fail" | "vision_fallback", fields: Record<string, unknown>) {
  console.log(JSON.stringify({ event, ...fields }));
}

export async function detectCharacters(params: {
  jpeg: Uint8Array;
  apiKey: string;
  model?: string | null;
  fallbackModel?: string | null;
  fetchImpl?: typeof fetch;
}): Promise<{ boxes: Suggestion[]; category_slugs: string[]; category_slug: string }> {
  const fetchImpl = params.fetchImpl ?? fetch;
  const primary = resolveVisionModel(params.model);
  const fallback = params.fallbackModel === undefined ? FALLBACK_VISION_MODEL : params.fallbackModel?.trim() || "";
  const base64Jpeg = uint8ToBase64(params.jpeg);
  const started = Date.now();
  const bytes = params.jpeg.byteLength;

  try {
    const result = await callOpenRouter({ base64Jpeg, apiKey: params.apiKey, model: primary, fetchImpl });
    logVision("vision_ok", { model: primary, boxes: result.boxes.length, bytes, ms: Date.now() - started });
    return result;
  } catch (primaryErr) {
    if (!fallback || fallback === primary) {
      logVision("vision_fail", {
        model: primary,
        bytes,
        ms: Date.now() - started,
        error: primaryErr instanceof Error ? primaryErr.message : String(primaryErr),
      });
      throw primaryErr;
    }
    logVision("vision_fallback", {
      primary,
      fallback,
      bytes,
      ms: Date.now() - started,
      error: primaryErr instanceof Error ? primaryErr.message : String(primaryErr),
    });
    try {
      const result = await callOpenRouter({ base64Jpeg, apiKey: params.apiKey, model: fallback, fetchImpl });
      logVision("vision_ok", {
        model: fallback,
        via: "fallback",
        primary,
        boxes: result.boxes.length,
        bytes,
        ms: Date.now() - started,
      });
      return result;
    } catch (fallbackErr) {
      logVision("vision_fail", {
        primary,
        fallback,
        bytes,
        ms: Date.now() - started,
        error: fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr),
      });
      throw fallbackErr;
    }
  }
}
