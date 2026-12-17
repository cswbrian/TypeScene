import assert from "node:assert/strict";
import { test } from "node:test";
import { buildMediaUrl } from "./media.ts";

test("buildMediaUrl defaults to /api/media proxy when baseUrl is unset or blank", () => {
  assert.equal(buildMediaUrl("photos/abc123/crops/0.png"), "/api/media/photos/abc123/crops/0.png");
  assert.equal(buildMediaUrl("photos/abc123/original.jpg", ""), "/api/media/photos/abc123/original.jpg");
  assert.equal(buildMediaUrl("photos/abc123/thumb.jpg", "   "), "/api/media/photos/abc123/thumb.jpg");
});

test("buildMediaUrl uses configured R2 custom domain and strips trailing slashes", () => {
  assert.equal(
    buildMediaUrl("photos/abc123/crops/0.png", "https://media.typescene.monsoonclub.co"),
    "https://media.typescene.monsoonclub.co/photos/abc123/crops/0.png",
  );
  assert.equal(
    buildMediaUrl("photos/abc123/crops/0.png", "https://media.typescene.monsoonclub.co///"),
    "https://media.typescene.monsoonclub.co/photos/abc123/crops/0.png",
  );
});

test("buildMediaUrl encodes special characters per path segment", () => {
  assert.equal(
    buildMediaUrl("photos/a b/龍.png", "https://media.typescene.monsoonclub.co"),
    "https://media.typescene.monsoonclub.co/photos/a%20b/%E9%BE%8D.png",
  );
});
