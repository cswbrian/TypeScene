import { getCurrentUser } from "@/lib/auth";

export async function GET(request: Request) {
  const user = await getCurrentUser(request);
  return Response.json(
    {
      user: user
        ? { id: user.id, display_name: user.display_name, status: user.status }
        : null,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
