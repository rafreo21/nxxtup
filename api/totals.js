// The numbers without the people, for Claude to read when the person who runs Nxxtup asks. Visitors, sign-ups, votes and
// joins, by hour and by day. It never holds a name, an email or anything else about one fan, and it opens nothing else.
// The key is made and switched off in the admin (see api/numbers.js). Only its fingerprint is kept.
const { createHash, timingSafeEqual } = require("crypto");
const { db, ready } = require("./_db.js");
const { byHour, byDay, recent, began } = require("./_totals.js");
const tooMany = require("./_limit.js");

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!process.env.POSTGRES_URL) return res.status(503).json({ error: "Not connected yet" });
  if (req.method !== "GET") return res.status(405).json({ error: "Use GET" });
  const key = String(req.headers.authorization || "").replace(/^Bearer /i, "").trim();
  try {
    if (await tooMany(req, "totals", 300)) return res.status(429).json({ error: "Too many tries. Wait an hour." });
    await ready();
    const { rows: [reader] } = await db().query("select hash from nxtup.reader");
    if (!reader || !timingSafeEqual(createHash("sha256").update(key).digest(), Buffer.from(reader.hash, "hex"))) return res.status(401).json({ error: "Not allowed" });
    await db().query("update nxtup.reader set used = now()");
    const windows = {};
    for (const n of [1, 2, 3, 4, 6, 12, 24]) windows[n] = await recent(n);
    res.status(200).json({
      about: "Totals only. Hours and days are UK time. `recent` counts each visitor once since `from`, the start of an hour. Adding up hours or days counts someone again each time they were here. A visitor is a browser. The one the admin opens in is never counted.",
      now: new Date().toISOString(), hourlySince: await began(), recent: windows, hours: await byHour(48), days: await byDay(31)
    });
  } catch (e) {
    console.error("Totals failed:", e.code || e.name);
    res.status(502).json({ error: "The numbers did not load. Try again in a minute." });
  }
};
