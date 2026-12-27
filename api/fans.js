// A name and email, needed to vote. POST { name, email, yes, offers, voter } keeps them: `yes` is for emails about votes, `offers` for
// gigs and offers at 18 or over, with the `city` they chose to give. With email codes on (see _code.js) it answers { code: true } first, and wants the same again with `code`.
// POST { emails, voter } reads or changes the two choices. { stop } ends all emails to that inbox. { remove, voter } deletes the details.
// It never says whether an address is already here.
const { db, ready, scramble } = require("./_db.js");
const tooMany = require("./_limit.js");
const wrong = require("./_address.js");
const codes = require("./_code.js");
const { cityName } = require("../cities.js");
const { weekStart, name: named } = require("./_week.js");
const NAME = /^[\p{L}\p{M}][\p{L}\p{M}'\u2019. -]{0,39}$/u, EMAIL = /^[^\s@<>"(),:;\\[\]]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/;
const CODE = /^[0-9a-f-]{36}$/;

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!process.env.POSTGRES_URL) return res.status(503).json({ error: "Sign-up is not connected yet" });
  try {
    if (req.method !== "POST") return res.status(405).json({ error: "Use POST" });
    let body; try { body = req.body; } catch {}
    const { name, email, yes, offers, voter, remove, stop, emails, code, city } = body || {};
    if (await tooMany(req, emails ? "emails" : "fans", emails ? 120 : 20)) return res.status(429).json({ error: "Too many tries. Wait an hour." });
    await ready();
    if (CODE.test(stop)) {
      await db().query("update nxtup.fans set emails_at = null, offers_at = null, city = null where nxtup.inbox(email) in (select nxtup.inbox(email) from nxtup.fans where stop::text = $1)", [stop]);
      return res.status(200).json({ ok: true });
    }
    if (!CODE.test(voter)) return res.status(400).json({ error: "Reload the page and try again." });
    if (remove === true) {
      await db().query("delete from nxtup.fans where voter = $1", [scramble(voter)]);
      return res.status(200).json({ ok: true });
    }
    if (emails) {
      const mine = scramble(voter);
      // Saying no holds for the inbox, on every browser. Saying yes is only for this one.
      for (const [k, col] of [["yes", "emails_at"], ["offers", "offers_at"]]) {
        if (emails[k] === true) await db().query(`update nxtup.fans set ${col} = coalesce(${col}, now()) where voter = $1`, [mine]);
        if (emails[k] === false) await db().query(`update nxtup.fans set ${col} = null${k === "offers" ? ", city = null" : ""} where nxtup.inbox(email) in (select inbox from nxtup.signed where voter = $1)`, [mine]);
      }
      if (typeof emails.city === "string") {
        const at = cityName(emails.city);
        if (emails.city.trim() && !at) return res.status(400).json({ error: "Use the name of a city or town.", field: "city" });
        await db().query("update nxtup.fans set city = nullif($2, '') where offers_at is not null and nxtup.inbox(email) in (select inbox from nxtup.signed where voter = $1)", [mine, at]);
      }
      const { rows: [now] } = await db().query("select emails_at is not null as yes, offers_at is not null as offers, city from nxtup.fans where voter = $1 order by agreed_at desc limit 1", [mine]);
      return res.status(200).json(now || { none: true });
    }
    const who = typeof name === "string" ? name.trim() : "", to = typeof email === "string" ? email.trim().toLowerCase() : "";
    if (!NAME.test(who)) return res.status(400).json({ error: "Use letters only for your first name.", field: "name" });
    if (to.length > 254 || !EMAIL.test(to)) return res.status(400).json({ error: "Check your email address.", field: "email" });
    const home = offers === true && typeof city === "string" ? cityName(city) : "";
    if (offers === true && typeof city === "string" && city.trim() && !home) return res.status(400).json({ error: "Use the name of a city or town.", field: "city" });
    const me = scramble(voter);
    let proven = false;
    if (codes.on()) {
      proven = (await db().query("select 1 from nxtup.fans where voter = $1 and email = $2 and confirmed_at is not null", [me, to])).rows.length > 0;
      if (!proven && code !== undefined) {
        const no = await codes.check(me, to, code);
        if (no) return res.status(400).json({ error: no, field: "code" });
        proven = true;
      }
    }
    const no = !proven && await wrong(to);
    if (no) return res.status(400).json({ error: no, field: "email" });
    // A home or an office can share one connection, so this only stops someone making up address after address.
    const { rows: [{ here }] } = await db().query("select exists(select from nxtup.fans where nxtup.inbox(email) = nxtup.inbox($1)) as here", [to]);
    if (!here && await tooMany(req, "new", 10)) return res.status(429).json({ error: "Too many new people from this connection. Wait an hour, or use mobile data." });
    if (codes.on() && !proven) {
      const no = await codes.send(req, me, to);
      return no ? res.status(429).json({ error: no }) : res.status(200).json({ code: true });
    }
    // `yes` is only about emails, and a free choice. The name and email are what let someone vote.
    // The same address on another browser adds that browser. It counts as the same fan, and nobody is told it was here.
    await db().query("delete from nxtup.fans where voter = $1 and email <> $2", [me, to]);
    await db().query(`insert into nxtup.fans (email, name, voter, emails_at, offers_at, confirmed_at, city) values ($1, $2, $3, case when $4 then now() end, case when $5 then now() end, case when $6 then now() end, nullif($7, ''))
      on conflict (email, voter) do update set name = excluded.name, emails_at = case when $4 then coalesce(nxtup.fans.emails_at, now()) end,
        offers_at = case when $5 then coalesce(nxtup.fans.offers_at, now()) end, confirmed_at = coalesce(nxtup.fans.confirmed_at, excluded.confirmed_at), city = case when $5 then coalesce(excluded.city, nxtup.fans.city) end`, [to, who, me, yes === true, offers === true, proven, home]);
    if (!proven) return res.status(200).json({ ok: true });
    // The address is theirs, so their pick from another browser can come back here. Their votes do too, see votes.js.
    const { rows: [pick] } = await db().query(`select artist from nxtup.spotlight_votes v join nxtup.fans f using (voter)
      where v.week = $1 and f.confirmed_at is not null and nxtup.inbox(f.email) = nxtup.inbox($2) order by v.created_at desc limit 1`, [named(weekStart()), to]);
    res.status(200).json({ ok: true, ...(pick && { pick: { week: named(weekStart()), artist: pick.artist } }) });
  } catch (e) {
    console.error("Sign-up failed:", e.code || e.name); // never the details
    res.status(502).json({ error: "That did not go through. Try again." });
  }
};
