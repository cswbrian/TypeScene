import { register } from "node:module";
import { pathToFileURL } from "node:url";

register("./node-test-loader.mjs", pathToFileURL("./scripts/node-test-hooks.mjs"));
