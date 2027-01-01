// Profiles, friend battles, crews and the "I called it" badge. Always POST { do, voter, ... }, so a fan's
// code never ends up in an address. Names and pictures only go to people who have a battle's or crew's link.
const { createHash, randomBytes, randomInt } = require("crypto");
const { CHANNEL, credited } = require("./_videos.js");
const { db, ready, scramble } = require("./_db.js");
const { APPS, read } = require("../socials.js");
const { DAY, weekStart, name } = require("./_week.js");
const { topTen } = require("./_chart.js");
const tooMany = require("./_limit.js");
const { redis } = require("./_redis.js");
const devices = require("./_devices.js");
const qr = require("./_qr.js");

const FIRST = /^[\p{L}\p{M}][\p{L}\p{M}'\u2019. -]{0,19}$/u;
const GROUP = /^[\p{L}\p{N}\p{Extended_Pictographic}][\p{L}\p{M}\p{N}\p{Extended_Pictographic}\u200d\ufe0f '\u2019&.,!?-]{0,29}$/u;
const songs = new Set(CHANNEL.map(v => v.id)), artists = new Set(CHANNEL.flatMap(credited));
const newId = () => randomBytes(9).toString("base64url");
const refuse = (error, status = 400) => { throw Object.assign(new Error(error), { status }); };
const one = async (sql, values) => (await db().query(sql, values)).rows[0];
const thisWeek = () => name(weekStart());

// ---- One-time codes for connecting a device
const LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789", NOCODE = "That code did not work. Get a new one.";
const newCode = () => Array.from({ length: 8 }, () => LETTERS[randomInt(LETTERS.length)]).join("");
const plain = code => { const t = String(code).toUpperCase().replace(/[^A-Z0-9]/g, ""); return t.length === 8 ? t : ""; };
const lock = secret => createHash("sha256").update(secret).digest("hex");
// The code goes after the #, which a browser never sends to a server.
const picture = (req, code) => qr(`${/^localhost/.test(req.headers.host) ? "http" : "https"}://${req.headers.host}/connect#${code}`);
async function typed(code, req) {
  if (await tooMany(req, "codes", 30)) refuse("Too many tries. Wait an hour.", 429);
  return plain(code);
}
async function arrive(voter, body) {
  const them = scramble(voter);
  await devices.remember(them, body.device, body.about);
  const { rows } = await db().query("select song from nxtup.votes join nxtup.signed using (voter) where voter = $1 and week = $2", [them, thisWeek()]);
  return { ...await mine(them), voter, voted: rows.map(r => r.song), week: thisWeek(), devices: await devices.list(them, body.device), fan: !!await one("select 1 from nxtup.fans where voter = $1", [them]) };
}

// ---- Profiles
async function person(voter) {
  const p = await one("select p.name, f.jpeg from nxtup.profiles p left join nxtup.photos f using (voter) where voter = $1", [voter]);
  return { name: p?.name || null, photo: p?.jpeg ? "data:image/jpeg;base64," + p.jpeg : null };
}
const socials = async voter => (await one("select socials from nxtup.profiles where voter = $1", [voter]))?.socials || {};
async function saveSocials(voter, given) {
  const kept = {};
  for (const app in APPS) {
    const { is, wrong } = read(app, given?.[app]);
    if (wrong) throw Object.assign(new Error(wrong), { status: 400, need: app });
    if (is) kept[app] = is;
  }
  await db().query("update nxtup.profiles set socials = $2 where voter = $1", [voter, Object.keys(kept).length ? kept : null]);
}
async function likes(voter, most = 100) {
  const { rows } = await db().query("select song from nxtup.votes join nxtup.signed using (voter) where voter = $1 group by song order by max(created_at) desc limit 100", [voter]);
  return rows.map(r => r.song).filter(s => songs.has(s)).slice(0, most);
}
// A name always comes with an email. fans.js takes both. Without them nobody can start or join anything.
async function needFan(voter) {
  if (!await one("select 1 from nxtup.signed where voter = $1", [voter])) throw Object.assign(new Error("Add your name and email first."), { status: 403, need: "email" });
}
async function saveName(voter, given) {
  const first = typeof given === "string" ? given.trim() : "";
  if (!FIRST.test(first)) refuse("Use letters only for your first name, up to 20.");
  await db().query("insert into nxtup.profiles (voter, name) values ($1, $2) on conflict (voter) do update set name = excluded.name, updated_at = now()", [voter, first]);
}
async function savePhoto(voter, photo) {
  if (photo === null) return db().query("update nxtup.photos set jpeg = null where voter = $1", [voter]);
  if (await one("select 1 from nxtup.photos where voter = $1 and reported_at > now() - interval '30 days'", [voter])) refuse("A friend reported your last picture, so you can't add one for 30 days.", 403);
  const jpeg = typeof photo === "string" && photo.length < 60000 ? photo.replace("data:image/jpeg;base64,", "") : "";
  const bytes = /^[A-Za-z0-9+/]+=*$/.test(jpeg) ? Buffer.from(jpeg, "base64") : Buffer.alloc(0);
  if (bytes.length > 100 && bytes.readUInt16BE(0) === 0xffd8 && bytes.readUInt16BE(bytes.length - 2) === 0xffd9)
    return db().query("insert into nxtup.photos (voter, jpeg) values ($1, $2) on conflict (voter) do update set jpeg = excluded.jpeg", [voter, bytes.toString("base64")]);
  refuse("That picture did not work. Try another one.");
}

// ---- Battles. No. 1 is worth 10 points, down to 1 for No. 10.
async function battle(b, me) {
  const now = thisWeek(), mine = b.a === me;
  if (!mine && b.b !== me) return b.fresh && !b.link ? { id: b.id, state: "invite", friend: await person(b.a) } : { state: "gone" };
  const other = mine ? b.b : b.a, top = b.week ? await topTen(b.week > now ? now : b.week) : [];
  const score = list => (list || []).map(id => { const at = top.indexOf(id) + 1; return { id, place: at || null, points: at ? 11 - at : 0 }; });
  return {
    id: b.id, ...(mine && b.fresh && { share: b.link || b.id }), state: !b.week ? "open" : b.week > now ? "soon" : b.week === now ? "on" : "over",
    songs: score(mine ? b.a_songs : b.b_songs),
    friend: other ? { ...await person(other), socials: await socials(other), songs: score(mine ? b.b_songs : b.a_songs), likes: await likes(other, 3) } : null
  };
}
// One link works for every friend, for two weeks. The first friend goes on the link's own row, and each one after
// that gets a row of their own that remembers the `link`. `fresh` says whether the link still works.
const BATTLES = `select id, week::text, a, a_songs, b, b_songs, link,
  (select o.created_at > now() - interval '14 days' from nxtup.battles o where o.id = coalesce(x.link, x.id)) as fresh from nxtup.battles x`;
const find = id => one(`${BATTLES} where id = $1`, [String(id)]);
const played = (id, me) => one(`${BATTLES} where (id = $1 or link = $1) and $2 in (a, b) order by link nulls first limit 1`, [String(id), me]);
const three = list => Array.isArray(list) && new Set(list).size === 3 && list.length === 3 && list.every(s => songs.has(s)) ? list : refuse("Pick three songs.");

// ---- Crews. A vote for a song counts for a crew when its artist is on it. Only its members and people
// with its link can see it. `who` names a member without giving away their code. Members also see the last three
// songs and the socials of each other, but only of those who were told and have not switched it off (`open`).
const who = (voter, crew) => createHash("sha256").update(`${crew}:${voter}`).digest("hex").slice(0, 16);
async function crew(id, me) {
  const { rows } = await db().query(`select c.id, c.name, c.artist, v.song, count(distinct v.inbox)::int as n,
    (select count(*)::int from nxtup.members where crew = c.id) as fans
    from nxtup.crews c left join nxtup.members m on m.crew = c.id left join (select * from nxtup.votes join nxtup.signed using (voter)) v on v.voter = m.voter and v.week = $1
    where c.id = $2 group by c.id, v.song`, [thisWeek(), id]);
  if (!rows.length) return null;
  const { song, n, ...c } = rows[0];
  const votes = rows.reduce((sum, r) => { const v = CHANNEL.find(v => v.id === r.song); return v && credited(v).includes(c.artist) ? sum + r.n : sum; }, 0);
  const own = await one("select shown, open from nxtup.members where voter = $1 and crew = $2", [me, id]);
  const { rows: people } = await db().query(`select m.voter, m.open, p.name, f.jpeg from nxtup.members m join nxtup.profiles p using (voter) left join nxtup.photos f using (voter)
    where m.crew = $1 and (m.shown or m.voter = $2) order by m.joined_at, m.voter limit 5`, [id, me]);
  return {
    ...c, votes,
    people: await Promise.all(people.map(async p => ({
      who: who(p.voter, id), name: p.name, photo: p.jpeg ? "data:image/jpeg;base64," + p.jpeg : null, you: p.voter === me,
      ...(own && p.open && p.voter !== me && { likes: await likes(p.voter, 3), socials: await socials(p.voter) })
    }))),
    unseen: !!own && !own.shown, // joined before crews showed names
    open: !!own?.open, // their songs and socials show to the crew
    closed: !!own && own.open === null // joined before that, and not told yet
  };
}
// Everyone in a crew has a first name, because the others see it.
// `open` comes from a page that told them what crewmates see. Once switched off, it stays off.
async function join(voter, id, first, open) {
  if (first !== undefined || !(await person(voter)).name) await saveName(voter, first);
  await db().query(`insert into nxtup.members as m (voter, crew, shown, open) values ($1, $2, true, $3) on conflict (voter)
    do update set crew = excluded.crew, shown = true, open = case when m.open is false then false else excluded.open or (m.crew = excluded.crew and m.open) end, joined_at = case when m.crew = excluded.crew then m.joined_at else now() end`, [voter, id, open === true || null]);
}

// ---- Everything one fan sees
async function mine(me) {
  const { rows: battles } = await db().query(`${BATTLES}
    where (a = $1 or b = $1) and created_at > now() - interval '21 days' order by created_at desc limit 20`, [me]);
  // Called: they voted while the song was outside the Top 10, it got in, and someone else backed it after them.
  // With few fans one vote can take a song in, so getting in with their own vote is not enough by itself.
  // Before this rule a song only had to get in later. Whatever was earned that way stays.
  const { rows: called } = await db().query(`select v.song, v.created_at as voted, greatest(r.at, next.at) as reached from nxtup.votes v join nxtup.signed s using (voter)
    join nxtup.reached r using (week, song) cross join lateral (select min(o.created_at) as at from nxtup.votes o join nxtup.signed x using (voter)
      where o.week = v.week and o.song = v.song and o.created_at > v.created_at and x.inbox <> s.inbox) next
    where v.voter = $1 and v.early and (next.at is not null or r.at > v.created_at and v.week <= '2026-12-28') order by reached desc limit 20`, [me]);
  const mine = await one("select crew from nxtup.members where voter = $1", [me]);
  return {
    ...await person(me), socials: await socials(me), signed: !!await one("select 1 from nxtup.signed where voter = $1", [me]), likes: await likes(me), battles: await Promise.all(battles.map(b => battle(b, me))),
    crew: mine ? await crew(mine.crew, me) : null, called: called.filter(c => songs.has(c.song))
  };
}

const JOBS = {
  me: () => ({}),
  async profile({ name, photo, socials }, me) {
    if (photo !== null || name !== undefined || socials !== undefined) await needFan(me); // a picture can always come down
    if (name !== undefined) await saveName(me, name);
    if (socials !== undefined) await saveSocials(me, socials);
    if (photo !== undefined) {
      if (photo && !(await person(me)).name) refuse("Add your first name first.");
      await savePhoto(me, photo);
    }
  },
  async challenge({ name, songs }, me) {
    three(songs); await needFan(me); await saveName(me, name);
    const { n } = await one("select count(*)::int as n from nxtup.battles where a = $1 and b is null", [me]);
    if (n >= 10) refuse("You have ten links nobody has opened yet. Send one of those first.");
    const id = newId();
    await db().query("insert into nxtup.battles (id, a, a_songs) values ($1, $2, $3)", [id, me, songs]);
    return { id };
  },
  async battle({ id }, me) {
    const mine = await played(id, me), b = mine || await find(id);
    if (!mine && b?.fresh && !b.link) await db().query("update nxtup.battles set opens = opens + 1 where id = $1", [b.id]); // a total, never who
    return { battle: b ? await battle(b, me) : { state: "gone" } };
  },
  async take({ id, name: first, songs }, me) {
    three(songs); await needFan(me); await saveName(me, first);
    // From Sunday it runs for the next full week. Otherwise it would be over within hours.
    const week = name(weekStart(new Date(Date.now() + DAY)));
    const { rowCount } = await db().query("update nxtup.battles set b = $2, b_songs = $3, week = $4 where id = $1 and b is null and a <> $2 and created_at > now() - interval '14 days'", [String(id), me, songs, week]);
    if (rowCount) return { id };
    const from = await find(id);
    if (!from?.fresh || from.link) refuse("That battle has ended.", 404);
    if (from.a === me) refuse("This is your own link. Send it to a friend.");
    const { n } = await one("select count(*)::int as n from nxtup.battles where link = $1", [from.id]);
    if (!await played(id, me)) {
      if (n >= 100) refuse("This battle is full.", 409);
      await db().query(`insert into nxtup.battles (id, a, a_songs, b, b_songs, week, link) values ($1, $2, $3, $4, $5, $6, $7) on conflict do nothing`,
        [newId(), from.a, from.a_songs, me, songs, week, from.id]);
    }
    return { id: (await played(id, me)).id };
  },
  async start({ name, artist, first, open }, me) {
    await needFan(me);
    const called = typeof name === "string" ? name.trim() : "";
    if (!GROUP.test(called)) refuse("Use letters and numbers for the crew name, up to 30.");
    if (!artists.has(artist)) refuse("Choose an artist from the list.");
    if (first !== undefined || !(await person(me)).name) await saveName(me, first);
    const id = newId();
    await db().query("insert into nxtup.crews (id, kind, name, artist) values ($1, 'chat', $2, $3)", [id, called, artist]);
    await join(me, id, undefined, open);
  },
  async crew({ id }, me) {
    await db().query("update nxtup.crews set opens = opens + 1 where id = $1 and not exists (select from nxtup.members where crew = $1 and voter = $2)", [String(id), me]);
    return { invite: await crew(String(id), me) };
  },
  // Whether the crew sees their songs and socials. Null in the database means they were never told, so
  // `told` (the note was on their screen) switches it on without undoing a choice they already made.
  async show({ open, told }, me) {
    if (typeof open !== "boolean") refuse("Choose yes or no.");
    await db().query("update nxtup.members set open = $2 where voter = $1 and (open is null or not $3)", [me, open, told === true]);
    return {};
  },
  async join({ id, first, open }, me) {
    await needFan(me);
    if (!await one("select id from nxtup.crews where id = $1", [String(id)])) refuse("That crew has gone.", 404);
    await join(me, String(id), first, open);
  },
  async leave(_, me) { await db().query("delete from nxtup.members where voter = $1", [me]); },
  // Connecting a device works from both ends, always with a code that works once, for ten minutes, typed or scanned.
  // `move`: a signed-in device shows a code, and whoever has it brings the profile to their device with `use`.
  async move({ voter }, me, req) {
    await needFan(me);
    const code = newCode();
    await redis([["SET", "nxtup:move:" + code, voter, "EX", "600"]]);
    return { code, qr: picture(req, code) };
  },
  async use(body, me, req) {
    const code = await typed(body.code, req);
    const [voter] = code ? await redis([["GETDEL", "nxtup:move:" + code]]) : [];
    if (!voter) refuse(NOCODE);
    return arrive(voter, body);
  },
  // `ask`: a new device shows a code, and a signed-in one lets it in with `allow`. The new device `wait`s for that, and
  // proves with a secret only it knows that it is the one that asked. So seeing its code is not enough to get in.
  async ask({ about }, me, req) {
    if (await tooMany(req, "asks", 60)) refuse("Too many tries. Wait an hour.", 429);
    if (!devices.real(about)) refuse("Reload the page and try again.");
    const code = newCode(), secret = randomBytes(24).toString("base64url");
    await redis([["SET", "nxtup:ask:" + code, JSON.stringify({ lock: lock(secret), kind: about.kind, way: about.way }), "EX", "600"]]);
    return { code, secret, qr: picture(req, code) };
  },
  async allow(body, me, req) {
    await needFan(me);
    const code = await typed(body.code, req), [asked] = code ? await redis([["GETDEL", "nxtup:ask:" + code]]) : [];
    if (!asked) refuse(NOCODE);
    const { lock, kind } = JSON.parse(asked);
    await redis([["SET", "nxtup:yes:" + code, JSON.stringify({ lock, voter: body.voter }), "EX", "600"]]);
    return { allowed: kind };
  },
  async wait(body) {
    const code = plain(body.code);
    if (!code) refuse(NOCODE);
    if (!body.secret) return (await redis([["GET", "nxtup:move:" + code]]))[0] === body.voter ? { waiting: true } : { used: true }; // nobody can try codes here
    const [yes] = await redis([["GET", "nxtup:yes:" + code]]), said = yes && JSON.parse(yes);
    if (!said || said.lock !== lock(String(body.secret))) return { waiting: true };
    if (!(await redis([["GETDEL", "nxtup:yes:" + code]]))[0]) return { waiting: true };
    return arrive(said.voter, body);
  },
  // What a code is for, so the page can ask before it connects anything.
  async peek(body, me, req) {
    const code = await typed(body.code, req), [voter, asked] = code ? await redis([["GET", "nxtup:move:" + code], ["GET", "nxtup:ask:" + code]]) : [];
    if (voter) return { give: voter === body.voter ? { own: true } : await person(scramble(voter)) };
    if (!asked) refuse(NOCODE);
    const { kind, way } = JSON.parse(asked);
    return { asks: { kind, way } };
  },
  // Only people with a battle's or crew's link can see a picture, so only they can report it. It goes at once, for everyone.
  async report({ id, crew: from, who: person }, me) {
    let other;
    if (from) other = (await db().query("select voter from nxtup.members where crew = $1 and shown and voter <> $2", [String(from), me])).rows.find(m => who(m.voter, String(from)) === person)?.voter;
    else { const b = await find(id); other = b?.a === me ? b.b : b && (b.b === me || !b.link) ? b.a : null; }
    if (other) await db().query("update nxtup.photos set jpeg = null, reported_at = now() where voter = $1", [other]);
  },
  // Signs one device out. The profile and its votes stay, and a new code brings the device back.
  async disconnect({ id, device }, me) {
    const all = await devices.list(me, device), one = all.find(d => d.id === id);
    if (!one) refuse("That device has already gone.", 404);
    if (all.length < 2) refuse("This is your only device. Without it you could not get back in.");
    await devices.disconnect(me, id);
    return one.here ? { out: true } : {};
  },
  async forget(_, me) {
    for (const t of ["devices", "places", "seen", "quiet"]) await db().query(`delete from nxtup.${t} where voter = $1`, [me]);
    await db().query("delete from nxtup.photos where voter = $1 and reported_at is null", [me]);
    await db().query("update nxtup.photos set jpeg = null where voter = $1", [me]);
    // The link they came in on is their friend's, so it goes on working for the others.
    await db().query("update nxtup.battles set b = null, b_songs = null, week = null where b = $1 and link is null and created_at > now() - interval '14 days'", [me]);
    await db().query("delete from nxtup.battles where a = $1 or b = $1", [me]);
    await db().query("delete from nxtup.members where voter = $1", [me]);
    await db().query("delete from nxtup.profiles where voter = $1", [me]);
  }
};

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!process.env.POSTGRES_URL) return res.status(503).json({ error: "This is not connected yet" });
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST" });
  try {
    let body; try { body = req.body; } catch {}
    const job = Object.hasOwn(JOBS, body?.do) ? JOBS[body.do] : null;
    if (!job || !/^[0-9a-f-]{36}$/.test(body.voter)) refuse("Reload the page and try again.");
    const reading = ["me", "battle", "crew", "wait"].includes(body.do);
    // A whole hall of students can share one connection, so this only stops a flood.
    if (!reading && await tooMany(req, "social", 300)) refuse("Too many tries. Wait an hour.", 429);
    await ready();
    if (await devices.isOut(body.device)) return res.status(200).json({ out: true });
    const me = scramble(body.voter);
    if (body.about && !["use", "ask", "wait"].includes(body.do)) await devices.remember(me, body.device, body.about);
    const extra = await job(body, me, req);
    if (extra?.waiting || extra?.used) return res.status(200).json(extra);
    const known = body.about && !extra?.out && body.do !== "forget" ? { devices: await devices.list(me, body.device) } : {};
    res.status(200).json({ ...await mine(me), ...known, ...extra, version: process.env.VERCEL_GIT_COMMIT_SHA || "" }); // see freshen() in profile.html
  } catch (e) {
    if (e.status) return res.status(e.status).json({ error: e.message, need: e.need });
    console.error("Social failed:", e.code || e.name, e.message);
    res.status(502).json({ error: "That did not go through. Try again." });
  }
};
