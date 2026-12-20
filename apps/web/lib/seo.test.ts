import assert from "node:assert/strict";
import test from "node:test";
import { seoAlternates } from "./seo.ts";

test("seoAlternates sets a locale canonical and hreflang pair", () => {
  assert.deepEqual(seoAlternates("/cities", "zh-Hant"), {
    canonical: "https://typescene.monsoonclub.co/cities",
    languages: {
      "zh-Hant": "https://typescene.monsoonclub.co/cities",
      en: "https://typescene.monsoonclub.co/en/cities",
      "x-default": "https://typescene.monsoonclub.co/cities",
    },
  });
  assert.equal(seoAlternates("/", "en").canonical, "https://typescene.monsoonclub.co/en");
});
