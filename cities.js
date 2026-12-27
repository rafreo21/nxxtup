"use strict";
// The cities offered as you type yours, and the only ones the visit totals name. They are all big, so a
// total never points at one person in a small town. Used by the pages and the server.
{
  const UK = ["London", "Birmingham", "Manchester", "Leeds", "Glasgow", "Liverpool", "Sheffield", "Bristol", "Edinburgh", "Cardiff", "Leicester", "Nottingham", "Coventry", "Bradford", "Belfast", "Newcastle upon Tyne", "Southampton", "Portsmouth", "Reading", "Milton Keynes", "Northampton", "Luton", "Wolverhampton", "Derby", "Plymouth", "Brighton", "Hull", "Stoke-on-Trent"];
  // A phone network or a fan may name the borough. For us that is London.
  const LONDON = ["Barking", "Barnet", "Bexley", "Brent", "Bromley", "Camden", "Croydon", "Dagenham", "Ealing", "Enfield", "Greenwich", "Hackney", "Hammersmith", "Haringey", "Harrow", "Hounslow", "Ilford", "Islington", "Kensington", "Lambeth", "Lewisham", "Newham", "Peckham", "Redbridge", "Romford", "Southwark", "Stratford", "Tottenham", "Tower Hamlets", "Waltham Forest", "Walthamstow", "Wandsworth", "Wembley", "Westminster", "Woolwich", "City of London", "Greater London"];
  const ALSO = { Newcastle: "Newcastle upon Tyne", "Kingston upon Hull": "Hull", "Brighton and Hove": "Brighton" };
  const plain = s => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z]+/g, " ").trim();
  const known = new Map([...UK.map(c => [c, c]), ...LONDON.map(c => [c, "London"]), ...Object.entries(ALSO)].map(([k, v]) => [plain(k), v]));
  // The one way we write a UK place. Somewhere we don't know keeps its own name, tidied. "" means it is not a place name.
  const cityName = typed => {
    const s = String(typed).trim().replace(/\s+/g, " ");
    if (known.has(plain(s))) return known.get(plain(s));
    return s.length <= 40 && /^\p{L}[\p{L}\p{M} .'’-]*$/u.test(s) ? s.toLowerCase().replace(/(^|[ -])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()).replace(/ (Upon|On|Under|Of|The|And|In) /g, m => m.toLowerCase()) : "";
  };
  if (typeof module === "object") module.exports = { UK, cityName, ukCity: s => known.get(plain(s)) };
  else window.CITIES = UK;
}
