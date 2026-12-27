import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/** The same "@/" shortcut as tsconfig.json, so a test can load a route. */
export default defineConfig({
  resolve: { alias: [{ find: /^@\//, replacement: fileURLToPath(new URL("./", import.meta.url)) }] },
});
