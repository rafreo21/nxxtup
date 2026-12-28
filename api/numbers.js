// The admin page: visitors by day, week and month, the most watched and most voted songs, who voted, and every fan who
// gave a name. It needs two things. The private link holds a long random key, and only its fingerprint is
// here. And a password, chosen the first time the page opens and kept only as a slow, salted scramble.
// To change the key, make a new long random one and put its sha256 here.
const { createHash, randomBytes, scrypt, timingSafeEqual } = require("crypto");
const { db, ready, scramble } = require("./_db.js");
const { weekStart, ukDay, name } = require("./_week.js");
const { shown, LEAST } = require("./_crowd.js");
const { byHour, recent, began } = require("./_totals.js");
const tooMany = require("./_limit.js");
const KEY = "049d9df1c6639ef5faad21ad7c7cb5944a4288f8a2a91a00b177b06ea812d50d";
// The privacy page has said since then that we see how active a fan is, so nothing older is shown.
const SINCE = "2026-12-26T19:14:00Z";
// The same for who joined which battle or crew. Older ones show only how many people joined.
const LINKS = "2026-12-28T10:18:00Z";
const DAYS = 30, COOKIE = "nxtup_admin", PATH = "Path=/api/numbers; HttpOnly; Secure; SameSite=Strict";
const sha = text => createHash("sha256").update(text).digest("hex");
const slow = (password, salt) => new Promise((yes, no) => scrypt(password.normalize("NFKC"), salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (e, out) => e ? no(e) : yes(out)));

async function letIn(res) {
  const token = randomBytes(32).toString("hex");
  await db().query("insert into nxtup.admin_open (token, until) values ($1, now() + $2 * interval '1 day')", [sha(token), DAYS]);
  res.setHeader("Set-Cookie", `${COOKIE}=${token}; Max-Age=${DAYS * 86400}; ${PATH}`);
}

