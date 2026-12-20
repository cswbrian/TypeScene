import { getCurrentUser } from "@/lib/auth";
import { pendingReviewCount } from "@/lib/corrections";
import { getAppEnv } from "@/lib/env";

export async function GET(request: Request) {
  const user = await getCurrentUser(request);
  let pending_reviews = 0;
  if (user?.status === "active") {
    pending_reviews = await pendingReviewCount(getAppEnv().DB, user).catch(() => 0);
  }
  return Response.json(
    {
      user: user
        ? { id: user.id, display_name: user.display_name, status: user.status, role: user.role, pending_reviews }
        : null,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
