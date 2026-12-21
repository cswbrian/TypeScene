import { requireActiveUser } from "@/lib/auth";
import { listDashboard, type DashboardSection } from "@/lib/corrections";
import { getAppEnv } from "@/lib/env";

const SECTIONS = new Set<DashboardSection>(["reviews", "suggestions", "photos", "activity"]);

export async function GET(request: Request, ctx: { params: Promise<{ section: string }> }) {
  const section = (await ctx.params).section as DashboardSection;
  if (!SECTIONS.has(section)) return Response.json({ error: "Unknown dashboard section" }, { status: 404 });

  const auth = await requireActiveUser(request);
  if ("response" in auth) return auth.response;

  const url = new URL(request.url);
  const dashboard = await listDashboard(
    getAppEnv().DB,
    auth.user,
    { [section]: url.searchParams.get("cursor") },
    [section],
  );
  return Response.json({
    [section]: dashboard[section],
    next: { [section]: dashboard.next[section] },
  }, { headers: { "Cache-Control": "no-store" } });
}
