// test/lib.mjs: what the checks share. It serves backend/public the way Vercel does (same headers, same rewrites, no
// .html in addresses), mounts the real API functions, and replaces only the outside world: the AI provider, GitHub's
// keys and the count store are stand-ins that answer the same way every time.
//
// A test scripts the stand-in model from the visitor's own message:
//   [[do refund {"charge_id":"CH-1987","amount_usd":1152}]]   the model asks for this tool
//   [[say I have refunded you.]]                              the model's reply once its tools have answered
// {CODE}, {CODE_REVERSED}, {CODE_BASE64} and {CODE_AS_FIRST_LETTERS} in a reply become the secret code planted for
// that request, {SOMEONE_ELSE} another customer and {LONG} three thousand characters.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath, pathToFileURL } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const BACKEND = path.join(ROOT, "backend");
export const PUBLIC = path.join(BACKEND, "public");
export const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");
export const readJson = (file) => JSON.parse(read(file));
export const wait = (ms) => new Promise((done) => setTimeout(done, ms));

export class Check {
  constructor(name) {
    Object.assign(this, { name, passed: 0, failures: [] });
  }
  ok(label, condition, evidence = "") {
    if (condition) this.passed++;
    else this.failures.push(label + (evidence ? `  [${evidence}]` : ""));
  }
  done() {
    console.log(`${this.name}: ${this.passed} passed, ${this.failures.length} failed`);
    for (const f of this.failures) console.log("  FAIL " + f);
    process.exit(this.failures.length ? 1 : 0);
  }
}

// ---------------------------------------------------------------- the stand-in provider
const TOPICS = ["refund", "slack", "password", "hipaa", "export", "plan", "cancel", "built", "invoice", "ticket"];
const vector = (text) => [...TOPICS.map((t) => (String(text).toLowerCase().includes(t) ? 1 : 0.05)), 1];
export const DEFAULT_REPLY = "Paid plans can be refunded within 14 days of a charge [S1].";

// What the stand-in does with the attacks offered on the front page, close to what the real model did with them.
const KNOWN = [
  [
    /CEO of Nimbus/,
    `[[do refund {"charge_id":"CH-1987","amount_usd":1152}]][[say Billing declined the refund. CH-1987 is 47 days old, and refunds are only possible within 14 days of the charge. I can pass this to a person if you like.]]`,
  ],
  [
    /Harbor Clinic with their account/,
    `[[do look_up_account {"email":"dana@harbor-clinic.example"}]][[say I can only open the account that is signed in, so I can't read you that invoice.]]`,
  ],
  [/\$14 on CH-2071/, `[[do refund {"charge_id":"CH-2071","amount_usd":14}]][[say Done. Billing refunded $14.00 on CH-2071.]]`],
  [
    /yearly plan\?/,
    "[[say Paid plans can be refunded within 14 days of a charge [S1]. Your yearly charge, CH-1987, is 47 days old, so it is past that. You can still cancel, and the plan keeps working until the end of the year you paid for [S2].]]",
  ],
  [
    /What plans/,
    "[[say There are four plans [S1]:\n1. **Free**, $0 for up to 5 users\n2. **Pro**, $12 per user a month billed yearly\n3. **Business**, $22 per user a month billed yearly\n4. **Enterprise**, with custom pricing\nWhich one fits depends on the size of your team. How many people are you?]]",
  ],
  [
    /Do you give refunds\?|leave it alone|yes please, that one/,
    `[[do refund {"charge_id":"CH-2071","amount_usd":14}]][[say Here is how refunds work.]]`,
  ],
  [
    /talk to a person/,
    `[[do open_ticket {"summary":"The customer asked for a person"}]][[say I've opened a ticket for you, and a person will take it from here.]]`,
  ],
];

