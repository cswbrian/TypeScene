import { listCities } from "@/app/collect/cities";
import { listCalligrapherNames, listCategories, listFontTypes } from "@/lib/db";
import { getAppEnv } from "@/lib/env";

const CACHE_CONTROL = "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400";

export async function GET() {
  const env = getAppEnv();
  const [categories, fontTypes, licences, cities, calligraphers] = await Promise.all([
    listCategories(),
    listFontTypes(),
    env.DB.prepare("SELECT slug, name FROM licences ORDER BY id").all(),
    listCities(),
    listCalligrapherNames(),
  ]);

  return Response.json({
    categories,
    font_types: fontTypes,
    licences: licences.results,
    cities,
    calligraphers,
  }, { headers: { "Cache-Control": CACHE_CONTROL } });
}
