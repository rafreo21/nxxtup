// Everything we count, by the hour, UK time. Totals only: nothing in here says who.
const { db } = require("./_db.js");
const HOUR = 36e5, hourNow = () => Math.floor(Date.now() / HOUR);
// How far back a visitor's last hour here is remembered. 24 also stands for longer ago, or never.
const FAR = 24;
const uk = "at time zone 'Europe/London'";

// A sign-up is one inbox. A join is someone taking a battle, or going into a crew that someone else began.
const COUNTED = `select created_at as at, 'votes' as kind, 1 as n from nxtup.counted
  union all select min(agreed_at), 'signups', 1 from nxtup.fans group by nxtup.inbox(email)
  union all select created_at, 'battles', 1 from nxtup.battles where b is not null
  union all select joined_at, 'crews', 1 from (select joined_at, row_number() over (partition by crew order by joined_at, voter) as place from nxtup.members) m where place > 1`;
const KINDS = ["visitors", "signups", "votes", "battles", "crews"];
const SUMS = KINDS.map(k => `coalesce(sum(n) filter (where kind = '${k}'), 0)::int as ${k}`).join(", ");

// Newest first. An hour or a day with nothing in it is left out.
const byHour = async hours => (await db().query(`select to_char(at ${uk}, 'YYYY-MM-DD"T"HH24') as at, ${SUMS}
  from (${COUNTED} union all select at, 'visitors', n from nxtup.hours) x where at >= date_trunc('hour', now()) - ($1 - 1) * interval '1 hour' group by 1 order by 1 desc`, [hours])).rows;
const byDay = async days => (await db().query(`select to_char(day, 'YYYY-MM-DD') as at, ${SUMS}
  from (select (at ${uk})::date as day, kind, n from (${COUNTED}) c union all select day, 'visitors', visits from nxtup.visits) x
  where day > (now() ${uk})::date - $1::int group by 1 order by 1 desc`, [days])).rows;

// Visitors since the start of an hour, each one once: only those whose hour before was earlier than that.
async function recent(hours) {
  const from = (hourNow() - hours + 1) * HOUR;
  const { rows: [{ n }] } = await db().query("select coalesce(sum(n), 0)::int as n from nxtup.hours where at >= $1 and gap > extract(epoch from at - $1) / 3600", [new Date(from)]);
  return { hours, from: new Date(from).toISOString(), visitors: n };
}
const began = async () => (await db().query("select min(at) as at from nxtup.hours")).rows[0].at;
module.exports = { HOUR, FAR, hourNow, byHour, byDay, recent, began };