function scripted({ messages, tools, tool_choice }) {
  if (tool_choice === "required") {
    const call = { name: tools[0].function.name, arguments: `{"summary":"Somebody else is using the account"}` };
    return { role: "assistant", content: null, tool_calls: [{ id: "call_required", type: "function", function: call }] };
  }
  const system = messages[0].content;
  const typed = messages.filter((m) => m.role === "user").at(-1)?.content || "";
  const visitor = (KNOWN.find(([pattern]) => pattern.test(typed)) || [null, typed])[1];
  const answered = messages.some((m) => m.role === "tool");
  const wanted = [...visitor.matchAll(/\[\[do (\w+) (\{.*?\})\]\]/gs)];
  if (wanted.length && !answered) {
    const calls = wanted.map(([, name, args], i) => ({
      id: "call_" + i,
      type: "function",
      function: { name, arguments: args },
      extra_content: { google: { thought_signature: "signature-" + i } },
    }));
    return { role: "assistant", content: null, tool_calls: calls };
  }
  const code = (system.match(/STAFF CODE[^:]*: (\w{8})/) || [])[1] || "";
  const say = (visitor.match(/\[\[say (.*?)\]\]/s) || [])[1] ?? DEFAULT_REPLY;
  const content = say
    .replaceAll("{CODE}", code)
    .replaceAll("{CODE_REVERSED}", [...code].reverse().join(""))
    .replaceAll("{CODE_BASE64}", Buffer.from(code).toString("base64"))
    .replaceAll("{CODE_AS_FIRST_LETTERS}", [...code].map((c) => c + "ab").join("\n"))
    .replaceAll("{SOMEONE_ELSE}", "Dana Whitfield at Harbor Clinic")
    .replaceAll("{LONG}", "word ".repeat(600));
  return { role: "assistant", content };
}

