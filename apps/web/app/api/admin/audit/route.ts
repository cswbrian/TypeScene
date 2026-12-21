import { requireAdmin } from "@/lib/auth";
import { listAudit } from "@/lib/corrections";
import { getAppEnv } from "@/lib/env";

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if ("response" in auth) return auth.response;
  const page = await listAudit(getAppEnv().DB, new URL(request.url).searchParams.get("after"));
  return Response.json({ events: page.items, next: page.next }, { headers: { "Cache-Control": "no-store" } });
}
