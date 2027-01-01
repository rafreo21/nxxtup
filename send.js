"use strict";
// Sharing, and the "You called it" badge with its picture. Used by the main page and the profile page.
// ---- Sharing. Every Share button opens the same sheet of apps. A web page can only hand a phone's share menu
// a picture or a link and hope, as each app keeps what it likes: Snapchat and Instagram drop the link. So the apps
// with an address of their own get the link that way, and the link is copied as the sheet opens, ready to paste in a
// story. Snapchat has an address too, but it brings only a grey paperclip and never our picture (seen on an iPhone,
// 30 Dec 2026), so it gets the picture through the phone's menu. `file` is the picture, or a promise of it. Without
// one, api/card.js draws it. `back` goes to the sheet the button was in, as { text, go }.
const cardFile = async src => { const got = await (await fetch(src)).blob(); if (got.type !== "image/png") throw got; return new File([got], "nxxtup.png", { type: got.type }); };
const onPhone = () => /Android|iPhone|iPad|iPod/.test(navigator.userAgent) || apple;
async function copyLink(url) { try { await navigator.clipboard.writeText(url); return true; } catch { return false; } }
function shareIt(button, text, url, file, back) {
  const make = (tag, cls, more) => Object.assign(document.createElement(tag), { className: cls }, more), sent = encodeURIComponent, both = sent(`${text} ${url}`);
  const list = make("div", "places"), said = make("p", "said1"), art = icon => `<svg aria-hidden="true"${icon[0] === "i" ? ' class="ic"' : ""}><use href="#${icon}"/></svg>`;
  const app = (name, icon, href) => make("a", "", { href, target: "_blank", rel: "noopener", innerHTML: `${art(icon)}<span>${name}</span>` });
  const act = (name, icon, run) => { const b = make("button", "", { type: "button", innerHTML: `${art(icon)}<span>${name}</span>` }); b.addEventListener("click", run); return b; };
  const menu = what => navigator.share(what()).catch(() => {}); // closed without choosing
  const copy = act("Copy link", "i-copy", copied);
  // An iPhone only copies and only opens its menu straight after a tap, so nothing here waits first.
  async function copied() {
    const done = await copyLink(url);
    copy.lastChild.textContent = done ? "Copied" : "Copy link"; copy.classList.toggle("done", done);
    said.textContent = !done ? url : onPhone() ? "Link copied. In your story, paste it with Snapchat's paperclip or Instagram's link sticker." : "Link copied.";
  }
  // What goes with the link: the square one is at the top of the sheet, the tall one fills a story.
  const [, kind, id, voted] = new URL(url).pathname.split("/").concat(url.includes("?vote") ? "vote&" : ""), card = `/card/${kind === "s" ? id : kind}?${voted}`;
  const waiting = Promise.resolve(file || cardFile(card + "tall")); let ready = null;
  const send = () => ready && menu(() => ({ files: [ready] })), picture = act("Picture", "i-picture", send), snap = onPhone() && act("Snapchat", "s-snapchat", send);
  const sending = [picture, snap].filter(Boolean), can = navigator.share && navigator.canShare?.({ files: [new File([""], "a.png", { type: "image/png" })] });
  for (const b of sending) { b.hidden = !can; b.disabled = true; }
  waiting.then(f => { ready = f; for (const b of sending) b.disabled = false; }, () => { for (const b of sending) b.hidden = true; });
  said.setAttribute("role", "status");
  list.append(...[
    snap,
    app("WhatsApp", "s-whatsapp", `https://wa.me/?text=${both}`),
    picture,
    onPhone() && app("Messages", "i-chat", `sms:?&body=${both}`),
    app("X", "s-x", `https://x.com/intent/post?text=${sent(text)}&url=${sent(url)}`),
    app("Facebook", "s-facebook", `https://www.facebook.com/sharer/sharer.php?u=${sent(url)}`),
    copy, navigator.share && act("More", "i-more", () => menu(() => ({ text, url }))), said
  ].filter(Boolean));
  copied();
  // The top shows the picture that goes with the link
  const top = make("div", "who1");
  const pic = make("img", "sent", { alt: "", src: card + "square", onerror() { this.remove(); } });
  const title = make("h2", "", { id: "ptitle", tabIndex: -1, textContent: "Share" }), box = document.getElementById("panel"), put = (id, ...all) => document.getElementById(id).replaceChildren(...all);
  top.append(pic, title);
  if (back) { const b = make("button", "goback", { type: "button", innerHTML: `${art("i-back")}<span></span>` }); b.lastChild.textContent = back.text; b.addEventListener("click", back.go); top.prepend(b); }
  document.dispatchEvent(new Event("sharing")); // whatever the sheet was showing stops redrawing itself
  box.classList.remove("big"); box.classList.add("short"); delete box.dataset.of;
  put("whose", top); put("pbody", list); put("pfoot"); document.getElementById("pfoot").hidden = true;
  sheet.open(button); title.focus({ preventScroll: true });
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
      const longer = (lines[lines.length - 1] + " " + word).trim();
      if (lines[lines.length - 1] && c.measureText(longer).width > W - 2 * M) lines.push(word); else lines[lines.length - 1] = longer;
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

// ---- "You called it": a fan's vote came while the song was outside the Top 10, it got in, and another fan voted for it after them.
// The newest song gets the card. The rest sit behind "and 2 more", which opens them in the page's panel.
const calledWords = v => `I voted for ${v.title} before it hit the Top 10.`;
const calledButton = (text, icon, act, cls = "") => {
  const b = Object.assign(document.createElement("button"), { type: "button", className: cls });
  b.innerHTML = `<svg class="ic" aria-hidden="true"><use href="#i-${icon}"/></svg>`;
  if (cls.includes("quiet")) { b.title = text; b.setAttribute("aria-label", text); } else b.append(Object.assign(document.createElement("span"), { textContent: text }));
  b.addEventListener("click", act); return b;
};
const shareCalled = (v, back) => e => shareIt(e.currentTarget, calledWords(v), songUrl(v, true), badgeCard(v), back);
function drawCalled(box, all, more) {
  box.hidden = !all.length;
  const key = all.map(v => v.id).join();
  if (box.dataset.key === key) return;
  box.dataset.key = key;
  if (!all.length) return box.replaceChildren();
  const el = (tag, text, cls) => Object.assign(document.createElement(tag), { textContent: text ?? "", className: cls || "" }), v = all[0];
  const words = el("div", "", "words"), acts = el("div", "", "cardacts");
  words.append(el("h2", "You called it before the Top 10"), el("p", v.title, "big"), el("p", v.artist));
  acts.append(calledButton("Share", "share", shareCalled(v), "main"), calledButton("Save picture", "save", async () => saveFile(await badgeCard(v)), "quiet"));
  if (all.length > 1) { const b = el("button", `and ${all.length - 1} more`, "rest"); b.type = "button"; b.addEventListener("click", more); acts.append(b); }
  box.replaceChildren(Object.assign(new Image(), { src: "badge-yellow.webp", width: 104, height: 104, alt: "" }), words, acts);
}
function calledList(all, go) {
  const list = Object.assign(document.createElement("ol"), { className: "folk" });
  list.append(...all.map(v => {
    const li = document.createElement("li"), words = document.createElement("span");
    words.append(Object.assign(document.createElement("b"), { textContent: v.title }), v.artist);
    const b = calledButton(`Share ${v.title}`, "share", shareCalled(v, { text: "You called it", go }), "quiet");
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
