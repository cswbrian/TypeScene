import assert from "node:assert/strict";
import { test } from "node:test";
import { photoMetadata, suggestLocation } from "./metadata.ts";

test("a Hong Kong photo keeps the camera's local date, without a district or GPS in the form", async () => {
  // Synthetic EXIF: 00:04 +08:00, Mong Kok.
  const jpeg = Buffer.from("/9j/4QDORXhpZgAATU0AKgAAAAgAAodpAAQAAAABAAAAJoglAAQAAAABAAAAYAAAAAAAApADAAIAAAAUAAAARJARAAIAAAAHAAAAWAAAAAAyMDI2OjExOjA4IDAwOjA0OjAzACswODowMAAAAAQAAQACAAAAAk4AAAAAAgAFAAAAAwAAAJYAAwACAAAAAkUAAAAABAAFAAAAAwAAAK4AAAAAAAAAFgAAAAEAAAATAAAAAQAAAAwAAAABAAAAcgAAAAEAAAAKAAAAAQAAAAwAAAAB/9k=", "base64");
  assert.deepEqual(await photoMetadata(jpeg), {
    city: "香港", city_key: "HK", date_photographed: "2026-11-08", latitude: 22.32, longitude: 114.17,
  });
});

test("city suggestions respect the border and do not guess from missing GPS", async () => {
  assert.deepEqual(await suggestLocation(22.45, 114.11), { city: "香港", city_key: "HK" });
  assert.deepEqual(await suggestLocation(22.55, 114.06), { city: "深圳", city_key: "CN:Shenzhen" });
  assert.deepEqual(await suggestLocation(0, 0), {});
  assert.deepEqual(await suggestLocation(91, 114), {});
  assert.deepEqual(await photoMetadata(new Uint8Array([255, 216, 255, 217])), {});
  assert.deepEqual(await photoMetadata(new Uint8Array([1, 2, 3, 4])), {});
});