async function everything() {
  // Everything counted, by day, week and month, newest first.
  const periods = {};
  for (const [unit, most, uniques, back, split] of [["day", 366, "visits", "null::int", "day_n"], ["week", 104, "fans", "sum(back)::int", "week_n"], ["month", 24, "months", "sum(month_back)::int", "month_n"]]) {
    const at = x => `date_trunc('${unit}', ${x})::date`, uk = x => at(`${x} at time zone 'Europe/London'`), cast = unit === "week" ? "week" : uk("created_at");
    const { rows } = await db().query(`with v as (select ${at("day")} as at, sum(${uniques})::int as visitors, sum(new)::int as new, ${back} as back from nxtup.visits group by 1),
      t as (select ${cast} as at, count(*)::int as votes from nxtup.counted group by 1),
      p as (select ${at("day")} as at, sum(times)::int as plays from nxtup.watches group by 1),
      j as (select ${uk("joined")} as at, count(*)::int as joined from (select min(agreed_at) as joined from nxtup.fans group by nxtup.inbox(email)) f group by 1),
      voted as (select distinct on (1) ${cast} as at, song, count(*)::int as n from nxtup.counted group by 1, 2 order by 1, 3 desc, min(created_at)),
      watched as (select distinct on (1) ${at("day")} as at, song, sum(times)::int as n from nxtup.watches group by 1, 2 order by 1, 3 desc, 2)
      select to_char(at, 'YYYY-MM-DD') as at, coalesce(visitors, 0) as visitors, coalesce(new, 0) as new, back,
        coalesce(votes, 0) as votes, coalesce(plays, 0) as plays, coalesce(joined, 0) as joined,
        case when voted.n > 0 then array[voted.song, voted.n::text] end as voted, case when watched.n > 0 then array[watched.song, watched.n::text] end as watched
      from v full join t using (at) full join p using (at) full join j using (at) left join voted using (at) left join watched using (at)
      order by at desc limit ${most}`);
    const { rows: crowd } = await db().query(`select to_char(${at("day")}, 'YYYY-MM-DD') as at, kind, name, sum(${split})::int as n from nxtup.crowd group by 1, 2, 3 having sum(${split}) > 0`);
    for (const r of rows) for (const kind of ["device", "place"]) r[kind] = shown(crowd.filter(c => c.at === r.at && c.kind === kind));
    periods[unit] = rows;
  }
  const { rows: visits } = await db().query("select to_char(day, 'YYYY-MM-DD') as day, visits from nxtup.visits order by day desc limit 800");
  const now = name(weekStart());
  const top = async sql => {
    const { rows } = await db().query(sql, [now]);
    return Object.fromEntries(["week", "ever"].map(k => [k, rows.filter(r => r[k]).sort((a, b) => b[k] - a[k]).map(r => [r.song, r[k]])]));
  };
  const watched = await top("select song, coalesce(sum(times) filter (where day >= $1), 0)::int as week, sum(times)::int as ever from nxtup.watches group by song order by song");
  const voted = await top("select song, count(*) filter (where week = $1)::int as week, count(*)::int as ever from nxtup.counted group by song order by song");
  // Everyone who gave a name, for the emails or for a battle or crew. Activity is a day and a number, never which songs.
  const { rows: fans } = await db().query(`with who as ( -- one line for each inbox, whatever number of browsers it is on
      select coalesce(s.inbox, voter) as person, voter, coalesce(p.name, f.name) as name, s.email, coalesce(f.agreed_at, p.updated_at) as joined, f.emails_at is not null as emails, f.offers_at is not null as offers, case when f.offers_at is not null then f.city end as city, p.socials
      from nxtup.signed s join nxtup.fans f using (voter, email) full join nxtup.profiles p using (voter)
    ), active as (
      select voter, seen_at as at, null as song from nxtup.devices where seen_at >= $1 union all
      select voter, at, null from nxtup.places where at >= $1 union all
      select voter, at, song from nxtup.seen where at >= $1
    )
    select array_agg(distinct w.voter) as voters, (array_agg(w.name order by w.joined desc))[1] as name, max(w.email) as email, min(w.joined) as joined, bool_or(w.emails) as emails, bool_or(w.offers) as offers, (array_agg(w.city order by w.joined desc) filter (where w.city is not null))[1] as city,
      (array_agg(w.socials order by w.joined desc) filter (where w.socials is not null))[1] as socials,
      bool_or(q.voter is not null) as quiet, max(a.at) as last, count(distinct a.song)::int as played
    from who w left join active a using (voter) left join nxtup.quiet q using (voter) group by w.person order by min(w.joined) desc, w.person`, [SINCE]);
  for (const f of fans) if (f.quiet) f.last = f.played = null;
  // Votes that count, and the ones waiting for a name and email.
  const { rows: votes } = await db().query(`select song, voter, week::text, created_at as at, true as counts from nxtup.counted
    union all select song, voter, week::text, created_at, false from nxtup.votes v where not exists (select from nxtup.fans f where f.voter = v.voter) order by at desc, song`);
  // Every battle link and crew, with how often its link was opened and who joined.
  const { rows: links } = await db().query(`select 'battle' as kind, b.id, b.created_at as made, b.opens, b.a as by, null as title, null as artist,
      coalesce((select json_agg(json_build_object('voter', j.b, 'at', j.created_at) order by j.created_at desc) from nxtup.battles j where j.b is not null and (j.id = b.id or j.link = b.id)), '[]') as joined
      from nxtup.battles b where b.link is null
    union all select 'crew', c.id, c.created_at, c.opens, null, c.name, c.artist,
      coalesce((select json_agg(json_build_object('voter', m.voter, 'at', m.joined_at) order by m.joined_at desc) from nxtup.members m where m.crew = c.id), '[]')
      from nxtup.crews c order by made desc limit 500`);
  const { rows: [reader] } = await db().query("select made, used from nxtup.reader");
  const told = at => new Date(at) >= new Date(LINKS);
  // A fan's scrambled code stays here. The page only needs to know which votes belong together.
  const place = new Map(fans.flatMap((f, i) => f.voters.map(v => [v, i]))), guests = new Map();
  for (const v of [...votes].reverse()) if (!place.has(v.voter) && !guests.has(v.voter)) guests.set(v.voter, guests.size + 1);
  return {
    now, today: ukDay(), periods, visits: Object.fromEntries(visits.map(v => [v.day, v.visits])), least: LEAST, hours: (await byHour(24 * 367)).map(h => [h.at, h.visitors, h.votes, h.signups, h.battles + h.crews]), hoursFrom: await began(), recent: await recent(2), reader: reader || null, watched, voted, since: SINCE,
    fans: fans.map(({ voters, ...f }) => f),
    votes: votes.map(v => ({ song: v.song, fan: place.get(v.voter) ?? null, guest: guests.get(v.voter) ?? null, now: v.week === now, at: v.at, counts: v.counts })),
    guests: guests.size,
    links: links.map(l => ({ kind: l.kind, made: l.made, opens: l.opens, artist: l.artist, title: told(l.made) ? l.title : null, by: l.by && told(l.made) ? place.get(l.by) ?? null : null,
      total: l.joined.length, joined: l.joined.filter(j => told(j.at)).map(j => ({ fan: place.get(j.voter) ?? null, at: j.at })) }))
  };
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const key = String(req.headers.authorization || "").replace(/^Bearer /, "");
  if (sha(key) !== KEY) return res.status(401).json({ error: "Not allowed" });
  if (!process.env.POSTGRES_URL) return res.status(503).json({ error: "Not connected yet" });
  try {
    await ready();
    const { rows: [admin] } = await db().query("select salt, hash from nxtup.admin");
    const [, token] = String(req.headers.cookie || "").match(/(?:^|;\s*)nxtup_admin=([0-9a-f]{64})(?:;|$)/) || [];
    if (req.method === "GET") {
      const open = admin && token && (await db().query("select 1 from nxtup.admin_open where token = $1 and until > now()", [sha(token)])).rows.length;
      return open ? res.status(200).json(await everything()) : res.status(200).json({ ask: admin ? "password" : "new" });
    }
    if (req.method !== "POST") return res.status(405).json({ error: "Use GET or POST" });
    let body; try { body = req.body; } catch {}
    if (body?.do === "lock") {
      if (token) await db().query("delete from nxtup.admin_open where token = $1", [sha(token)]);
      res.setHeader("Set-Cookie", `${COOKIE}=; Max-Age=0; ${PATH}`);
      return res.status(200).json({ ask: "password" });
    }
    // The key Claude reads the totals with. Made here, shown once, and only its fingerprint stays. A new one ends the old one.
    if (body?.do === "reader") {
      if (!admin || !token || !(await db().query("select 1 from nxtup.admin_open where token = $1 and until > now()", [sha(token)])).rows.length) return res.status(403).json({ error: "Reload the page and try again." });
      await db().query("delete from nxtup.reader");
      if (body.on !== true) return res.status(200).json({ reader: null });
      const made = randomBytes(32).toString("base64url");
      const { rows: [reader] } = await db().query("insert into nxtup.reader (hash) values ($1) on conflict (one) do update set hash = excluded.hash, made = now(), used = null returning made, used", [sha(made)]);
      return res.status(200).json({ reader, key: made });
    }
    const password = body?.password;
    if (!["new", "password"].includes(body?.do) || typeof password !== "string" || password.length > 200) return res.status(400).json({ error: "Reload the page and try again." });
    if (await tooMany(req, "admin", 10)) return res.status(429).json({ error: "Too many tries. Wait an hour." });
    if (body.do === "new") {
      if ([...password].length < 10) return res.status(400).json({ error: "Use 10 characters or more." });
      const salt = randomBytes(16).toString("hex"), hash = (await slow(password, salt)).toString("hex");
      // Only the first one counts. After that nobody can choose another from the page.
      const { rowCount } = await db().query("insert into nxtup.admin (salt, hash) values ($1, $2) on conflict do nothing", [salt, hash]);
      if (!rowCount) return res.status(409).json({ error: "A password has already been chosen. Reload the page." });
    } else if (!admin || !timingSafeEqual(await slow(password, admin.salt), Buffer.from(admin.hash, "hex"))) return res.status(403).json({ error: "That password is not right." });
    // This browser is left out of the totals, but its owner should still see their own activity.
    if (/^[0-9a-f-]{36}$/.test(body.voter)) await db().query("delete from nxtup.quiet where voter = $1", [scramble(body.voter)]);
    await letIn(res);
    res.status(200).json(await everything());
  } catch (e) {
    console.error("Numbers failed:", e.code || e.name);
    res.status(502).json({ error: "The page did not load. Try again in a minute." });
  }
};