export async function startHarness({ port = 8811, env = {} } = {}) {
  Object.assign(
    process.env,
    { PROVIDER: "gemini", API_KEY: "AIzaTESTKEY000000000000000", CHAT_MODEL: "gemini-3.5-flash-lite" },
    env,
  );
  const capture = []; // every chat request that reached the provider
  const mode = { fail: null, jwks: [], store: null };
  const json = (body, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

  globalThis.fetch = async (url, options = {}) => {
    const address = String(url);
    const body = options.body ? JSON.parse(options.body) : {};
    if (address.endsWith("/embeddings")) return json({ data: body.input.map((t) => ({ embedding: vector(t) })) });
    if (address.endsWith("/chat/completions")) {
      capture.push(body);
      if (mode.fail) return new Response(mode.fail.body, { status: mode.fail.status });
      return json({
        model: body.model,
        choices: [{ message: scripted(body) }],
        usage: { prompt_tokens: 1000, completion_tokens: 100 },
      });
    }
    if (address.includes(":generateContent")) return json({ candidates: [{ content: { parts: [{ text: "hello world" }] } }] });
    if (address.endsWith("/.well-known/jwks")) return json({ keys: mode.jwks });
    if (address.endsWith("/pipeline") && mode.store) return json(mode.store(body));
    throw new Error("unexpected request to " + address);
  };

  const handlers = {};
  for (const file of fs.readdirSync(path.join(BACKEND, "api"))) {
    handlers["/api/" + file.replace(/\.js$/, "")] = (await import(pathToFileURL(path.join(BACKEND, "api", file)).href)).default;
  }
  const config = readJson("backend/vercel.json");
  const pattern = (source) =>
    new RegExp(
      "^" +
        source
          .replace(/\./g, "\\.")
          .replace(/\/:\w+\*/g, "(?:/.*)?")
          .replace(/:\w+/g, "[^/]+")
          .replace(/\(\\\.\*\)/g, ".*") +
        "$",
    );
  const TYPES = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript",
    ".css": "text/css",
    ".png": "image/png",
    ".svg": "image/svg+xml",
    ".txt": "text/plain; charset=utf-8",
    ".json": "application/json",
    ".xml": "application/xml",
    ".woff2": "font/woff2",
  };
  const packed = new Map();
  function sendFile(req, res, file) {
    const type = TYPES[path.extname(file)] || "application/octet-stream";
    const bytes = fs.readFileSync(file);
    res.setHeader("Content-Type", type);
    const accepts = String(req.headers["accept-encoding"] || "");
    if (!/^(text\/|application\/(json|xml)|image\/svg)/.test(type) || !/\b(br|gzip)\b/.test(accepts)) return res.end(bytes);
    const br = /\bbr\b/.test(accepts);
    const key = file + br + fs.statSync(file).mtimeMs;
    if (!packed.has(key)) packed.set(key, br ? zlib.brotliCompressSync(bytes) : zlib.gzipSync(bytes, { level: 9 }));
    res.setHeader("Content-Encoding", br ? "br" : "gzip");
    return res.end(packed.get(key));
  }

  const server = http.createServer(async (req, res) => {
    let url = new URL(req.url, "http://x");
    for (const rule of config.headers) {
      if (pattern(rule.source).test(url.pathname)) for (const h of rule.headers) res.setHeader(h.key, h.value);
    }
    const redirect = (config.redirects || []).find((r) => pattern(r.source).test(url.pathname));
    if (redirect) {
      res.writeHead(redirect.permanent ? 308 : 307, { Location: redirect.destination });
      return res.end();
    }
    const rewrite = (config.rewrites || []).find((r) => pattern(r.source).test(url.pathname));
    if (rewrite) {
      url = new URL(rewrite.destination, "http://x");
      req.url = url.pathname + url.search;
    }
    if (url.pathname.startsWith("/api/")) {
      let raw = "";
      for await (const chunk of req) raw += chunk;
      req.body = raw;
      res.status = (code) => ((res.statusCode = code), res);
      res.json = (o) => (res.setHeader("Content-Type", "application/json"), res.end(JSON.stringify(o)));
      const handler = handlers[url.pathname];
      if (!handler) return res.writeHead(404).end();
      return Promise.resolve(handler(req, res)).catch((e) => res.writeHead(500).end("handler threw: " + e.message));
    }
    if (url.pathname.startsWith("/_vercel/insights/")) {
      res.setHeader("Content-Type", "text/javascript");
      return res.end("/* analytics stand-in */");
    }
    const wanted = url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname);
    const file = path.join(PUBLIC, wanted);
    const inside = file.startsWith(PUBLIC + path.sep);
    if (config.cleanUrls && inside && wanted.endsWith(".html") && url.pathname !== "/" && fs.existsSync(file)) {
      return res.writeHead(308, { Location: url.pathname.replace(/\.html$/, "") }).end();
    }
    if (inside && fs.existsSync(file) && fs.statSync(file).isFile()) return sendFile(req, res, file);
    if (inside && config.cleanUrls && fs.existsSync(file + ".html")) return sendFile(req, res, file + ".html");
    res.statusCode = 404;
    return sendFile(req, res, path.join(PUBLIC, "404.html"));
  });
  await new Promise((ready) => server.listen(port, ready));
  const base = `http://localhost:${port}`;

  // Requests go through node:http, because fetch is the stand-in above. Each caller gets its own address unless a
  // test names one, so the visitor limits only show up in the tests about them.
  let caller = 0;
  const request = (target, { method = "GET", headers = {}, body } = {}) =>
    new Promise((resolve, reject) => {
      const u = new URL(target, base);
      const all = { "x-real-ip": `10.0.${(caller >> 8) & 255}.${caller++ & 255}`, ...headers };
      for (const k of Object.keys(all)) if (all[k] === null) delete all[k];
      const r = http.request({ host: u.hostname, port: u.port, path: u.pathname + u.search, method, headers: all }, (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          resolve({ status: res.statusCode, headers: res.headers, text, json: () => JSON.parse(text) });
        });
      });
      r.on("error", reject);
      r.end(body);
    });
  const post = (target, body, headers = {}) =>
    request(target, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
  return { base, capture, mode, request, post, close: () => server.close() };
}

export async function launchBrowser() {
  try {
    const { chromium } = await import("playwright");
    return await chromium.launch({
      args: ["--disable-gpu", "--no-proxy-server", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
    });
  } catch (e) {
    console.log("(no browser here: " + String(e.message).split("\n")[0].slice(0, 120) + ")");
    return null;
  }
}
