import { requireActiveUser } from "@/lib/auth";
import { listDashboard } from "@/lib/corrections";
import { getAppEnv } from "@/lib/env";

export async function GET(request: Request) {
  const auth = await requireActiveUser(request);
  if ("response" in auth) return auth.response;
  const dashboard = await listDashboard(getAppEnv().DB, auth.user);
  return Response.json(dashboard, { headers: { "Cache-Control": "no-store" } });
}
