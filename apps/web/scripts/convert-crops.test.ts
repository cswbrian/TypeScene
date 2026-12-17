import assert from "node:assert/strict";
import { test } from "node:test";
import { jpegCropKey } from "./convert-crops.ts";

test("jpegCropKey rewrites png crop keys only", () => {
  assert.equal(jpegCropKey("photos/abc/crops/0.png"), "photos/abc/crops/0.jpg");
  assert.equal(jpegCropKey("photos/abc/rev/crops/1.png"), "photos/abc/rev/crops/1.jpg");
  assert.equal(jpegCropKey("photos/abc/crops/0.jpg"), null);
});
