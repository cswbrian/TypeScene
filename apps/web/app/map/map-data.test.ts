import assert from "node:assert/strict";
import test from "node:test";
import {
  groupMapCities,
  hasMapHash,
  mapZoomMode,
  photoBounds,
  toPhotoGeoJson,
  visiblePhotosInBounds,
  type MapPhotoPoint,
} from "./map-data.ts";

const sample: MapPhotoPoint[] = [
  { id: "a", lat: 22.3, lng: 114.17, thumb: "/api/media/a", city: "香港" },
  { id: "b", lat: 5.41, lng: 100.33, thumb: "/api/media/b", city: "檳城" },
  { id: "c", lat: 35.68, lng: 139.76, thumb: "/api/media/c", city: "東京" },
];

test("mapZoomMode switches directly from heatmap to thumbnails", () => {
  assert.equal(mapZoomMode(2), "heatmap");
  assert.equal(mapZoomMode(9.9), "heatmap");
  assert.equal(mapZoomMode(10), "thumbnails");
  assert.equal(mapZoomMode(16), "thumbnails");
});

test("hasMapHash detects MapLibre #zoom/lat/lng hashes", () => {
  assert.equal(hasMapHash(""), false);
  assert.equal(hasMapHash("#section"), false);
  assert.equal(hasMapHash("#14.2/5.416/100.331"), true);
  assert.equal(hasMapHash("#12/-33.868/151.209/0/30"), true);
});

test("photoBounds returns min/max lng/lat or null when empty", () => {
  assert.equal(photoBounds([]), null);
  assert.deepEqual(photoBounds(sample), [
    [100.33, 5.41],
    [139.76, 35.68],
  ]);
});

test("visiblePhotosInBounds filters to viewport and respects limit", () => {
  const hkOnly = visiblePhotosInBounds(sample, { west: 113, south: 21, east: 115, north: 23 });
  assert.deepEqual(hkOnly.map((p) => p.id), ["a"]);

  const capped = visiblePhotosInBounds(sample, { west: 90, south: 0, east: 150, north: 40 }, 2);
  assert.equal(capped.length, 2);
});

test("toPhotoGeoJson outputs Point features with [lng, lat]", () => {
  const fc = toPhotoGeoJson(sample.slice(0, 1));
  assert.equal(fc.type, "FeatureCollection");
  assert.deepEqual(fc.features[0]?.geometry.coordinates, [114.17, 22.3]);
  assert.equal(fc.features[0]?.properties.id, "a");
});

test("groupMapCities groups geotagged photos by city sorted by count", () => {
  const cities = groupMapCities([
    ...sample,
    { id: "d", lat: 5.42, lng: 100.34, thumb: "/api/media/d", city: "檳城" },
    { id: "e", lat: 25.03, lng: 121.56, thumb: "/api/media/e", city: null },
  ]);
  assert.equal(cities.length, 3);
  assert.equal(cities[0]?.city, "檳城");
  assert.equal(cities[0]?.count, 2);
});
