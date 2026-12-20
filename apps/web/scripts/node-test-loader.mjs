import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

export async function resolve(specifier, context, next) {
  if (specifier === "cloudflare:workers") {
    return { url: pathToFileURL(join(root, "scripts/cloudflare-workers-stub.mjs")).href, shortCircuit: true };
  }
  if (specifier.startsWith("@/")) {
    const base = join(root, specifier.slice(2));
    for (const ext of ["", ".ts", ".tsx", ".js"]) {
      const file = base + ext;
      if (existsSync(file)) return { url: pathToFileURL(file).href, shortCircuit: true };
    }
  }
  return next(specifier, context);
}
