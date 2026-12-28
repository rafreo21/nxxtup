"use strict";
// Sharing, and the "You called it" badge with its picture. Used by the main page and the profile page.
// ---- Sharing. The device's own share menu comes first, with the picture if it takes one. Browsers
// without a menu get WhatsApp, X and a link. Those two only accept words and a link from a web page.
async function shareIt(button, text, url, file) {
  const open = button.parentElement.querySelector(".places");
  if (open) { open.remove(); button.setAttribute("aria-expanded", "false"); return; }
  if (navigator.share) {
    const all = { text: `${text} ${url}`, files: [file] };
    try { return await navigator.share(file && navigator.canShare?.(all) ? all : { text, url }); }
    catch (e) { if (e.name === "AbortError") return; } // closed on purpose. Anything else tries the list below
  }
  const list = Object.assign(document.createElement("div"), { className: "places" });
  const place = (name, icon, href) => {
    const a = Object.assign(document.createElement("a"), { href, target: "_blank", rel: "noopener" });
    a.innerHTML = `<svg aria-hidden="true"><use href="#s-${icon}"/></svg>${name}`; return a;
  };
  const copy = Object.assign(document.createElement("button"), { type: "button" });
  copy.innerHTML = '<svg class="ic" aria-hidden="true"><use href="#i-copy"/></svg><span role="status">Copy link</span>';
  copy.addEventListener("click", async () => {
    const said = copy.querySelector("span");
    try { await navigator.clipboard.writeText(url); said.textContent = "Copied"; } catch { said.textContent = url; }
  });
  const sent = encodeURIComponent;
  list.append(place("WhatsApp", "whatsapp", `https://wa.me/?text=${sent(text + " " + url)}`), place("X", "x", `https://x.com/intent/post?text=${sent(text)}&url=${sent(url)}`));
  if (button.id !== "cardShare") list.append(copy); // the vote card already has its own copy button
  button.setAttribute("aria-expanded", "true"); button.parentElement.append(list);
}
// Links go through /s/, so the preview in a chat app names the song. See api/link.js.
const songUrl = (v, voted) => `${location.origin}/s/${v.id}${voted ? "?vote" : ""}`;
// An iPhone would put a download in Files. Its share menu has "Save Image", which puts it in Photos.
const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
async function saveFile(file) {
  if (apple && navigator.canShare?.({ files: [file] })) {
    try { return await navigator.share({ files: [file] }); } catch (e) { if (e.name === "AbortError") return; }
  }
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(file), download: file.name }); a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
// The logo, with its bottom right corner at x, y
async function paintLogo(c, colour, x, y, height) {
  const logo = Object.assign(new Image(), { src: `logo-${colour}.svg` });
  try { await logo.decode(); } catch { return; }
  const width = height * logo.naturalWidth / logo.naturalHeight;
  c.drawImage(logo, x - width, y - height, width, height);
}
// The "I called it" card
async function paintBadge(v, on) {
  try { await Promise.all([document.fonts.load("900 200px Archivo"), document.fonts.load("600 50px Archivo")]); } catch {}
  const c = on.getContext("2d"), W = 1080, H = 1350, M = 80, Y = "#f7b500", K = "#15120c";
  const font = (weight, size) => { c.font = `${weight} ${size}px Archivo, "Helvetica Neue", Arial, sans-serif`; };
  const text = (s, x, y, weight, size, color, tight = 0) => {
    font(weight, size); c.fillStyle = color; if ("letterSpacing" in c) c.letterSpacing = tight * size + "px"; c.fillText(s, x, y);
  };
  const wrap = (s, weight, size, tight) => {
    font(weight, size); if ("letterSpacing" in c) c.letterSpacing = tight * size + "px";
    const lines = [""];
    for (const word of s.split(" ")) {
      const longer = (lines.at(-1) + " " + word).trim();
      if (lines.at(-1) && c.measureText(longer).width > W - 2 * M) lines.push(word); else lines[lines.length - 1] = longer;
    }
    return lines;
  };
  const fits = lines => lines.every(l => c.measureText(l).width <= W - 2 * M);
  if ("fontStretch" in c) c.fontStretch = "expanded";
  c.textBaseline = "alphabetic";
  c.fillStyle = Y; c.fillRect(0, 0, W, H);
  c.fillStyle = K; c.fillRect(0, H - 170, W, 170);
  text("I called it", M, 165, 800, 64, K, -.02);
  let size = 230, lines;
  do { size -= 8; lines = wrap(v.title, 900, size, -.04); } while (size > 70 && (lines.length > 3 || !fits(lines) || lines.length * size > 560));
  let y = 215 + size * .78;
  for (const l of lines) { text(l, M, y, 900, size, K, -.04); y += size * .94; }
  let small = 60, by;
  do { small -= 3; by = wrap(v.artist, 700, small, -.01); } while (small > 34 && by.length > 2);
  y += small * 1.2 - size * .7;
  for (const l of by) { text(l, M, y, 700, small, K, -.01); y += small * 1.2; }
  const badge = Object.assign(new Image(), { src: "badge-black.webp" });
  try { await badge.decode(); c.drawImage(badge, W - M - 310, 800, 350, 350); } catch {}
  text("My vote came before", M, H - 308, 700, 42, K); text("it reached the Top 10", M, H - 255, 700, 42, K);
  text(location.host, M, H - 75, 600, 38, "#fffaf0");
  await paintLogo(c, "yellow", W - M, H - 70, 62);
}
async function badgeCard(v) {
  const on = Object.assign(document.createElement("canvas"), { width: 1080, height: 1350 });
  await paintBadge(v, on);
  return new Promise(done => on.toBlob(b => done(new File([b], "i-called-it.png", { type: "image/png" })), "image/png"));
}

