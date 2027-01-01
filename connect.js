"use strict";
// Connecting a device, in the sheet on the home page and on your page. Both devices show a QR code with its short
// code under it, and both can type the other one's. So it works both ways round: a phone scans a computer or a TV,
// or a computer types a phone's code. Signed in, the code brings your profile to whoever uses it. Not signed in,
// the code asks a device that is, and this one waits for the yes. Each works once, for ten minutes.
// `host` is the page it is on: signed(), devices(), refresh(), open(), isOpen(), joined(answer), and signUp().
window.connecting = host => {
  const LASTS = 590000, KEY = k => "nxtup." + k;
  let turn = 0, next = ""; // `turn` goes up when something else is shown, so that a late answer can't change it
  const $ = id => document.getElementById(id);
  const on = t => t === turn && host.isOpen();
  const el = (tag, text, cls) => Object.assign(document.createElement(tag), { textContent: text ?? "", className: cls || "" });
  const tap = (text, act, cls) => { const b = el("button", text, cls); b.type = "button"; b.addEventListener("click", act); return b; };
  const DRAWN = {
    phone: '<rect x="6.5" y="2.5" width="11" height="19" rx="2"/><path d="M10.5 18.5h3"/>',
    screen: '<rect x="3" y="4.5" width="18" height="12" rx="1.5"/><path d="M8.5 20h7M12 16.5V20"/>',
    qr: '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2z"/>',
    you: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5c0-4 3.3-6.5 7.5-6.5s7.5 2.5 7.5 6.5"/>'
  };
  const svg = name => `<svg class="ic" aria-hidden="true" viewBox="0 0 24 24">${DRAWN[name]}</svg>`;
  const icon = d => { const s = el("span", "", "what"); s.innerHTML = svg(!d || /phone|iPad|tablet/i.test(d.kind) ? "phone" : "screen"); return s; };
  const face = p => { const m = el("span", "", "mug"); m.append(p.photo ? Object.assign(new Image(), { src: p.photo, alt: "" }) : [...(p.name || "?")][0].toUpperCase()); return m; };
  const called = d => d.kind === "TV" ? "TV" : `${d.kind}, ${d.way === "App" ? "home screen app" : d.way}`;
  const spaced = code => code.slice(0, 4) + " " + code.slice(4);
  const address = () => el("b", location.host + "/connect", "addr");
  const wrongs = () => { const p = el("p", "", "wrong"); p.setAttribute("role", "alert"); return p; };

  async function post(job, body = {}) {
    let res, answer;
    try {
      res = await fetch("/api/social", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, do: job, voter: JSON.parse(localStorage.getItem(KEY("voter"))), ...thisDevice("join") }) });
      answer = await res.json();
    } catch { throw new Error("That did not work. Try again."); }
    if (!res.ok) throw new Error(answer.error);
    if (answer.out) { signOut(); throw new Error("This device was disconnected."); }
    return answer;
  }
  function put(title, ...parts) {
    if (!host.isOpen()) host.open();
    turn++; $("panel").classList.add("short"); $("pfoot").hidden = true;
    $("whose").replaceChildren(Object.assign(el("h2", title), { id: "ptitle", tabIndex: -1 }));
    $("pbody").replaceChildren(...parts.filter(Boolean)); $("pbody").scrollTop = 0; $("ptitle").focus({ preventScroll: true });
    return turn;
  }
  // A button that says what went wrong under itself, and can't be pressed twice.
  async function press(button, wrong, act) {
    if (button.disabled) return;
    button.disabled = true; wrong.textContent = "";
    try { await act(); } catch (e) { wrong.textContent = e.message; }
    button.disabled = false;
  }
  function choice(title, parts, yes, act, no) {
    const wrong = wrongs(), go = tap(yes, () => press(go, wrong, act), "main"), both = el("div", "", "both1");
    both.append(go, tap(no, () => sheet.close()));
    put(title, ...parts, both, wrong);
  }

  // Someone new tapped You: they have an account, or they don't yet.
  function welcome() {
    const both = el("div", "", "either"), a = tap("", () => start(), "main wide"), b = tap("", () => host.signUp(), "wide");
    a.innerHTML = svg("qr") + "<span>Connect account</span>"; b.innerHTML = svg("you") + "<span>Sign up</span>";
    both.append(a, b); put("You", both); $("whose").append(sheet.shape("you"));
  }
  function start(problem = "") {
    const box = el("div", "", "qr"), code = el("p", "", "code1"), wrong = wrongs(), how = el("p", "", "how1"), form = el("form", "", "type1");
    if (host.signed()) how.append("Scan it, or open ", address(), " on the other device and type the code.");
    else how.append("Scan it with your phone, or open ", address(), " there and type the code.");
    form.noValidate = true;
    const typed = Object.assign(el("input"), { type: "text", id: "typed", placeholder: "Code from the other device", autocomplete: "off", spellcheck: false, maxLength: 12 });
    typed.setAttribute("aria-label", "Code from the other device"); typed.setAttribute("autocapitalize", "characters"); typed.setAttribute("autocorrect", "off");
    const send = Object.assign(el("button", "Connect", "main"), { type: "submit" });
    const plain = () => typed.value.replace(/[^a-z0-9]/gi, "");
    form.append(typed, send);
    form.addEventListener("submit", e => { e.preventDefault(); if (plain().length === 8) press(send, wrong, () => look(plain())); else { wrong.textContent = "The code has 8 letters and numbers."; typed.focus(); } });
    typed.addEventListener("input", () => { if (plain().length === 8) form.requestSubmit ? form.requestSubmit() : send.click(); });
    const t = put(host.signed() ? "Connect a device" : "Connect account", box, code, how, form, wrong);
    wrong.textContent = problem;
    show({ box, code, live: () => on(t), says: wrong, used: async () => {
      const had = host.devices().map(d => d.id);
      await host.refresh(); if (on(t)) done(host.devices().find(d => !had.includes(d.id)));
    } });
  }
  // Draws a QR code and its short code, and waits for the other device. `live` says if they are still wanted.
  async function show(at) {
    const { box, code, live, says } = at;
    let got;
    try { got = await post(host.signed() ? "move" : "ask"); } catch (e) { if (live()) says.textContent = e.message; return; }
    if (!live()) return;
    if (host.signed()) try { localStorage.setItem(KEY("linked"), "true"); } catch {}
    const size = got.qr.size, from = Date.now();
    box.classList.remove("old");
    box.innerHTML = `<svg viewBox="-4 -4 ${size + 8} ${size + 8}" role="img" aria-label="QR code" shape-rendering="crispEdges"><path fill="currentColor" d="${got.qr.path}"/></svg>`;
    code.textContent = spaced(got.code);
    // Often at first, so that it feels immediate, then less.
    const again = () => setTimeout(ask, Date.now() - from < 120000 ? 1500 : 4000);
    const ask = async () => {
      if (!live()) return;
      if (Date.now() - from > LASTS) { box.classList.add("old"); code.replaceChildren(tap("New code", () => show(at), "main")); return; }
      if (!document.hidden) try {
        const said = await post("wait", { code: got.code, secret: got.secret });
        if (said.voter) return hello(said);
        if (said.used) return at.used();
      } catch {}
      again();
    };
    again();
  }
  // On your page on a computer or a TV that nobody is signed in to, the code is there already, beside the sign-up form.
  let beside = false;
  function page(box) {
    const want = !host.signed() && innerWidth > 900;
    if (want === beside) return;
    beside = want; box.hidden = !want; box.parentNode.classList.toggle("two", want); box.replaceChildren();
    if (!want) return;
    const qr = el("div", "", "qr"), code = el("p", "", "code1"), how = el("p", "", "how1"), wrong = wrongs();
    how.append("Scan with your phone, or open ", address(), " there and type the code.");
    box.append(el("h2", "Have an account?"), qr, code, how, wrong);
    show({ box: qr, code, says: wrong, live: () => beside && qr.isConnected });
  }

  // What is this code for? Typing the code of your own other device is a yes already. A scan asks first.
  async function look(code, scanned) {
    const t = turn, { give, asks } = await post("peek", { code });
    if (!on(t)) return;
    if (give?.own) throw new Error("This device already has your profile.");
    if (give) {
      const join = async () => hello(await post("use", { code }));
      if (!scanned && !host.signed()) return join();
      return choice(`Connect to ${give.name || "this fan"}?`, [face(give), host.signed() && el("p", "It replaces the profile on this device.")], "Connect", join, "Not now");
    }
    // Here the profile goes to another screen, so its owner is told which, and has to say yes.
    if (host.signed()) return choice(`Connect this ${asks.kind}?`, [icon(asks), el("p", `${asks.kind === "TV" ? "" : called(asks) + ". "}Only say yes if it is in front of you.`)], "Connect", async () => {
      await post("allow", { code }); done(asks);
      for (const s of [2500, 6000]) setTimeout(() => host.refresh().catch(() => {}), s); // it joins the list once it has heard
    }, "No");
    const how = el("p"); how.append("Signed in already, but not in this browser? Open ", address(), " there and type:");
    const sign = tap("Sign up", () => { next = code; host.signUp(); }, "main");
    put(`Sign up to connect this ${asks.kind}`, icon(asks), sign, how, el("p", spaced(code.toUpperCase()), "code1 after"));
  }
  // They signed up because of a code they scanned, so that goes on by itself.
  const signedNow = () => { if (next) { const code = next; next = ""; scanned(code); } };
  // The other device is in.
  const done = d => put("Connected", icon(d), d && el("p", called(d)), tap("Done", () => sheet.close(), "main"), host.list && tap("Connected devices", host.list, "link1"));
  // This device is in, with everything from the other one. Songs dropped on this device stay dropped.
  function hello(got) {
    const save = (k, v) => { try { localStorage.setItem(KEY(k), JSON.stringify(v)); } catch {} };
    let votes = {}; try { votes = JSON.parse(localStorage.getItem(KEY("votes"))) || {}; } catch {}
    for (const id in votes) if (votes[id] === "keep") delete votes[id];
    for (const id of got.voted) votes[id] = "keep";
    for (const k of ["places", "seen", "unsent"]) try { localStorage.removeItem(KEY(k)); } catch {} // theirs come from the server
    save("votes", votes); save("linked", true); save("name", got.name || ""); save("fan", got.fan); save("week", got.week); save("voter", got.voter);
    host.joined(got);
    const go = tap("Watch", () => host.watch(), "main");
    put(got.name ? `Hi ${got.name}` : "Connected", face(got), el("p", "Your votes and songs are here too."), go);
    go.focus({ preventScroll: true }); // one press on a TV remote
  }
  // Arrived from a scan, or from the short address.
  async function scanned(code) {
    if (!code) return start();
    put("Connect"); try { await look(code, true); } catch (e) { start(e.message); }
  }
  return { welcome, start, scanned, page, signedNow, called };
};
