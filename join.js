"use strict";
// The sign-up form: first name, email, two free choices and a city for gigs. The home page and your own page
// both use it, inside a list, a panel or a page. The hints sit inside the fields and are still read out.
(() => {
  const icon = d => `<svg class="ic" aria-hidden="true" viewBox="0 0 24 24">${d}</svg>`;
  const line = (d, hint, more) => `<label class="line">${icon(d)}<input placeholder="${hint}" aria-label="${hint}" ${more}></label>`;
  const FORM = `<form id="join" class="join" novalidate>
      <button id="joinNot" class="off" type="button" aria-label="Not now">${icon('<path d="M6 6l12 12M18 6L6 18"/>')}</button>
      <div class="hat" id="joinHat"><h3 id="joinTitle" tabindex="-1"></h3><p id="joinWhy"></p></div>
      ${line('<circle cx="12" cy="8" r="4"/><path d="M4 20.5c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5"/>', "First name", 'id="joinName" name="given-name" autocomplete="given-name" maxlength="40"')}
      ${line('<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M3.5 6.5 12 13l8.5-6.5"/>', "Email", 'id="joinEmail" name="email" type="email" inputmode="email" autocomplete="email" maxlength="254"')}
      <fieldset><legend>Email me about</legend><div class="wants">
        <label class="want">${icon('<path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>')}<span>My songs, Top 10 and battles</span><input id="joinYes" type="checkbox"></label>
        <label class="want">${icon('<path d="M3 6h18v4a2 2 0 0 0 0 4v4H3v-4a2 2 0 0 0 0-4zM14 6v12"/>')}<span>Gigs and offers. I'm 18 or over</span><input id="joinOffers" type="checkbox"></label></div>
      </fieldset>
      <div id="joinWhere" hidden>${line('<path d="M12 21.5s7-6.6 7-12a7 7 0 0 0-14 0c0 5.4 7 12 7 12z"/><circle cx="12" cy="9.5" r="2.5"/>', "Your city, if you like", 'id="joinCity" name="city" autocomplete="address-level2" list="joinCities" maxlength="40"')}<datalist id="joinCities"></datalist></div>
      <p id="joinError" class="wrong" role="alert"></p>
      <button type="submit" class="main"></button>
      <p class="small">13+ <a href="privacy.html" target="_blank" rel="noopener">Privacy</a> <a href="profile.html#code">Use a code</a></p>
    </form>
    <form id="prove" class="join" novalidate hidden>
      <h3 id="proveTitle" tabindex="-1">Check your email</h3>
      <p id="proveWhy"></p>
      ${line('<rect x="5" y="10.5" width="14" height="10" rx="1.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>', "Six numbers", 'id="proveCode" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7"')}
      <p id="proveError" class="wrong" role="alert"></p>
      <button type="submit" class="main"></button>
      <div class="cardacts"><button id="proveAgain" type="button">Send again</button><button id="proveBack" type="button">Change email</button></div>
    </form>`;
  const FAILED = "That did not go through. Try again.";

  // `box` holds the form. `voter()` is this browser's code, `done(mine, answer)` runs once the details are in, `close` is the cross.
  window.joinForm = ({ box, voter, done, close }) => {
    box.innerHTML = FORM;
    const $ = id => box.querySelector("#" + id), form = $("join"), check = $("prove");
    const go = form.querySelector("[type=submit]"), send = check.querySelector("[type=submit]");
    let proving = null; // what was typed, while the emailed code is awaited
    const post = async body => {
      const res = await fetch("api/fans", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ voter: voter(), ...body }) });
      return [res.ok, await res.json().catch(() => ({}))];
    };
    const finish = (mine, answer) => { form.reset(); $("joinWhere").hidden = true; proving = null; done(mine, answer); };
    $("joinCities").append(...window.CITIES.map(value => Object.assign(document.createElement("option"), { value })));
    $("joinOffers").addEventListener("change", e => { $("joinWhere").hidden = !e.target.checked; }); // a city only helps to pick gigs
    $("joinNot").addEventListener("click", () => close?.());
    form.addEventListener("submit", async e => {
      e.preventDefault();
      const name = $("joinName").value.trim(), email = $("joinEmail");
      const say = (id, text) => {
        for (const k of ["joinName", "joinEmail", "joinCity"]) $(k).toggleAttribute("aria-invalid", k === id);
        $("joinError").textContent = text || "";
        if (id === "joinName") $("joinName").parentElement.hidden = false;
        if (id) $(id).focus();
      };
      if (go.disabled) return;
      if (!name) return say("joinName", "Add your first name.");
      if (!email.value.trim() || !email.checkValidity()) return say("joinEmail", "Check your email address. It should look like name@example.com.");
      say();
      const mine = { name, email: email.value.trim(), yes: $("joinYes").checked, offers: $("joinOffers").checked, city: $("joinCity").value.trim() };
      go.disabled = true;
      try {
        const [ok, answer] = await post(mine);
        if (!ok) say({ name: "joinName", email: "joinEmail", city: "joinCity" }[answer.field], answer.error || FAILED);
        else if (answer.code) prove(mine); else finish(mine, answer);
      } catch { say(null, FAILED); } finally { go.disabled = false; }
    });
    // Second step, only once email codes are on (see api/_code.js): the code proves the address is theirs.
    function prove(mine, again) {
      proving = mine; form.hidden = true; check.hidden = false;
      $("proveWhy").textContent = again ? `We sent a new code to ${mine.email}. Only the newest one works.` : `We sent six numbers to ${mine.email}. They work for 10 minutes.`;
      $("proveCode").value = ""; $("proveError").textContent = ""; $("proveCode").focus({ preventScroll: true });
      box.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
    async function tryCode(extra) {
      const buttons = check.querySelectorAll("button"), mine = proving;
      buttons.forEach(b => { b.disabled = true; }); $("proveError").textContent = "";
      try {
        const [ok, answer] = await post({ ...mine, ...extra });
        if (proving !== mine) return;
        if (!ok) { $("proveError").textContent = answer.error || FAILED; $("proveCode").select(); }
        else if (answer.code) prove(mine, true); else finish(mine, answer);
      } catch { $("proveError").textContent = FAILED; } finally { buttons.forEach(b => { b.disabled = false; }); }
    }
    check.addEventListener("submit", e => {
      e.preventDefault();
      const code = $("proveCode").value.replace(/\D/g, "");
      if (!proving || send.disabled) return;
      if (code.length !== 6) { $("proveError").textContent = "The code has six numbers."; $("proveCode").focus(); return; }
      tryCode({ code });
    });
    $("proveAgain").addEventListener("click", () => tryCode());
    $("proveBack").addEventListener("click", () => { proving = null; check.hidden = true; form.hidden = false; $("joinEmail").focus({ preventScroll: true }); });
    // A name that is already known is not asked for again. In a panel the title is the panel's own.
    return function show({ title, why = "", button, name = "", shape = "you", bare = false, cross = !bare }) {
      $("joinTitle").textContent = title; $("joinHat").hidden = bare; $("joinHat").querySelector(".shape")?.remove(); $("joinHat").append(window.sheet.shape(shape)); $("joinWhy").textContent = why; $("joinNot").hidden = !cross;
      go.textContent = send.textContent = button; $("joinError").textContent = "";
      if (name) $("joinName").value = name;
      $("joinName").parentElement.hidden = !!name;
      form.hidden = !!proving; check.hidden = !proving;
      return $(proving ? "proveTitle" : "joinTitle");
    };
  };

  // A picture is cut to a small square here. That also drops anything hidden in the file, such as where it was taken.
  window.cutPicture = async file => {
    const c = Object.assign(document.createElement("canvas"), { width: 256, height: 256 });
    try {
      const url = URL.createObjectURL(file), img = Object.assign(new Image(), { src: url });
      await img.decode();
      const s = Math.min(img.naturalWidth, img.naturalHeight), pen = c.getContext("2d");
      pen.fillStyle = "#fffaf0"; pen.fillRect(0, 0, 256, 256); pen.imageSmoothingQuality = "high";
      pen.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, 256, 256);
      URL.revokeObjectURL(url);
    } catch { throw new Error("That picture did not open. Try another one."); }
    let photo; for (const q of [.85, .7, .5]) { photo = c.toDataURL("image/jpeg", q); if (photo.length < 60000) break; }
    return photo;
  };
})();
