import { requireActiveUser } from "@/lib/auth";
import { listDashboard } from "@/lib/corrections";
import { getAppEnv } from "@/lib/env";

export async function GET(request: Request) {
  const auth = await requireActiveUser(request);
  if ("response" in auth) return auth.response;
  const url = new URL(request.url);
  const dashboard = await listDashboard(getAppEnv().DB, auth.user, {
    reviews: url.searchParams.get("reviews"),
    suggestions: url.searchParams.get("suggestions"),
    photos: url.searchParams.get("photos"),
    activity: url.searchParams.get("activity"),
  });
  return Response.json(dashboard, { headers: { "Cache-Control": "no-store" } });
}