// ---- "You called it": a fan's vote came while the song was outside the Top 10, and others then took it in.
// The newest song gets the card. The rest sit behind "and 2 more", which opens them in the page's panel.
const calledWords = v => `I voted for ${v.title} before it hit the Top 10.`;
const calledButton = (text, icon, act, cls = "") => {
  const b = Object.assign(document.createElement("button"), { type: "button", className: cls });
  b.innerHTML = `<svg class="ic" aria-hidden="true"><use href="#i-${icon}"/></svg>`;
  if (cls.includes("quiet")) { b.title = text; b.setAttribute("aria-label", text); } else b.append(Object.assign(document.createElement("span"), { textContent: text }));
  b.addEventListener("click", act); return b;
};
const shareCalled = v => async e => { const b = e.currentTarget; shareIt(b, calledWords(v), songUrl(v, true), await badgeCard(v)); };
function drawCalled(box, all, more) {
  box.hidden = !all.length;
  const key = all.map(v => v.id).join();
  if (box.dataset.key === key) return; // an open share menu stays open
  box.dataset.key = key;
  if (!all.length) return box.replaceChildren();
  const el = (tag, text, cls) => Object.assign(document.createElement(tag), { textContent: text ?? "", className: cls || "" }), v = all[0];
  const words = el("div", "", "words"), acts = el("div", "", "cardacts");
  words.append(el("h2", "You called it before the Top 10"), el("p", v.title, "big"), el("p", v.artist));
  acts.append(calledButton("Share", "share", shareCalled(v), "main"), calledButton("Save picture", "save", async () => saveFile(await badgeCard(v)), "quiet"));
  if (all.length > 1) { const b = el("button", `and ${all.length - 1} more`, "rest"); b.type = "button"; b.addEventListener("click", more); acts.append(b); }
  box.replaceChildren(Object.assign(new Image(), { src: "badge-yellow.webp", width: 104, height: 104, alt: "" }), words, acts);
}
function calledList(all) {
  const list = Object.assign(document.createElement("ol"), { className: "folk" });
  list.append(...all.map(v => {
    const li = document.createElement("li"), words = document.createElement("span");
    words.append(Object.assign(document.createElement("b"), { textContent: v.title }), v.artist);
    const b = calledButton(`Share ${v.title}`, "share", shareCalled(v), "quiet");
    li.append(words, b); return li;
  }));
  return list;
}

// ---- A fan's battle and crew in one line each, the same on the Top 10 and the profile
const teamLine = {
  // Everyone they are playing now, or else the ones they have played. The row shows the first.
  playing(battles) { const all = battles.filter(b => b.friend), now = all.filter(b => b.state !== "over"); return now.length ? now : all; },
  battle(b, friends = 1) {
    if (!b) return ["Beat a friend", "Pick 3 songs each"];
    if (!b.friend) return ["Waiting for a friend", "Send them your link"];
    const over = b.state === "over"; if (friends > 1) return [`You v ${friends} friends`, over ? "Battles finished" : "See who's ahead"];
    const who = b.friend.name || "Your friend", [you, them] = this.points(b);
    if (b.state === "soon") return [`You and ${who}`, "Battle starts Monday"];
    return [you === them ? (over ? "It's a draw" : `Level with ${who}`) : you > them ? (over ? `You beat ${who}` : `Ahead of ${who}`) : over ? `${who} won` : `${who} is ahead`, over ? "Battle finished" : "Battle ends Sunday"];
  },
  crew: c => c ? [c.name, `Crew backing ${c.artist}`] : ["Start a crew", "Back an artist together"],
  points: b => [b.songs, b.friend.songs].map(songs => songs.reduce((n, s) => n + s.points, 0)),
  // The number at the end of each row, always with what it counts. It is the score with one friend, and people otherwise.
  number(kind, x, friends = 1) {
    if (kind === "crew") return x ? teamNumber(new Intl.NumberFormat("en-GB", { notation: "compact" }).format(x.fans), x.fans === 1 ? "person" : "people") : null;
    if (!x?.friend) return null;
    const [you, them] = this.points(x); return friends === 1 && x.state !== "soon" && you + them ? teamNumber(`${you}:${them}`, "points") : teamNumber(friends, friends === 1 ? "friend" : "friends");
  }
};
function teamNumber(n, of) {
  const d = Object.assign(document.createElement("strong"), { textContent: n });
  d.append(" ", Object.assign(document.createElement("small"), { textContent: of })); return d;
}
function teamFaces(people) {
  const all = Object.assign(document.createElement("span"), { className: "stack" }); all.setAttribute("aria-hidden", "true");
  all.append(...people.map(x => {
    const d = Object.assign(document.createElement("i"), { className: "mug", textContent: x.photo ? "" : [...(x.name || "?")][0].toUpperCase() });
    if (x.photo) d.append(Object.assign(new Image(), { src: x.photo, alt: "" })); return d;
  }));
  return all;
}
