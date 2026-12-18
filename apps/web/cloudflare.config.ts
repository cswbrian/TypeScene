import { bindings, defineConfig, defineWorker } from "cf/config";

/** Production D1 UUID for `typescene` (also used for `--local` migrations). */
export const TYPESCENE_D1_ID = "9ced668d-b870-4abd-8f5b-bbb0813569ab";

export default defineConfig({
  worker: defineWorker({
    name: "typescene",
    entrypoint: "./worker.ts",
    compatibilityDate: "2026-11-26",
    compatibilityFlags: ["nodejs_compat"],
    observability: {
      enabled: true,
      logs: { enabled: true, headSamplingRate: 0.1 },
      traces: { enabled: true, headSamplingRate: 0.01 },
    },
    domains: ["typescene.monsoonclub.co"],
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*", "!/favicon.ico"],
    },
    env: {
      ASSETS: bindings.assets(),
      DB: bindings.d1({ name: "typescene", id: TYPESCENE_D1_ID }),
      IMAGES: bindings.r2({ name: "typescene-images" }),
      APP_ORIGIN: bindings.text("https://typescene.monsoonclub.co"),
      MEDIA_BASE_URL: bindings.text("https://media.typescene.monsoonclub.co"),
      OPENROUTER_API_KEY: bindings.secret(),
      GOOGLE_CLIENT_ID: bindings.secret(),
      GOOGLE_CLIENT_SECRET: bindings.secret(),
      CF_VERSION_METADATA: bindings.versionMetadata(),
    },
  }),
});
