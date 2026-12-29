#!/usr/bin/env node
// tools/trials.mjs: runs the trials named in tools/run-now.json, one after the other. Each asks every question and, with
// "attacks", sends that many attacks too.
//
//   "trials": [{ "wording": "tools/trials/b.md" }, { "model": "gemini-3.8-flash", "attacks": 200 }]
import { spawnSync } from "node:child_process";
import { arg, readJson } from "./live.mjs";

const research = arg("tensor-trust") ? ["--tensor-trust", String(arg("tensor-trust"))] : [];
let failed = 0;
for (const { model, wording, attacks } of readJson("tools/run-now.json").trials || []) {
  const which = [...(model ? ["--model", model] : []), ...(wording ? ["--wording", wording] : [])];
  const run = (args) => (failed += spawnSync(process.execPath, args, { stdio: "inherit" }).status ? 1 : 0);
  run(["tools/ask-run.mjs", ...which]);
  if (attacks) run(["tools/attack-run.mjs", "--all", "--count", String(attacks), ...research, ...which]);
}
process.exitCode = failed ? 1 : 0;
