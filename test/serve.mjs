#!/usr/bin/env node
// test/serve.mjs: the site on this computer, with a stand-in for the AI.  npm start, then http://localhost:8820
import { startHarness } from "./lib.mjs";

const { base } = await startHarness({ port: Number(process.env.PORT || 8820) });
console.log(`Nimbus is at ${base} (the AI's answers are scripted; see test/lib.mjs)`);
