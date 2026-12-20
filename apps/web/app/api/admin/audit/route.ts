import { requireAdmin } from "@/lib/auth";
import { listAudit } from "@/lib/corrections";
import { getAppEnv } from "@/lib/env";

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if ("response" in auth) return auth.response;
  return Response.json({ events: await listAudit(getAppEnv().DB) }, { headers: { "Cache-Control": "no-store" } });
}
