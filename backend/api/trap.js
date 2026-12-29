// A honeypot. vercel.json sends a few addresses that only scanners ask for (/wp-login.php, /.env, /xmlrpc.php,
// /phpmyadmin, /wp-admin) here. It answers exactly like any missing page and logs one line with the kind of address
// and nothing else: no IP, no headers, no body. The number of those lines is the signal.
import { readShipped } from "../lib/files.mjs";

const PAGE = readShipped("public/404.html");
const KINDS = new Set(["wp-login", "wp-admin", "xmlrpc", "env", "phpmyadmin"]);

export default function handler(req, res) {
  const from = new URL(req.url, "http://x").searchParams.get("from");
  console.log("[nimbus] trap " + JSON.stringify({ from: KINDS.has(from) ? from : "other" }));
  res.statusCode = 404;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(req.method === "HEAD" ? "" : PAGE);
}
