// Counts visits without knowing who anyone is. The browser holds a cookie with the day and hour of its last visit.
// From that we can tell if this is a new fan, or one who was here last week, and add one to the totals.
// The cookie is read and forgotten: no code, name or internet address is kept.
// The kind of device and the rough place each add one to a total too, never together. See _crowd.js.
// A song that has played for half a minute adds one to that song's total for the day, in the same way.
// Set here and not by the page, because Safari clears what a page saves after seven days away.
const { db, ready, scramble } = require("./_db.js");
const { DAY, ukDay, weekStart, name } = require("./_week.js");
const { device, place } = require("./_crowd.js");
const { HOUR, FAR, hourNow } = require("./_totals.js");
const songs = new Set(require("./_videos.js").CHANNEL.map(v => v.id));
const COOKIE = "nxtup_seen";
const keep = (value, days) => `${COOKIE}=${value}; Max-Age=${days * 86400}; Path=/api/visit; HttpOnly; Secure; SameSite=Lax`;

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!process.env.POSTGRES_URL) return res.status(503).json({ error: "Not connected yet" });
  const [, seen, hourSeen] = String(req.headers.cookie || "").match(/(?:^|;\s*)nxtup_seen=(no|\d{4}-\d\d-\d\d)(?:\.(\d{6}))?(?:;|$)/) || [];
  if (req.method === "GET") return res.status(200).json({ counting: seen !== "no" });
  if (req.method !== "POST") return res.status(405).json({ error: "Use GET or POST" });
  let body; try { body = req.body; } catch {}
  // Someone signed in says it for their profile too, so it holds on all their devices. See api/numbers.js.
  if (typeof body?.count === "boolean" && /^[0-9a-f-]{36}$/.test(body.voter)) {
    try {
      await ready();
      await db().query(body.count ? "delete from nxtup.quiet where voter = $1" : "insert into nxtup.quiet (voter) values ($1) on conflict do nothing", [scramble(body.voter)]);
    } catch (e) {
      console.error("Counting failed:", e.code || e.name);
      return res.status(502).json({ error: "That did not work" });
    }
  }
  if (body?.count === false) {
    res.setHeader("Set-Cookie", keep("no", 365));
    return res.status(200).json({ counting: false });
  }
  if (body?.count === true) {
    if (seen === "no") res.setHeader("Set-Cookie", keep("", 0));
    return res.status(200).json({ counting: true });
  }
  if (seen === "no") return res.status(200).json({ counting: false });
  // Only our own page counts, not other sites or programs that say where they come from.
  if (!["same-origin", undefined].includes(req.headers["sec-fetch-site"])) return res.status(403).json({ error: "Not allowed" });
  const today = ukDay();
  if (body?.watched !== undefined) {
    if (!songs.has(body.watched)) return res.status(400).json({ error: "Not one of our songs" });
    try {
      await ready();
      await db().query(`insert into nxtup.watches as w (day, song, times) values ($1, $2, 1)
        on conflict (day, song) do update set times = w.times + 1`, [today, body.watched]);
      return res.status(200).json({ counting: true });
    } catch (e) {
      console.error("Counting failed:", e.code || e.name);
      return res.status(502).json({ error: "That did not work" });
    }
  }
  // The hour is a plain number: how many hours since 1970.
  const hour = hourNow();
  if (seen === today && +hourSeen === hour) return res.status(200).json({ counting: true });
  try {
    await ready();
    const gap = hourSeen ? Math.min(FAR, Math.max(1, hour - hourSeen)) : FAR;
    await db().query("insert into nxtup.hours as h (at, gap, n) values ($1, $2, 1) on conflict (at, gap) do update set n = h.n + 1", [new Date(hour * HOUR), gap]);
    res.setHeader("Set-Cookie", keep(`${today}.${hour}`, 60));
    if (seen === today) return res.status(200).json({ counting: true });
    const week = name(weekStart()), before = name(new Date(weekStart() - 7 * DAY));
    const fresh = !seen || seen < week, back = !!seen && seen >= before && seen < week;
    const month = today.slice(0, 8) + "01", last = name(new Date(new Date(month) - DAY)).slice(0, 8) + "01";
    const freshMonth = !seen || seen < month, monthBack = !!seen && seen >= last && seen < month;
    await db().query(`insert into nxtup.visits as v (day, visits, fans, new, back, months, month_back) values ($1, 1, $2, $3, $4, $5, $6)
      on conflict (day) do update set visits = v.visits + 1, fans = v.fans + excluded.fans, new = v.new + excluded.new, back = v.back + excluded.back,
        months = v.months + excluded.months, month_back = v.month_back + excluded.month_back`,
      [today, +fresh, +!seen, +back, +freshMonth, +monthBack]);
    await db().query(`insert into nxtup.crowd as c (day, kind, name, day_n, week_n, month_n) values ($1, 'device', $2, 1, $4, $5), ($1, 'place', $3, 1, $4, $5)
      on conflict (day, kind, name) do update set day_n = c.day_n + 1, week_n = c.week_n + excluded.week_n, month_n = c.month_n + excluded.month_n`,
      [today, device(req.headers["user-agent"]), place(req.headers), +fresh, +freshMonth]);
    res.status(200).json({ counting: true });
  } catch (e) {
    console.error("Counting failed:", e.code || e.name);
    res.status(502).json({ error: "That did not work" });
  }
};
