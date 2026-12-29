// lib/files.mjs: reads a file that ships with the functions. vercel.json lists these files under includeFiles, because
// the bundler cannot see a path that is put together at run time.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

export function readShipped(name) {
  for (const root of [HERE, process.cwd()]) {
    const file = path.join(root, name);
    if (fs.existsSync(file)) return fs.readFileSync(file, "utf8");
  }
  throw new Error(name + " is missing from the deployment");
}
