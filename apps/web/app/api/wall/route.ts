import { cropUrl, listWallPage, type WallGlyph, type WallSort } from "@/lib/db";

export type WallTilePayload = {
  occurrenceId: number;
  label: string;
  href: string;
  src: string;
  specimenCount: number;
  large: boolean;
  width: number | null;
  height: number | null;
};

export function toWallTile(g: WallGlyph): WallTilePayload {
  const multi = g.specimen_count > 1;
  return {
    occurrenceId: g.occurrence_id,
    label: g.label,
    href: multi ? `/glyphs/${encodeURIComponent(g.label)}` : `/photos/${g.photo_id}`,
    src: cropUrl(g),
    specimenCount: g.specimen_count,
    large: multi,
    width: g.crop_w ?? null,
    height: g.crop_h ?? null,
  };
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const sort: WallSort = url.searchParams.get("sort") === "recent" ? "recent" : "popular";
  const cursor = url.searchParams.get("cursor");
  const { items, nextCursor } = await listWallPage({ sort, cursor, limit: 60 });

  return Response.json(
    {
      tiles: items.map(toWallTile),
      nextCursor,
    },
    {
      headers: {
        "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=86400",
      },
    },
  );
}
