"use strict";
// Friend battles, crews and the "I called it" badge, under the video on the Top 10 page. The profile page uses the
// same rows and sheets for battles and crews, and gives this file what app.js gives it on the Top 10 page.
// The server does the scoring and decides who may see what. This only draws it.
(() => {
  const make = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls || "", textContent: text ?? "" });
  const p = (text, cls) => make("p", cls, text);
  const button = (text, act, { main, ic, on } = {}) => {
    const b = make("button", main ? "main" : "");
    b.type = "button"; if (ic) b.innerHTML = `<svg class="ic" aria-hidden="true"><use href="#i-${ic}"/></svg>`;
    b.append(make("span", "", text)); b.addEventListener("click", act);
    if (on !== undefined) b.setAttribute("aria-pressed", on);
    return b;
  };
  const acts = (...all) => { const d = make("div", "cardacts"); d.append(...all.flat().filter(Boolean)); return d; };
  const field = (label, el) => { const l = make("label", "", label); l.append(el); return l; };
  const bare = (hint, el) => { el.placeholder = hint; el.setAttribute("aria-label", hint); return el; }; // the hint sits inside, still read out
  const fields = (...all) => { const d = make("div", "fields"); d.append(...all); return d; };
  const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const chart = $("ten"); // only the Top 10 page has the chart, the badge and the other votes
  const invited = { battle: params.get("battle"), crew: params.get("crew") };

  let data = null, busy = false;
  async function call(job, body = {}) {
    let res, answer;
    try {
      res = await fetch("api/social", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, do: job, voter, ...thisDevice() }) });
      answer = await res.json();
    } catch { throw new Error("That did not work. Try again."); }
    if (!res.ok) throw Object.assign(new Error(answer.error), { status: res.status, need: answer.need });
    if (answer.out) { signOut(); throw new Error("This device was disconnected."); }
    data = answer; window.heard?.(answer); return answer;
  }
  // A panel redraws itself, and says what went wrong in its own words. `keep` holds what was typed.
  function panel(id, view) {
    const el = $(id); let wrong = "";
    const show = () => {
      const [title, ...inside] = view();
      const all = inside.flat().filter(Boolean), row = title.nodeType && title;
      el.classList.toggle("celled", !!row);
      if (row) {
        // The row itself stays, so the sheet can hand the keyboard back to it.
        if (el.firstChild?.className !== "cell") el.replaceChildren(Object.assign(make("button", "cell"), { type: "button" }));
        const cell = el.firstChild; cell.replaceChildren(...row.childNodes); cell.onclick = () => row.open(cell);
        while (cell.nextSibling) cell.nextSibling.remove();
        el.append(...all); el.classList.remove("team");
        if (wrong) { const w = p(wrong, "wrong"); w.setAttribute("role", "alert"); el.append(w); }
        wrong = ""; return;
      }
      el.replaceChildren(make("h2", "", title), ...all);
      el.classList.toggle("team", all.some(x => x.className === "score"));
      if (wrong) { const w = p(wrong, "wrong"); w.setAttribute("role", "alert"); el.append(w); }
      wrong = "";
    };
    // Runs one tap at a time, then redraws and moves the keyboard to the new heading.
    show.after = async act => {
      if (busy) return;
      busy = true; el.setAttribute("aria-busy", "true");
      try { await act(); } catch (e) { wrong = e.message; }
      busy = false; el.removeAttribute("aria-busy"); drawAll();
      const h = el.querySelector("h2, .cell"); if (h.matches("h2")) h.tabIndex = -1; h.focus({ preventScroll: true });
      if (h.getBoundingClientRect().top < 0) h.scrollIntoView({ block: "start" });
    };
    return show;
  }
  const link = (kind, id) => `${location.origin}/${kind}/${id}`;

  // The yellow block that starts a battle or crew card: a number and what it counts, or a picture.
  function block(n, text, icon) {
    const d = make("div", "score"), short = icon ? "" : new Intl.NumberFormat("en-GB", { notation: "compact" }).format(n);
    if (icon) d.innerHTML = `<svg class="ic" aria-hidden="true"><use href="#i-${icon}"/></svg>`;
    else d.append(make("b", short.length > 3 ? "long" : short.length > 2 ? "mid" : "", short), make("span", "", text));
    return d;
  }
  const back = text => p(text, "back");
  // One row: who, what is going on, and the score. `open` runs when it is tapped.
  function cell(kind, people, x, open, friends = 1) {
    const d = make("div"), words = make("span", "says2"), [title, text] = teamLine[kind](x, friends), n = teamLine.number(kind, x, friends);
    words.append(make("b", "", title), make("span", "", text)); d.append(teamFaces(people), words);
    if (n) d.append(n);
    d.insertAdjacentHTML("beforeend", '<svg class="ic" aria-hidden="true"><use href="#i-on"/></svg>');
    d.open = open; return d;
  }
  // ---- The sheet with the whole battle or crew. `detail` says which one is showing, so it can be redrawn.
  let detail = null;
  function more(kind, from) {
    const x = kind === "battle" ? battleMore() : crewMore(); if (!x) return sheet.close(true);
    const fresh = detail !== kind, at = fresh ? 0 : $("pbody").scrollTop, held = !fresh && $("panel").contains(document.activeElement);
    detail = kind;
    const title = Object.assign(make("h2", "", x.title), { id: "ptitle", tabIndex: -1 }), words = make("div");
    words.append(title, p(x.sub)); $("whose").replaceChildren(...(kind === "battle" ? [words, x.top] : [x.top, words]).filter(Boolean));
    $("pbody").replaceChildren(...x.inside.flat().filter(Boolean));
    $("pfoot").hidden = false; $("pfoot").replaceChildren(acts(x.acts));
    $("panel").classList.add("short", "big"); $("panel").dataset.of = kind;
    sheet.open(from || $(kind).querySelector(".cell")); $("pbody").scrollTop = at;
    if (fresh || held) title.focus({ preventScroll: true });
  }
  // Runs one tap in the sheet, then redraws it. What went wrong shows above the buttons.
  const inSheet = act => async () => {
    if (busy) return;
    busy = true; $("panel").setAttribute("aria-busy", "true"); let wrong = "";
    try { await act(); } catch (e) { wrong = e.message; }
    busy = false; $("panel").removeAttribute("aria-busy"); drawAll();
    if (wrong) { const w = p(wrong, "wrong"); w.setAttribute("role", "alert"); $("pfoot").prepend(w); }
  };
  document.addEventListener("sharing", () => { detail = null; });
  $("panel").addEventListener("close", () => { if (!$("panel").open) { detail = null; $("panel").classList.remove("big"); } });

  // ---- Battles
  let chosen = [], open = null, invite = null;
  // A tall panel with the fan's picture and name on top, then what to fill in, then one button.
  // Their name is only asked for when there isn't one that works. `inside` makes the middle and is given
  // a way to set the note and switch the button on. `send` does the work. Without it there is no button.
  // Someone without a name and email here gives those first, once.
  function fill(e, title, all) {
    const from = e.currentTarget, { label, seen, inside, send, under, extra, sub, last } = all, again = () => fill({ currentTarget: from }, title, all);
    if (send && !signedUp()) return askSheet(from, { title: "First, sign up", button: "Next", then: again });
    detail = null; $("panel").classList.remove("short", "big");
    const known = data?.name || store.get("name", ""), body = $("pbody"), wrong = p("", "wrong"), note = p("");
    const input = Object.assign(make("input"), { value: known, maxLength: 20, autocomplete: "given-name", name: "given-name" });
    const ask = fields(bare("First name", input));
    const go = send && button(label, async () => {
      if (busy) return;
      if (!input.value.trim()) { wrong.textContent = "Add your first name."; ask.hidden = false; input.focus(); return; }
      busy = true; wrong.textContent = ""; $("panel").setAttribute("aria-busy", "true");
      try {
        await send(input.value); store.set("name", input.value.trim());
        drawAll(); more(under, $(under).querySelector(".cell") || from);
      } catch (e) {
        if (e.need) { store.set("fan", false); busy = false; $("panel").removeAttribute("aria-busy"); return again(); } // removed on another device
        wrong.textContent = e.message;
        if (/first name/i.test(e.message)) { ask.hidden = false; input.focus(); }
      }
      busy = false; $("panel").removeAttribute("aria-busy");
    }, { main: true });
    const mark = (text, ready) => { note.textContent = text; if (go) go.disabled = !ready; };
    const head = Object.assign(make("h2", "", title), { id: "ptitle", tabIndex: -1 }), words = make("div"), foot = make("div");
    words.append(head); if (sub || (known && !extra)) words.append(p(sub || known));
    $("whose").replaceChildren(...(known && !extra ? [face({ name: known, photo: data?.photo })] : []), words);
    ask.hidden = !!known || !go; note.setAttribute("role", "status"); wrong.setAttribute("role", "alert");
    body.replaceChildren(ask, ...inside(mark)); if (go) foot.append(note, go);
    $("pfoot").hidden = !go && !last; $("pfoot").replaceChildren(...(go ? [wrong, p(`${seen} 13+`, "small"), foot] : last ? [last] : []));
    sheet.open(from); body.scrollTop = 0; head.focus({ preventScroll: true });
  }
  // Rows with a tick, 15 at a time, and a search that looks through all of them, showing or not.
  // "More" adds to the same list.
  const plain = s => s.normalize("NFD").replace(/[^\p{L}\p{N} ]/gu, "").toLowerCase();
  function rows(all, { find, more, none }, { key, big, small, on, tap }) {
    const list = make("ol", "songs3"), empty = p(none, "none3"), bar = make("label", "find3");
    const input = Object.assign(make("input"), { type: "search", placeholder: find, autocomplete: "off", enterKeyHint: "search" });
    let shown = 0, found = all;
    const mark = () => { for (const b of list.querySelectorAll("button")) { const [is, off] = on(b.dataset.id); b.setAttribute("aria-pressed", is); b.disabled = !!off; } };
    const add = () => {
      list.append(...found.slice(shown, shown + 15).map(x => {
        const li = make("li"), b = make("button"), words = make("span"), dot = make("i");
        b.type = "button"; b.dataset.id = key(x); dot.innerHTML = '<svg class="ic" aria-hidden="true"><use href="#i-tick"/></svg>';
        words.append(make("b", "", big(x)), small ? make("span", "", small(x)) : ""); b.append(words, dot); li.append(b);
        b.addEventListener("click", () => {
          tap(b.dataset.id); mark();
          if (matchMedia("(pointer:coarse)").matches && document.activeElement.matches("input")) document.activeElement.blur(); // puts the phone's keyboard away
        });
        return li;
      }));
      shown += 15; next.hidden = shown >= found.length; mark();
    };
    const next = button(more, () => { add(); list.children[shown - 15]?.firstChild.focus({ preventScroll: true }); });
    input.setAttribute("aria-label", find); empty.setAttribute("role", "status");
    input.addEventListener("input", () => {
      const words = plain(input.value).split(" ").filter(Boolean);
      found = all.filter(x => { const text = plain(`${big(x)} ${small ? small(x) : ""}`); return words.every(w => text.includes(w)); });
      shown = 0; list.replaceChildren(); add(); empty.textContent = found.length ? "" : none;
    });
    input.addEventListener("keydown", e => { if (e.key === "Enter") input.blur(); else if (e.key === "Escape" && input.value) e.stopPropagation(); });
    bar.innerHTML = '<svg class="ic" aria-hidden="true"><use href="#i-find"/></svg>'; bar.append(input);
    next.className = "more3"; add(); empty.textContent = "";
    return [bar, list, empty, next];
  }
  // What is picked stays picked when the panel closes, until the battle is sent.
  const pickSongs = (e, { label, seen, send }) => fill(e, "Pick 3 songs", {
    label, seen, under: "battle", send: async name => { await send(name); chosen = []; },
    inside: mark => {
      const count = () => mark(`${chosen.length} of 3`, chosen.length === 3);
      count();
      return rows([...new Set([...chosen, ...ranking()].map(byId).filter(Boolean).concat(ALL))], { find: "Search songs or artists", more: "More songs", none: "No songs found." }, {
        key: v => v.id, big: v => v.title, small: v => v.artist,
        on: id => [chosen.includes(id), !chosen.includes(id) && chosen.length === 3],
        tap: id => { chosen = chosen.includes(id) ? chosen.filter(x => x !== id) : [...chosen, id]; count(); }
      });
    }
  });
  // Someone's picture, or their first letter
  function face(who) {
    const d = make("div", "mug", who.photo ? "" : [...(who.name || "?")][0].toUpperCase());
    if (who.photo) d.append(Object.assign(make("img"), { src: who.photo, alt: "" })); else d.setAttribute("aria-hidden", "true");
    return d;
  }
  // Reporting takes someone's picture down for good, so it asks once more. `body` says whose, `after` runs once it is gone.
  function report(body, after) {
    const b = button("Report picture", async () => {
      const words = b.querySelector("span");
      if (!b.dataset.sure) { b.dataset.sure = 1; words.textContent = "Take it down?"; return; }
      b.disabled = true;
      try { await call("report", body); b.remove(); after(); }
      catch (e) { b.disabled = false; words.textContent = e.message; }
    });
    b.className = "report"; return b;
  }
  // ---- Someone's profile: picture, name, socials and the last three songs they voted for. Nothing to change here.
  // `back` goes to the list it was opened from. `none` is said when they share nothing more with this fan.
  function view(from, x, { body, back, none }) {
    detail = null; $("panel").classList.remove("big");
    const head = make("div", "who1"), name = Object.assign(make("h2", "", x.name || "Your friend"), { id: "ptitle", tabIndex: -1 }), inside = [];
    head.append(face(x), name);
    const at = SOCIALS.links(x.socials, x.name || "Your friend"), songs = (x.likes || []).map(byId).filter(Boolean).slice(0, 3);
    if (at) inside.push(at);
    if (songs.length) {
      const list = make("ol", "liked");
      list.append(...songs.map(v => {
        const li = make("li"), go = make("button"), words = make("span"); go.type = "button";
        words.append(make("b", "", v.title), make("span", "", v.artist)); go.append(words);
        go.insertAdjacentHTML("beforeend", '<svg class="ic" aria-hidden="true"><use href="#i-play"/></svg>');
        go.addEventListener("click", () => play(v, "tap")); li.append(go); return li;
      }));
      inside.push(make("h3", "", "Last voted for"), list);
    }
    if (!inside.length) inside.push(p(none || "No songs or socials yet."));
    if (x.photo) inside.push(report(body, () => { x.photo = null; head.firstChild.replaceWith(face(x)); drawAll(); name.focus({ preventScroll: true }); }));
    if (back) { const b = button(back.text, back.go, { ic: "back" }); b.className = "goback"; head.prepend(b); }
    $("whose").replaceChildren(head); $("pbody").replaceChildren(...inside); $("pfoot").hidden = true; $("panel").classList.add("short");
    sheet.open(from); $("pbody").scrollTop = 0; name.focus({ preventScroll: true });
  }
  // A name and picture that open the profile
  function peek(x, open) {
    const b = make("button", "peek"); b.type = "button"; b.append(face(x), make("b", "", x.name || "Your friend"));
    b.insertAdjacentHTML("beforeend", '<svg class="ic" aria-hidden="true"><use href="#i-on"/></svg>');
    b.setAttribute("aria-label", `View ${x.name || "your friend"}'s profile`); b.setAttribute("aria-haspopup", "dialog");
    b.addEventListener("click", e => open(e.currentTarget)); return b;
  }
  const sum = songs => songs.reduce((n, s) => n + s.points, 0);
  const take = e => pickSongs(e, {
    label: "Take the battle", seen: `You and ${invite.friend.name || "your friend"} will see each other's name, picture, socials and the last songs you voted for.`,
    send: async name => { open = (await call("take", { id: invite.id, name, songs: chosen })).id; invite = null; }
  });
  const begin = e => pickSongs(e, {
    label: "Get my link", seen: "Your link shows your name and picture. Once a friend plays, you both see each other's socials and the last songs you voted for.",
    send: async name => { open = (await call("challenge", { name, songs: chosen })).id; }
  });
  function battleView() {
    if (invite?.state === "invite") {
      const who = invite.friend.name || "A friend";
      const from = make("div", "sender");
      if (invite.friend.photo) from.append(face(invite.friend), report({ id: invite.id }, () => { invite.friend.photo = null; drawBattle(); }));
      return [`${who} challenged you`, block(3, "songs each"), back("Highest in the chart wins"), invite.friend.photo && from,
        acts(button("Pick 3 songs", take, { main: true }), button("Not now", () => { invite = null; drawBattle(); }))];
    }
    const lost = invite?.state === "gone" && "That battle has ended.";
    const all = teamLine.playing(data.battles), b = all[0] || data.battles[0], f = b?.friend;
    return [cell("battle", [data.name ? data : { name: "?" }, f || { name: b ? "?" : "+" }], b, from => b ? more("battle", from) : begin({ currentTarget: from }), all.length || 1),
      lost && p(lost, "small")];
  }
  function battleMore() {
    if (invite?.state === "invite") {
      const who = invite.friend.name || "A friend", pic = make("div", "sender");
      if (invite.friend.photo) pic.append(face(invite.friend), report({ id: invite.id }, () => { invite.friend.photo = null; drawAll(); }));
      return { title: `${who} challenged you`, sub: "Highest in the chart wins", top: null, inside: [invite.friend.photo && pic, p("Pick 3 songs. The higher they climb, the more points you get.", "small")],
        acts: [button("Pick 3 songs", () => take({ currentTarget: $("battle").querySelector("button") }), { main: true }), button("Not now", () => sheet.close())] };
    }
    const b = data.battles.find(b => b.id === open) || teamLine.playing(data.battles)[0] || data.battles[0]; if (!b) return null;
    const tabs = data.battles.length > 1 && make("div", "kinds");
    if (tabs) {
      tabs.setAttribute("role", "group"); tabs.setAttribute("aria-label", "Your battles");
      tabs.append(...data.battles.map(x => button(x.friend ? x.friend.name || "Friend" : "Waiting", () => { open = x.id; drawAll(); }, { on: x === b })));
    }
    const fresh = button("New battle", begin); fresh.className = "leave";
    const send = main => button("Share", e => shareIt(e.currentTarget, "I've picked my Top 3 on Nxxtup. Think yours can beat it?", link("battle", b.share || b.id), null, { text: "Battle", go: () => more("battle") }), { main, ic: "share" });
    if (!b.friend) {
      const pic = !data.photo && make("div", "sender"); if (pic) pic.append(mine("Add your picture"));
      return { title: "Send it to a friend", sub: "One link, for all your friends", inside: [tabs, songList(b.songs.map(s => ({ id: s.id }))), pic],
        acts: [send(true), fresh] };
    }
    const who = b.friend.name || "Your friend", you = sum(b.songs), them = sum(b.friend.songs), over = b.state === "over", soon = b.state === "soon";
    // The scoreboard: both pictures with the score between them
    const top = make("div", "board"), score = make("strong", "", soon ? "vs" : `${you}:${them}`), theirs = peek({ ...b.friend, name: who }, from => view(from, b.friend, { body: { id: b.id }, back: { text: "Battle", go: () => more("battle") } })), yours = make("div", "peek");
    if (!soon) { score.setAttribute("role", "img"); score.setAttribute("aria-label", `You ${count(you, "point")}, ${who} ${count(them, "point")}`); }
    yours.append(face(data), make("b", "", "You")); top.append(yours, score, theirs);
    const two = make("div", "versus"); two.append(songList(b.songs, "Your songs"), songList(b.friend.songs, `${who}'s songs`));
    return {
      top, title: teamLine.battle(b)[0], sub: over ? "Finished" : soon ? "Starts Monday" : "Ends Sunday", inside: [tabs, two],
      acts: [over ? button("Rematch", begin, { main: true }) : button("Vote for my songs", () => {
        if (!chart) return location.assign(`./?see=vote&songs=${b.songs.map(s => s.id)}`);
        sheet.close(true); toHearts(b.songs.map(s => s.id));
      }, { main: true, ic: "keep" }), !over && b.share && send(), !over && fresh].filter(Boolean)
    };
  }
  // To the first of these songs that is in the chart and has no vote from this fan yet
  function toHearts(ids) {
    const hearts = ids.map(id => chart.querySelector(`.heart[data-id="${CSS.escape(id)}"]`)).filter(Boolean);
    const to = hearts.find(h => h.getAttribute("aria-pressed") !== "true") || hearts[0] || chart.querySelector(".heart");
    to?.scrollIntoView({ block: "center", behavior: "smooth" }); to?.focus({ preventScroll: true });
  }
  // Three songs, with the points each one has
  function songList(songs, name) {
    const list = make("ol", "picks3"); if (name) list.setAttribute("aria-label", name);
    list.append(...songs.map(s => {
      const li = make("li"), v = byId(s.id), words = make("span");
      words.append(make("b", "", v?.title || "A song that has left"), make("span", "", s.points === undefined ? v?.artist || "" : s.place ? `No. ${s.place}` : "Outside"));
      if (s.points !== undefined) { const i = make("i", s.points ? "" : "none", s.points); i.setAttribute("aria-label", count(s.points, "point")); i.setAttribute("role", "img"); li.append(i); }
      li.append(words); return li;
    }));
    return list;
  }
  function mine(text) {
    if (chart) return Object.assign(make("a", "more", text), { href: "profile.html" });
    const b = button(text, () => $("file").click()); b.className = "more"; return b;
  }
  const drawBattle = panel("battle", battleView);

  // The list itself belongs to app.js, which keeps it up to date. It only moves into the panel and back.
  if (chart) {
    $("others").addEventListener("click", e => fill(e, "Your other votes", { extra: true, seen: "", inside: () => [$("mine")] }));
    $("panel").addEventListener("close", () => { if ($("panel").contains($("mine"))) $("keptMine").append($("mine")); });
    new MutationObserver(() => { if (!$("mine").firstChild && $("panel").contains($("mine"))) sheet.close(); }).observe($("mine"), { childList: true });
  }

  // ---- Crews
  // Artists with the most songs here come first, then by name.
  const played = ALL.flatMap(credited).reduce((n, a) => n.set(a, (n.get(a) || 0) + 1), new Map());
  const artists = [...played.keys()].sort((a, b) => played.get(b) - played.get(a) || a.localeCompare(b));
  const form = { name: "", artist: "" };
  let look = null;
  const SEEN = "Everyone with the crew's link sees your name and picture. Members also see the last songs you voted for and your socials.";
  // Up to five small pictures on top of each other, then "Ada, Tolu and 12 others". Tapping them shows who is who.
  function crowd(c) {
    const b = make("button", "crowd"), stack = make("span", "stack"), rest = c.fans - Math.min(2, c.people.length);
    const named = c.people.slice(0, 2).map((x, i) => x.you ? (i ? "you" : "You") : x.name);
    if (rest) named.push(`${rest.toLocaleString("en-GB")} ${named.length ? (rest === 1 ? "other" : "others") : (rest === 1 ? "fan" : "fans")}`);
    b.type = "button"; stack.append(...c.people.map(face));
    b.append(stack, make("span", "", c.fans === 1 && c.people[0]?.you ? "Just you so far" : named.length < 2 ? named[0] : `${named.slice(0, -1).join(", ")} and ${named.at(-1)}`));
    b.insertAdjacentHTML("beforeend", '<svg class="ic" aria-hidden="true"><use href="#i-on"/></svg>');
    const list = from => fill({ currentTarget: from }, c.name, { extra: true, sub: `${count(c.votes, "vote")} for ${c.artist} this week`, inside: () => [people(c, list, from)], last: false });
    b.addEventListener("click", e => list(e.currentTarget));
    b.disabled = !c.people.length; return b;
  }
  // Leaving sits in the panel, out of the way, and asks once more.
  function leave() {
    const b = button("Leave crew", async () => {
      const words = b.querySelector("span");
      if (!b.dataset.sure) { b.dataset.sure = 1; words.textContent = "Tap again to leave"; return; }
      b.disabled = true;
      try { await call("leave"); sheet.close(true); drawAll(); $("crew").querySelector(".cell")?.focus({ preventScroll: true }); }
      catch (e) { b.disabled = false; words.textContent = e.message; }
    });
    b.className = "leave"; return b;
  }
  function people(c, list, from) {
    const all = make("ol", "folk"), rest = c.fans - c.people.length, inside = c.id === data.crew?.id;
    all.append(...c.people.map(x => {
      const li = make("li");
      if (x.you) li.append(face(x), make("b", "", "You"));
      else li.append(peek(x, () => view(from, x, {
        body: { crew: c.id, who: x.who }, back: { text: c.name, go: () => list(from) },
        none: !inside ? "Members can see each other's songs and socials." : x.likes ? "" : "Songs and socials are hidden."
      })));
      return li;
    }));
    if (rest) all.append(make("li", "", `And ${rest.toLocaleString("en-GB")} more`));
    return all;
  }
  const start = e => fill(e, "Start a crew", {
    label: "Start", seen: SEEN, under: "crew",
    send: async first => { await call("start", { ...form, first, open: true }); form.name = form.artist = ""; },
    inside: mark => {
      const name = Object.assign(make("input"), { value: form.name, maxLength: 30, autocomplete: "off", enterKeyHint: "done" });
      const check = () => mark(form.artist ? `Backing ${form.artist}` : "", form.name.trim() && form.artist);
      name.addEventListener("input", () => { form.name = name.value; check(); }); check();
      return [fields(bare("Crew name, e.g. Sunday Jollof", name)), ...rows(form.artist ? [...new Set([form.artist, ...artists])] : artists, { find: "Search artist you back", more: "More artists", none: "No artists found." }, {
        key: a => a, big: a => a, on: a => [a === form.artist], tap: a => { form.artist = a; check(); }
      })];
    }
  });
  // Votes start again every Monday, so they always say which week they are from.
  const backing = c => `Backing ${c.artist}${c.votes ? `. ${count(c.votes, "vote")} this week` : ""}`;
  const enter = first => call("join", { id: look.id, first, open: true }).then(() => { look = null; });
  function join(e) {
    const from = $("panel").open ? $("crew").querySelector("button") : e.currentTarget, go = async first => { await drawCrew.after(() => enter(first)); more("crew", $("crew").querySelector("button")); };
    if (!signedUp()) return askSheet(from, { title: `Join ${look.name}`, button: "Join", then: () => { sheet.close(true); go(store.get("name", "")); } });
    if (data.name) { sheet.close(true); return go(); }
    fill({ currentTarget: from }, `Join ${look.name}`, { label: "Join", seen: SEEN, under: "crew", send: enter, inside: mark => { mark("", true); return []; } });
  }
  function crewView() {
    const c = data.crew;
    if (look && look.id !== c?.id) { // came with a crew's link
      return [`Join ${look.name}?`, block(look.fans, look.fans === 1 ? "person" : "people"), back(backing(look)), crowd(look),
        p(`Your votes for their songs count for the crew.${c ? ` You'll leave ${c.name}.` : ""} ${SEEN} 13+`, "small"),
        acts(button("Join", join, { main: true }),
          button("Not now", () => { look = null; drawCrew(); }))];
    }
    if (!c) return [cell("crew", [data.name ? data : { name: "?" }, { name: "+" }], null, from => start({ currentTarget: from }))];
    return [cell("crew", c.people.slice(0, 2), c, from => more("crew", from)), !c.unseen && (c.closed || told) && tellCrew()];
  }
  const short = n => new Intl.NumberFormat("en-GB", { notation: "compact" }).format(n);
  function crewMore() {
    const c = data.crew;
    if (look && look.id !== c?.id) return { title: `Join ${look.name}?`, sub: backing(look), top: block(look.fans, look.fans === 1 ? "person" : "people"),
      inside: [p(`Your votes for their songs count for the crew.${c ? ` You'll leave ${c.name}.` : ""} ${SEEN} 13+`, "small"), people(look, () => more("crew"), null)],
      acts: [button("Join", join, { main: true }), button("Not now", () => sheet.close())] };
    if (!c) return null;
    return {
      top: block(c.fans, c.fans === 1 ? "person" : "people"), title: c.name, sub: backing(c),
      inside: [c.unseen && p(`Only you see your name here. ${SEEN} 13+`, "small"), people(c, () => more("crew"), null)],
      acts: [button("Invite", e => shareIt(e.currentTarget, `Join ${c.name} on Nxxtup. We're backing ${c.artist}.`, link("crew", c.id), null, { text: c.name, go: () => more("crew") }), { main: true, ic: "share" }),
        c.unseen && button("Show my name", inSheet(() => call("join", { id: c.id, first: data.name || undefined, open: true }))), leave()]
    };
  }
  // Told once, for those who joined before crewmates saw songs and socials. Theirs show only after this note has
  // been on their screen. It stays for the rest of the visit.
  let told = false;
  function tellCrew() {
    const note = make("p", "small"), off = make("a", "", "Change");
    off.href = "profile.html#edit"; if (!chart) off.addEventListener("click", e => { e.preventDefault(); $("edit").click(); }); note.append("Your crew can now see your socials and last 3 votes. ", off);
    if (!told) new IntersectionObserver((seen, eye) => {
      if (told || document.hidden || !seen.some(x => x.isIntersecting)) return;
      eye.disconnect(); told = true; call("show", { open: true, told: true }).catch(() => { told = false; });
    }, { threshold: 1 }).observe(note);
    return note;
  }
  const drawCrew = panel("crew", crewView);

  // ---- The badge. send.js draws it, so it looks the same on the profile page.
  function drawBadge() {
    const all = data.called.map(c => byId(c.song)).filter(Boolean);
    const list = from => fill({ currentTarget: from }, "You called it", { extra: true, seen: "", inside: () => [calledList(all, () => list(from))] });
    drawCalled($("called"), all, e => list(e.currentTarget));
  }

  function drawAll() { if (!data) return; if (chart) { $("social").hidden = false; drawBadge(); } drawBattle(); drawCrew(); if (detail && $("panel").open) more(detail); }
  // Called when the Top 10 opens and after each vote.
  let looked = false;
  // The start screen moves the page as it goes, so a panel opened before that would sit over the video.
  const switchedOn = () => new Promise(done => { const look = () => document.body.classList.contains("open") ? setTimeout(done, 350) : setTimeout(look, 50); look(); });
  async function refresh() {
    if (busy) return;
    const first = !looked;
    try {
      if (!looked) {
        if (invited.battle) { const { battle } = await call("battle", { id: invited.battle }); if (battle.songs) open = battle.id; else invite = battle; }
        if (invited.crew) look = (await call("crew", { id: invited.crew })).invite;
      }
      if (looked || !(invited.battle || invited.crew)) await call("me");
      looked = true;
    } catch { return; } // the rest of the page works without it
    drawAll();
    // Someone who came with a link sees the invitation at once, with its button in reach on any phone.
    if (first && (invited.battle || invited.crew)) await switchedOn();
    if (first && !$("panel").open) { if (invite?.state === "invite") more("battle", $("battle").querySelector("button")); else if (look && look.id !== data.crew?.id) more("crew", $("crew").querySelector("button")); }
    if (see === "vote") { see = null; toHearts((params.get("songs") || "").split(",")); }
    if (see) { const row = $(see).querySelector(".cell"); see = null; if (row && !$("panel").open) row.click(); }
  }
  let see = ["battle", "crew", "vote"].includes(params.get("see")) && params.get("see"); // from the profile page
  document.body.classList.toggle("invited", !!(invited.battle || invited.crew));
  if (invited.crew && !invited.battle) $("social").prepend($("crew"));
  window.social = { refresh, show(answer) { data = answer; drawAll(); } };
  if (see) refresh();
})();
