// What a visit adds to the totals: a kind of device and a rough place. Both come with every visit to any
// website. We turn them into one word, add one to that word's total and forget the rest.
const { ukCity } = require("../cities.js");
const ABROAD = { NG: ["Lagos", "Abuja", "Ibadan", "Kano", "Port Harcourt"], GH: ["Accra", "Kumasi"], ZA: ["Johannesburg", "Cape Town", "Durban", "Pretoria"], KE: ["Nairobi"], IE: ["Dublin"], FR: ["Paris"], NL: ["Amsterdam"], DE: ["Berlin"], CA: ["Toronto"], US: ["New York", "Atlanta", "Houston", "Los Angeles", "Chicago"] };
// Fewer than about a million people live in each of these, so they are only ever "Elsewhere".
const SMALL = new Set("AD AG AI AQ AS AW AX BB BL BM BN BQ BS BT BV BZ CC CK CV CW CX DM EH FJ FK FM FO GD GF GG GI GL GP GS GU GY HM IM IO IS JE KI KM KN KY LC LI LU MC ME MF MH MO MP MQ MS MT MV NC NF NR NU PF PM PN PW RE SB SC SH SJ SM SR ST SX TC TF TK TO TV UM VA VC VG VI VU WF WS YT".split(" "));

function device(agent = "") {
  if (/iPhone|iPod/.test(agent)) return "iPhone";
  if (/Android/.test(agent)) return "Android";
  if (/iPad|Macintosh/.test(agent)) return "Mac or iPad"; // an iPad says it is a Mac
  return /Windows NT/.test(agent) ? "Windows" : "Other";
}
function place(headers) {
  const land = headers["x-vercel-ip-country"];
  if (!/^[A-Z]{2}$/.test(land || "") || SMALL.has(land)) return "ZZ";
  let city = ""; try { city = decodeURIComponent(headers["x-vercel-ip-city"] || ""); } catch {}
  const big = land === "GB" ? ukCity(city) : ABROAD[land]?.find(c => c === city);
  return big ? `${land}/${big}` : land;
}
// Nobody may be picked out, so a day, week or month shows nothing until it has LEAST visitors in it,
// and a city with only one or two is counted under its country.
const LEAST = 5, IN_CITY = 3;
function shown(rows) {
  const all = rows.reduce((n, r) => n + r.n, 0);
  if (all < LEAST) return { all };
  const sums = new Map();
  for (const { name, n } of rows) { const to = name.includes("/") && n < IN_CITY ? name.slice(0, 2) : name; sums.set(to, (sums.get(to) || 0) + n); }
  return { all, rows: [...sums].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])) };
}
module.exports = { device, place, shown, LEAST };
