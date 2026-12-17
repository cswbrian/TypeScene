import { test } from "node:test";
import assert from "node:assert/strict";
import { listCities, matchCity } from "./cities.ts";

test("listed cities resolve from Chinese, English, or a stable key", async () => {
  const cities = await listCities();
  assert.equal(matchCity("香港", cities)?.key, "HK");
  assert.equal(matchCity("Hong Kong", cities)?.key, "HK");
  assert.equal(matchCity("深圳", cities)?.name, "深圳");
  assert.equal(matchCity("CN:Shenzhen", cities)?.key, "CN:Shenzhen");
  assert.equal(matchCity("蘇州", cities)?.key, "CN:Suzhou:Jiangsu");
  assert.equal(matchCity("宿州", cities)?.key, "CN:Suzhou:Anhui");
  assert.equal(matchCity("檳城", cities)?.key, "MY:George Town");
  assert.equal(matchCity("Penang", cities)?.name, "檳城");
  assert.equal(matchCity("MY:George Town", cities)?.name, "檳城");
  assert.equal(matchCity("George Town", cities), undefined); // Ambiguous across MY/KY/AU
  assert.equal(new Set(cities.map(c => c.key)).size, cities.length);
  assert.equal(matchCity("中環", cities), undefined);
});
