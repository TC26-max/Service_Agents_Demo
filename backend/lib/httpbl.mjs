// lib/httpbl.mjs: an optional second opinion about an address, from Project Honey Pot. It is off unless HTTPBL_KEY is set.
//
// The lookup is a DNS query (https://www.projecthoneypot.org/httpbl_api.php): <key>.<address backwards>.dnsbl.httpbl.org
// answers 127.<days since seen>.<threat>.<type>, or nothing for an address it doesn't know. Type 0 is a search engine.
// An address with a recent, high score gets a smaller allowance. Nobody is ever turned away because of this alone.
import dns from "node:dns";

const known = new Map();
const KEEP_MS = 60 * 60 * 1000;
const MAX_KNOWN = 5000;
const enabled = (key) => typeof key === "string" && /^[a-z]{12}$/.test(key);

async function lookUp(ip, key) {
  const name = `${key}.${ip.split(".").reverse().join(".")}.dnsbl.httpbl.org`;
  const late = new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 400));
  const [record] = await Promise.race([dns.promises.resolve4(name), late]);
  const [first, days, threat, type] = record.split(".").map(Number);
  return { suspicious: first === 127 && type !== 0 && threat >= 25 && days <= 30 };
}

export async function reputation(ip, key = process.env.HTTPBL_KEY, now = Date.now()) {
  if (!enabled(key) || !/^(?:\d{1,3}\.){3}\d{1,3}$/.test(String(ip))) return { suspicious: false };
  const before = known.get(ip);
  if (before && now - before.at < KEEP_MS) return before.result;
  let result = { suspicious: false };
  try {
    result = await lookUp(ip, key);
  } catch (e) {
    if (e.code !== "ENOTFOUND" && e.code !== "ENODATA") return result; // it didn't answer, so ask again next time
  }
  if (known.size >= MAX_KNOWN) known.clear();
  known.set(ip, { at: now, result });
  return result;
}
