import assert from "node:assert/strict";
import { test } from "node:test";
import {
  countryFromCityKey,
  formatAperture,
  formatCameraSummary,
  formatExposure,
  formatFocalLength,
  parseCameraMetadataJson,
  sanitizeCameraMetadata,
} from "./exif.ts";

test("sanitizeCameraMetadata keeps allowlisted EXIF keys and drops unknown/sensitive keys", () => {
  const clean = sanitizeCameraMetadata({
    make: "Apple",
    model: "iPhone 15 Pro",
    lens: "iPhone 15 Pro back triple camera 6.765mm f/1.78",
    focal_length: "24 mm",
    aperture: "f/1.8",
    exposure: "1/120 s",
    iso: 100.4,
    gps: [22.3, 114.1],
    serialNumber: "SECRET",
  });
  assert.deepEqual(clean, {
    make: "Apple",
    model: "iPhone 15 Pro",
    lens: "iPhone 15 Pro back triple camera 6.765mm f/1.78",
    focal_length: "24 mm",
    aperture: "f/1.8",
    exposure: "1/120 s",
    iso: 100,
  });
  assert.equal(sanitizeCameraMetadata({ unknown: "x" }), null);
  assert.equal(parseCameraMetadataJson("not-json"), null);
});

test("formatCameraSummary deduplicates repeated make prefix and formats EXIF values", () => {
  assert.deepEqual(
    formatCameraSummary({
      make: "FUJIFILM",
      model: "FUJIFILM X100V",
      focal_length: formatFocalLength(23.1),
      aperture: formatAperture(2.0),
      exposure: formatExposure(1 / 250),
      iso: 400,
    }),
    ["FUJIFILM X100V", "23 mm", "f/2", "1/250 s", "ISO 400"],
  );
  assert.equal(formatExposure(2.5), "2.5 s");
});

test("countryFromCityKey resolves Traditional Chinese country names and omits city-states", () => {
  assert.equal(countryFromCityKey("TW:Taipei"), "台灣");
  assert.equal(countryFromCityKey("JP:Tokyo"), "日本");
  assert.equal(countryFromCityKey("MY:Kuala Lumpur"), "馬來西亞");
  assert.equal(countryFromCityKey("HK"), null);
  assert.equal(countryFromCityKey("MO"), null);
  assert.equal(countryFromCityKey("SG:Singapore"), null);
  assert.equal(countryFromCityKey(""), null);
});
