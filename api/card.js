// The picture that goes with a shared link: /card/<song>, /card/battle and /card/crew. Chat apps and X show it above
// the link, and Snapchat puts the square one on the Snap as a sticker, so the picture and the link arrive together.
const fs = require("fs"), path = require("path");
const { Resvg } = require("@resvg/resvg-js");
const { CHANNEL } = require("./_videos.js");
const FONTS = [path.join(__dirname, "_fonts", "NxCardBlack.ttf"), path.join(__dirname, "_fonts", "NxCardBold.ttf")];
const LOGO = fs.readFileSync(path.join(__dirname, "..", "logo-black.svg"), "utf8").match(/<path[\s\S]*?\/>/)[0];
const K = "#15120c";
// The same pairs as the "I voted" picture in app.js, so a song keeps its colours everywhere.
const PAIRS = [["#f7b500", "#ff5f3d"], ["#ff8fc7", "#f7b500"], ["#2fc774", "#fff3d6"], ["#ff5f3d", "#ffc9e2"], ["#79aaff", "#f7b500"]];
const pairOf = id => PAIRS[[...id].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7) % PAIRS.length];
const clean = s => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const font = { fontFiles: FONTS, loadSystemFonts: false, defaultFontFamily: "NxCardBlack" };
const line = (s, x, y, size, { bold, fill = K, tight = -.04, more = "" } = {}) =>
  `<text x="${x}" y="${y}" font-family="NxCard${bold ? "Bold" : "Black"}" font-size="${size}" letter-spacing="${bold ? 0 : tight * size}" fill="${fill}" ${more}>${clean(s)}</text>`;
const box = text => new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="9000" height="2000">${text}</svg>`, { font }).getBBox() || { x: 0, y: 0, width: 0, height: 0 };

// Words broken into lines, as big as fits `wide` by `tall`
function fit(words, wide, tall, most) {
  const at = 100, space = box(line("a a", 0, 500, at)).width - 2 * box(line("a", 0, 500, at)).width;
  const all = words.split(" ").map(w => [w, box(line(w, 0, 500, at)).width]);
  for (let size = most; ; size -= 4) {
    const lines = [], k = size / at;
    for (const [w, width] of all) {
      const last = lines.at(-1);
      if (last && (last.width + space + width) * k <= wide) { last.text += " " + w; last.width += space + width; } else lines.push({ text: w, width });
    }
    if (size <= 30 || lines.every(l => l.width * k <= wide) && ((lines.length - 1) * .92 + .76) * size <= tall) return { size, lines: lines.map(l => l.text) };
  }
}
function draw({ top, title, under, big, colours: [card, second] }, square) {
  const W = square ? 400 : 1200, H = square ? 400 : 630, M = square ? 28 : 64, wide = W - 2 * M;
  // The number, or a play sign, runs off the right side, behind the words
  const ink = big ? box(line(big, 0, 1000, 1000, { tight: -.06 })) : { x: 0, y: 1000, width: 800, height: 900 };
  const scale = Math.min(H * (square ? .8 : 1.06) / ink.height, W * 1.02 / ink.width), size = 1000 * scale;
  const x = W * 1.04 - (ink.x + ink.width) * scale, y = H / 2 - (ink.y + ink.height / 2 - 1000) * scale;
  const small = square ? 27 : 52, foot = square ? 23 : 40, logo = square ? 24 : 48;
  const { size: s, lines } = fit(title, wide, square ? 190 : 300, square ? 84 : 150);
  let artist = foot; if (under) artist = Math.min(foot, foot * wide / box(line(under, 0, 500, foot, { bold: true })).width);
  const base = H - M - logo - (square ? 26 : 44) - (under ? foot * 1.35 : 0);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${square ? '<clipPath id="c"><rect width="400" height="400" rx="26"/></clipPath><g clip-path="url(#c)">' : "<g>"}
<rect width="${W}" height="${H}" fill="${card}"/>${big ? line(big, x, y, size, { fill: second, tight: -.06 }) : `<path d="M${W * .52} ${H * .1}V${H * .9}L${W * .52 + H * .72} ${H / 2}z" fill="${second}"/>`}
${line(top, M, M + small * .74, small)}${lines.map((l, i) => line(l, M - s * .04, base - (lines.length - 1 - i) * s * .92, s)).join("")}
${under ? line(under, M, base + foot * 1.4, artist, { bold: true }) : ""}
<g transform="translate(${M} ${H - M - logo}) scale(${logo / 100})">${LOGO}</g></g></svg>`;
}
function wordsFor(id, voted) {
  if (id === "battle") return { top: "Beat a friend", title: "Can you beat my 3 songs?", big: "3", colours: ["#79aaff", "#f7b500"] };
  if (id === "crew") return { top: "Join my crew", title: "Your votes count here", big: "+1", colours: ["#3fd07f", "#fff3d6"] };
  const song = CHANNEL.find(v => v.id === id);
  return song && { top: voted ? "I voted" : "Watch this", title: song.title, under: song.artist, big: voted ? "+1" : "", colours: pairOf(id) };
}
module.exports = (req, res) => {
  const { id = "", vote, square } = req.query, what = wordsFor(String(id), vote !== undefined);
  if (!what) { res.setHeader("location", "/nxxtup.png?v=2"); return res.status(302).end(); }
  const png = new Resvg(draw(what, square !== undefined), { font }).render().asPng();
  res.setHeader("content-type", "image/png");
  res.setHeader("cache-control", "public, max-age=86400, s-maxage=2592000");
  res.status(200).end(png);
};
module.exports.draw = draw; module.exports.wordsFor = wordsFor;
