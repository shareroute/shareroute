import { readFileSync } from "node:fs";
import { join } from "node:path";

// Source shown to developers is the file the repo compiles and tests. Server only.
export const libSource = (name: string) => readFileSync(join(process.cwd(), "src", "lib", name), "utf8");
export const contractSource = (name: string) => readFileSync(join(process.cwd(), "data", name), "utf8");
export const keeperSource = () => readFileSync(join(process.cwd(), "keeper", "fill.mjs"), "utf8");
