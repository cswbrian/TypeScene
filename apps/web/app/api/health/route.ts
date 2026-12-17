import { env } from "cloudflare:workers";

function formatError(err: unknown): string {
  return process.env.NODE_ENV === "development"
    ? `error: ${err instanceof Error ? err.message : String(err)}`
    : "error";
}

export async function GET() {
  let d1 = "missing";
  let r2 = "missing";
  try {
    if (env.DB) {
      const row = await env.DB.prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name='photos'",
      ).first<{ name: string }>();
      d1 = row?.name === "photos" ? "migrated" : "bound (run migrations)";
    }
  } catch (err) {
    d1 = formatError(err);
  }
  try {
    r2 = env.IMAGES ? "bound" : "missing";
  } catch (err) {
    r2 = formatError(err);
  }
  return Response.json({
    ok: true,
    app: "typescene",
    bindings: { DB: d1, IMAGES: r2 },
  });
}
