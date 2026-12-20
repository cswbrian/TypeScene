import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_VISION_MODEL,
  detectCharacters,
  isJpegBytes,
  readBoundedBody,
  resolveVisionModel,
} from "./vision.ts";

test("readBoundedBody returns bytes within cap and null when exceeded", async () => {
  const small = new Request("http://localhost/test", { method: "POST", body: new Uint8Array([0xff, 0xd8, 1, 2]) });
  const bytes = await readBoundedBody(small, 10);
  assert.ok(bytes);
  assert.equal(bytes.length, 4);
  assert.equal(isJpegBytes(bytes), true);

  const tooBig = new Request("http://localhost/test", { method: "POST", body: new Uint8Array(11) });
  assert.equal(await readBoundedBody(tooBig, 10), null);
  assert.equal(isJpegBytes(new Uint8Array([0x89, 0x50])), false);
});

test("detectCharacters upgrades deprecated model slug and parses character boxes", async () => {
  assert.equal(resolveVisionModel("google/gemini-2.5-flash"), DEFAULT_VISION_MODEL);
  const calledModels: string[] = [];
  const mockFetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    calledModels.push(body.model);
    return Response.json({
      choices: [{
        message: {
          content: JSON.stringify({
            category_slugs: ["shop-signs", "neon", "unknown"],
            items: [{ text: "星", font_type: "beiwei", weight: 0.9, box_2d: [100, 200, 900, 800] }],
          }),
        },
      }],
    });
  }) as typeof fetch;

  const result = await detectCharacters({
    jpeg: new Uint8Array([0xff, 0xd8, 0xff]),
    apiKey: "test-key",
    model: "google/gemini-2.5-flash",
    fetchImpl: mockFetch,
  });
  assert.deepEqual(calledModels, [DEFAULT_VISION_MODEL]);
  assert.deepEqual(result.category_slugs, ["shop-signs", "neon"]);
  assert.equal(result.category_slug, "shop-signs");
  assert.equal(result.boxes.length, 1);
  assert.equal(result.boxes[0].text, "星");
  assert.equal(result.boxes[0].font_type, "beiwei");
});

test("detectCharacters keeps router-engrave as a craft category", async () => {
  const mockFetch = (async () =>
    Response.json({
      choices: [{
        message: {
          content: JSON.stringify({
            category_slugs: ["architecture", "router-engrave"],
            items: [{ text: "緊", font_type: "heiti", weight: 0.9, box_2d: [100, 200, 300, 400] }],
          }),
        },
      }],
    })) as typeof fetch;

  const result = await detectCharacters({
    jpeg: new Uint8Array([0xff, 0xd8]),
    apiKey: "test-key",
    fetchImpl: mockFetch,
  });
  assert.deepEqual(result.category_slugs, ["architecture", "router-engrave"]);
});

test("detectCharacters retries the primary model once and never calls Qwen", async () => {
  const calledModels: string[] = [];
  const mockFetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    calledModels.push(body.model);
    if (calledModels.length === 1) {
      return new Response("geo-blocked", { status: 403 });
    }
    return Response.json({
      choices: [{
        message: {
          content: JSON.stringify({
            category_slug: "invalid-category",
            items: [{ text: "龍", weight: 0.8, box_2d: [10, 20, 300, 400] }],
          }),
        },
      }],
    });
  }) as typeof fetch;

  const result = await detectCharacters({
    jpeg: new Uint8Array([0xff, 0xd8]),
    apiKey: "test-key",
    fetchImpl: mockFetch,
  });
  assert.deepEqual(calledModels, [DEFAULT_VISION_MODEL, DEFAULT_VISION_MODEL]);
  assert.equal(result.category_slug, "");
  assert.equal(result.boxes[0].text, "龍");
});

test("OpenRouter errors keep a short response body for logs", async () => {
  const calledModels: string[] = [];
  const mockFetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    calledModels.push(JSON.parse(String(init?.body)).model);
    return new Response('{"error":{"message":"This model is not available in your region."}}', { status: 403 });
  }) as typeof fetch;
  await assert.rejects(
    () => detectCharacters({
      jpeg: new Uint8Array([0xff, 0xd8]),
      apiKey: "test-key",
      fetchImpl: mockFetch,
    }),
    /OpenRouter returned 403.*not available in your region/,
  );
  assert.deepEqual(calledModels, [DEFAULT_VISION_MODEL, DEFAULT_VISION_MODEL]);
});
