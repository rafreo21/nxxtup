// The picture that goes with a shared link: /card/<song>, /card/battle and /card/crew. Chat apps and X show it above
// the link, the Share sheet shows the square one, and the tall one goes to stories on Snapchat, Instagram and TikTok.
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
// The wide one is for chats and X, the square one is a small picture, and the tall one fills a phone's story,
// clear of the edges where Snapchat and Instagram put their buttons. It carries the address, as a story can lose the link.
const SHAPES = {
  wide: { W: 1200, H: 630, M: 64, edge: 64, small: 52, foot: 40, logo: 48, gap: 44, words: [300, 150], grow: 1.06 },
  square: { W: 400, H: 400, M: 28, edge: 28, small: 27, foot: 23, logo: 24, gap: 26, words: [190, 84], grow: .8 },
  tall: { W: 1080, H: 1920, M: 80, edge: 250, small: 84, foot: 58, logo: 76, gap: 96, words: [640, 196], grow: .6 }
};
function draw({ top, title, under, big, colours: [card, second] }, shape) {
  const { W, H, M, edge, small, foot, logo, gap, words, grow } = SHAPES[shape], wide = W - 2 * M;
  // The number, or a play sign, runs off the right side, behind the words
  const ink = big ? box(line(big, 0, 1000, 1000, { tight: -.06 })) : { x: 0, y: 1000, width: 800, height: 900 };
  const scale = Math.min(H * grow / ink.height, W * 1.02 / ink.width), size = 1000 * scale;
  const middle = shape === "tall" ? H * .4 : H / 2, x = W * 1.04 - (ink.x + ink.width) * scale, y = middle - (ink.y + ink.height / 2 - 1000) * scale;
  const { size: s, lines } = fit(title, wide, ...words), side = shape === "tall" ? W * .8 : H * .8; // the play sign's height
  let artist = foot; if (under) artist = Math.min(foot, foot * wide / box(line(under, 0, 500, foot, { bold: true })).width);
  const base = H - edge - logo - gap - (under ? foot * (shape === "tall" ? 1.7 : 1.35) : 0), left = shape === "tall" ? W * .34 : W * .52;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${shape === "square" ? '<clipPath id="c"><rect width="400" height="400" rx="26"/></clipPath><g clip-path="url(#c)">' : "<g>"}
<rect width="${W}" height="${H}" fill="${card}"/>${big ? line(big, x, y, size, { fill: second, tight: -.06 }) : `<path d="M${left} ${middle - side / 2}V${middle + side / 2}L${left + side * .9} ${middle}z" fill="${second}"/>`}
${line(top, M, edge + small * .74, small)}${lines.map((l, i) => line(l, M - s * .04, base - (lines.length - 1 - i) * s * .92, s)).join("")}
${under ? line(under, M, base + foot * (shape === "tall" ? 1.75 : 1.4), artist, { bold: true }) : ""}
<g transform="translate(${M} ${H - edge - logo}) scale(${logo / 100})">${LOGO}</g>${shape === "tall" ? line("nxxtup.vercel.app", W - M, H - edge - 16, 40, { bold: true, more: 'text-anchor="end"' }) : ""}</g></svg>`;
}
function wordsFor(id, voted) {
  if (id === "battle") return { top: "Beat a friend", title: "Can you beat my 3\u00a0songs?", big: "3", colours: ["#79aaff", "#f7b500"] };
  if (id === "crew") return { top: "Join my crew", title: "Your votes count here", big: "+1", colours: ["#3fd07f", "#fff3d6"] };
  const song = CHANNEL.find(v => v.id === id);
  return song && { top: voted ? "I voted" : "Watch this", title: song.title, under: song.artist, big: voted ? "+1" : "", colours: pairOf(id) };
}
module.exports = (req, res) => {
  const { id = "", vote, square, tall } = req.query, what = wordsFor(String(id), vote !== undefined);
  if (!what) { res.setHeader("location", "/nxxtup.png?v=2"); return res.status(302).end(); }
  const png = new Resvg(draw(what, tall !== undefined ? "tall" : square !== undefined ? "square" : "wide"), { font }).render().asPng();
  res.setHeader("content-type", "image/png");
  res.setHeader("cache-control", "public, max-age=86400, s-maxage=2592000");
  res.status(200).end(png);
};
module.exports.draw = draw; module.exports.wordsFor = wordsFor;
