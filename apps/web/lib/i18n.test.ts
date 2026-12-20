import assert from "node:assert/strict";
import test from "node:test";
import {
  cityLabel,
  htmlLang,
  localeFromPathname,
  localeHref,
  localizedName,
  parseLocale,
  placeLabel,
  stripLocalePrefix,
  switchLocaleHref,
  t,
} from "./i18n.ts";

test("parseLocale treats only en as English and defaults to zh-Hant", () => {
  assert.equal(parseLocale(undefined), "zh-Hant");
  assert.equal(parseLocale(null), "zh-Hant");
  assert.equal(parseLocale("zh-Hant"), "zh-Hant");
  assert.equal(parseLocale("en"), "en");
  assert.equal(parseLocale("EN"), "zh-Hant");
});

test("localeHref keeps Chinese URLs unchanged and prefixes English paths with /en", () => {
  assert.equal(localeHref("/", "zh-Hant"), "/");
  assert.equal(localeHref("/photos/abc", "zh-Hant"), "/photos/abc");
  assert.equal(localeHref("/", "en"), "/en");
  assert.equal(localeHref("/?sort=recent", "en"), "/en?sort=recent");
  assert.equal(localeHref("/glyphs/%E9%BE%8D?after=12", "en"), "/en/glyphs/%E9%BE%8D?after=12");
});

test("switchLocaleHref toggles /en while preserving the current path and query", () => {
  assert.equal(switchLocaleHref("/cities/HK", "?after=x", "en"), "/en/cities/HK?after=x");
  assert.equal(switchLocaleHref("/en/cities/HK", "?after=x", "zh-Hant"), "/cities/HK?after=x");
  assert.equal(switchLocaleHref("/en", "?sort=recent", "zh-Hant"), "/?sort=recent");
  assert.equal(switchLocaleHref("/map", "", "en", "#11.2/22.36/114.13"), "/en/map#11.2/22.36/114.13");
});

test("locale path helpers treat only /en as the English prefix", () => {
  assert.equal(localeFromPathname("/en"), "en");
  assert.equal(localeFromPathname("/en/cities"), "en");
  assert.equal(localeFromPathname("/enterprise"), "zh-Hant");
  assert.equal(stripLocalePrefix("/en/photos/abc"), "/photos/abc");
  assert.equal(stripLocalePrefix("/en"), "/");
});

test("t returns Traditional Chinese by default and English UI copy", () => {
  assert.equal(t("zh-Hant", "nav.gallery"), "圖庫");
  assert.equal(t("en", "nav.gallery"), "Gallery");
  assert.equal(t("en", "nav.collect"), "Collect");
  assert.equal(t("zh-Hant", "nav.menu"), "選單");
  assert.equal(t("en", "nav.menu"), "Menu");
  assert.equal(t("zh-Hant", "nav.closeMenu"), "關閉選單");
  assert.equal(t("en", "nav.closeMenu"), "Close menu");
  assert.equal(htmlLang("zh-Hant"), "zh-Hant");
  assert.equal(htmlLang("en"), "en");
});

test("localizedName prefers the matching bilingual column", () => {
  assert.equal(localizedName({ name_zh: "霓虹燈", name_en: "Neon glass tubes" }, "zh-Hant"), "霓虹燈");
  assert.equal(localizedName({ name_zh: "霓虹燈", name_en: "Neon glass tubes" }, "en"), "Neon glass tubes");
  assert.equal(localizedName({ name_zh: "霓虹燈", name_en: "" }, "en"), "霓虹燈");
});

test("cityLabel uses city_key English names and placeLabel localizes country", () => {
  assert.equal(cityLabel("HK", "香港", "zh-Hant"), "香港");
  assert.equal(cityLabel("HK", "香港", "en"), "Hong Kong");
  assert.equal(cityLabel("TW:Taipei", "臺北", "en"), "Taipei");
  assert.equal(cityLabel("CN:Suzhou:Jiangsu", "蘇州", "en"), "Suzhou");
  assert.equal(placeLabel("臺北", "TW:Taipei", "台灣", "en"), "Taipei, Taiwan");
  assert.equal(placeLabel("臺北", "TW:Taipei", "台灣", "zh-Hant"), "臺北, 台灣");
});
