// A one-time code sent by email, to prove an address belongs to the person who typed it. It stays switched off
// until all three of these are set in Vercel: EMAIL_CODES=on, RESEND_API_KEY and EMAIL_FROM, which is the sender,
// such as "Nxxtup <hello@nxxtup.tv>". Until then nothing here runs and no email leaves.
const { randomInt, timingSafeEqual } = require("crypto");
const { redis } = require("./_redis.js");
const { scramble } = require("./_db.js");
const tooMany = require("./_limit.js");
const { code: letter } = require("./_emails.js");
const on = () => process.env.EMAIL_CODES === "on" && !!process.env.RESEND_API_KEY && !!process.env.EMAIL_FROM && !!process.env.KV_REST_API_URL;
const MINUTES = 10, TRIES = 5, A_DAY = 95; // Resend's free plan stops at 100 emails a day
const at = (me, to) => "nxtup:code:" + scramble(me + to);

// Sends a code, or says why not.
async function send(req, me, to) {
  if (await tooMany(req, "code", 10)) return "Too many codes from this connection. Wait an hour.";
  const inbox = "nxtup:codes:" + scramble(to), today = "nxtup:codes:" + new Date().toISOString().slice(0, 10);
  const [, n] = await redis([["SET", inbox, "0", "NX", "EX", "3600"], ["INCR", inbox]]);
  if (n > 5) return "Too many codes for this address. Wait an hour.";
  const [, all] = await redis([["SET", today, "0", "NX", "EX", "90000"], ["INCR", today]]);
  if (all > A_DAY) return "We can't send more codes today. Try again tomorrow.";
  const code = String(randomInt(1e6)).padStart(6, "0"), key = at(me, to);
  await redis([["SET", key, code, "EX", String(MINUTES * 60)], ["DEL", key + ":tries"]]);
  const { subject, html, text } = letter({ code, minutes: MINUTES });
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST", signal: AbortSignal.timeout(8000),
    headers: { Authorization: "Bearer " + process.env.RESEND_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject, html, text })
  }).catch(() => null);
  if (!res?.ok) { console.error("Code not sent:", res?.status || "no answer"); return "The code did not send. Try again."; }
}
// A code works once, and five wrong tries end it.
async function check(me, to, typed) {
  const key = at(me, to), [, n, code] = await redis([["SET", key + ":tries", "0", "NX", "EX", String(MINUTES * 60)], ["INCR", key + ":tries"], ["GET", key]]);
  if (!code || n > TRIES) return "That code has run out. Send a new one.";
  const said = String(typed).replace(/\D/g, "").padEnd(6, "x").slice(0, 6);
  if (!timingSafeEqual(Buffer.from(said), Buffer.from(String(code).padStart(6, "0")))) return "That code is not right.";
  const [gone] = await redis([["DEL", key]]);
  if (!gone) return "That code has run out. Send a new one.";
}
module.exports = { on, send, check };
