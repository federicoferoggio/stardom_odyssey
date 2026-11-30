// Reads every data file (paths from js/core/data.js) for the Node scripts.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DATA_FILES } from "../js/core/data.js";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// Throws on the first missing or malformed file, naming it.
export function readAllData() {
  return Object.fromEntries(
    Object.entries(DATA_FILES).map(([key, file]) => {
      try {
        return [key, JSON.parse(fs.readFileSync(path.join(ROOT, file), "utf8"))];
      } catch (error) {
        throw new Error(`${file}: ${error.message}`);
      }
    }),
  );
}
