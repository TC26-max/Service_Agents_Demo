// lib/limits.mjs: the fair-use limits. Each server instance keeps its own counts, and Vercel's firewall sits in front
// with a limit of its own.
//
// Three limits, checked in this order: one visitor in a short window, one visitor in a day, and everyone in a day. Only
// accepted requests count. An earlier version counted the refused ones too, so a single script could use up the day for
// every other visitor (N-01).
const DAY = 24 * 60 * 60 * 1000;
const MAX_VISITORS = 5000; // so the lists can't grow for ever

export function makeLimiter({ name, windowMs, perIp, perIpDay, perDay }) {
  const recent = new Map();
  const daily = new Map();
  let day = { start: Date.now(), count: 0, warned: 0 };

  // Warns once at 80 percent of the day and once at the end of it. The lines show up in Vercel's logs.
  function warn() {
    const level = day.count >= perDay ? 2 : day.count >= Math.ceil(perDay * 0.8) ? 1 : 0;
    if (level <= day.warned) return;
    day.warned = level;
    console.warn(
      `[nimbus] ${name}: ${level === 2 ? "the day's requests are used up" : "80% of the day's requests are used"} (${day.count} of ${perDay})`,
    );
  }

  function check(ip, now = Date.now()) {
    if (now - day.start > DAY) {
      day = { start: now, count: 0, warned: 0 };
      daily.clear();
    }
    const last = recent.get(ip);
    const open = last && now - last.since <= windowMs ? last : { since: now, count: 0 };
    const today = daily.get(ip) || 0;
    if (open.count >= perIp) return { ok: false, reason: "ip" };
    if (today >= perIpDay) return { ok: false, reason: "ip-day" };
    if (day.count >= perDay) return { ok: false, reason: "day" };

    for (const list of [recent, daily]) if (list.size >= MAX_VISITORS && !list.has(ip)) list.clear();
    recent.set(ip, { since: open.since, count: open.count + 1 });
    daily.set(ip, today + 1);
    day.count++;
    warn();
    return { ok: true };
  }
  return { check };
}
