/* OneBuck — one dollar at a time */
(function () {
  "use strict";

  const cfg = window.ONEBUCK_CONFIG || {};
  const P = window.OneBuckPay;
  const app = document.getElementById("app");
  const DEFAULT_CATEGORIES = [["Housing", "constant"], ["Bills & utilities", "constant"], ["Groceries", "variable"], ["Gas", "variable"], ["Eating out", "variable"], ["Fun", "variable"], ["Other", "variable"]];
  const KIND_NAMES = { constant: "Constant", variable: "Variable" };
  const kindOf = (c) => (c && c.kind === "constant" ? "constant" : "variable");

  const COIN = (fill, one) =>
    `<svg viewBox="0 0 96 96" aria-hidden="true"><circle cx="48" cy="48" r="46" fill="${fill}"/><circle cx="48" cy="48" r="37" fill="none" stroke="#E0A526" stroke-width="5"/><path d="M40 34 L52 28 L52 68 M42 68 L62 68" fill="none" stroke="${one}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const LOGO_NAVY = `<div class="logo">${COIN("#1E3A8A", "#fff")}<span>neBuck</span></div>`;
  const LOGO_WHITE = `<div class="logo">${COIN("#fff", "#1E3A8A")}<span>neBuck</span></div>`;

  const ICONS = {
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/></svg>',
    budget: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-9-9v9z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15z"/></svg>',
    out: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3"/></svg>'
  };

  // ---------- helpers ----------
  const money = (n) => (Number(n) || 0).toLocaleString("en-US", { style: "currency", currency: "USD" });
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const today = () => P.toIso(new Date());
  const dayLabel = (iso) => {
    if (iso === today()) return "Today";
    if (iso === P.toIso(P.addDays(P.norm(new Date()), -1))) return "Yesterday";
    return P.fromIso(iso).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
  };
  function toast(msg) {
    const t = document.getElementById("toast");
    t.textContent = msg; t.classList.add("show");
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove("show"), 2200);
  }

  // In-app yes/no box (Android's in-app browser blocks the built-in confirm popup)
  function ask(message, okLabel) {
    return new Promise((resolve) => {
      const wrap = document.createElement("div");
      wrap.className = "modal";
      wrap.innerHTML = `<div class="modal-box" role="dialog" aria-modal="true"><p>${esc(message)}</p>
        <div class="row"><button class="btn ghost" data-ans="no">Cancel</button><button class="btn danger-solid" data-ans="yes">${esc(okLabel || "Delete")}</button></div></div>`;
      const done = (v) => { wrap.remove(); resolve(v); };
      wrap.addEventListener("click", (e) => {
        const b = e.target.closest("[data-ans]");
        if (b) done(b.dataset.ans === "yes"); else if (e.target === wrap) done(false);
      });
      document.body.appendChild(wrap);
      wrap.querySelector("[data-ans=yes]").focus();
    });
  }

  // ---------- setup check ----------
  if (!cfg.SUPABASE_URL || cfg.SUPABASE_URL.startsWith("PASTE") || !window.supabase || !P) {
    app.innerHTML = `<div class="auth">${LOGO_NAVY}<p class="tag">one dollar at a time</p>
      <div class="card"><h3>Almost ready</h3><p class="note">Open <b>config.js</b> and paste in your Supabase Project URL and key, then reload this page.</p></div></div>`;
    return;
  }
  // Use only the main project address, even if extra parts like /rest/v1/ were pasted in
  let sbUrl = String(cfg.SUPABASE_URL).trim();
  try { sbUrl = new URL(sbUrl).origin; } catch (e) {}
  const sb = window.supabase.createClient(sbUrl, String(cfg.SUPABASE_ANON_KEY).trim());

  // ---------- state ----------
  const state = { user: null, view: "home", settings: null, period: null, categories: [], spending: [], editing: null, recovering: false, setup: null };
  const isCurrentPeriod = () => state.period && P.toIso(state.period.start) === P.toIso(P.periodFor(state.settings, new Date()).start);

  async function loadSettings() {
    const { data, error } = await sb.from("ob_settings").select("*").maybeSingle();
    if (error) throw error;
    state.settings = data || null;
    if (state.settings) state.period = P.periodFor(state.settings, new Date());
  }
  async function loadCategories() {
    const { data, error } = await sb.from("ob_categories").select("*").order("sort_order").order("created_at");
    if (error) throw error;
    if (!data.length) {
      const rows = DEFAULT_CATEGORIES.map(([name, kind], i) => ({ name, kind, monthly_budget: 0, sort_order: i }));
      const ins = await sb.from("ob_categories").insert(rows).select();
      if (ins.error) throw ins.error;
      state.categories = ins.data.sort((a, b) => a.sort_order - b.sort_order);
    } else state.categories = data;
  }
  async function loadSpending() {
    if (!state.period) { state.spending = []; return; }
    const { data, error } = await sb.from("ob_spending").select("*")
      .gte("spent_on", P.toIso(state.period.start)).lt("spent_on", P.toIso(state.period.end))
      .order("spent_on", { ascending: false }).order("created_at", { ascending: false });
    if (error) throw error;
    state.spending = data;
  }
  const catName = (id) => (state.categories.find((c) => c.id === id) || {}).name || "Uncategorized";
  const planned = () => state.categories.reduce((s, c) => s + Number(c.monthly_budget), 0);   // budget per paycheck
  const paycheck = () => Number((state.settings || {}).paycheck_amount) || 0;

  // ---------- layout ----------
  function header(withPeriod) {
    return `<header class="top"><div class="top-inner">${LOGO_WHITE}
      ${withPeriod && state.period ? `<div class="month"><button data-act="prev" aria-label="Previous paycheck">‹</button><span>${P.label(state.period)}</span><button data-act="next" aria-label="Next paycheck">›</button></div>` : ""}
      </div></header>`;
  }
  function nav() {
    const b = (v, label, icon) => `<button data-nav="${v}" class="${state.view === v ? "on" : ""}" aria-label="${label}">${ICONS[icon]}<span>${label}</span></button>`;
    return `<nav class="nav"><div class="nav-inner">${b("home", "Home", "home")}${b("history", "History", "list")}
      <button class="add" data-nav="add" aria-label="Add spending">${ICONS.plus}</button>
      ${b("budget", "Budget", "budget")}<button data-act="signout" aria-label="Sign out">${ICONS.out}<span>Sign out</span></button></div></nav>`;
  }

  // ---------- pay schedule setup ----------
  function viewSetup() {
    const s = state.setup;
    const opt = (v, title, sub) => `<button type="button" class="choice ${s.freq === v ? "on" : ""}" data-freq="${v}"><b>${title}</b><small>${sub}</small></button>`;
    let details = "";
    if (s.freq === "monthly") {
      details = `<label for="d1">What day of the month do you get paid?</label>
        <input type="number" id="d1" min="1" max="31" inputmode="numeric" value="${s.day1 || 1}">
        <p class="note">If the month is shorter, OneBuck uses its last day.</p>`;
    } else if (s.freq === "semimonthly") {
      details = `<label>Which two days of the month do you get paid?</label>
        <div class="row"><input type="number" id="d1" min="1" max="31" inputmode="numeric" value="${s.day1 || 1}" aria-label="First payday">
        <input type="number" id="d2" min="1" max="31" inputmode="numeric" value="${s.day2 || 15}" aria-label="Second payday"></div>
        <p class="note">For example the 1st and 15th, or the 15th and 30th.</p>`;
    } else if (s.freq === "biweekly") {
      details = `<label for="anchor">When is your next payday? (or your most recent one)</label>
        <input type="date" id="anchor" value="${s.anchor || today()}">`;
    }
    return `<div class="auth" style="justify-content:flex-start;padding-top:40px">${LOGO_NAVY}<p class="tag">Let's set up your paychecks</p>
      <form class="card" id="setupForm" novalidate>
        <h3 style="color:var(--navy)">How often do you get paid?</h3>
        <div class="choices">${opt("monthly", "Monthly", "Once a month")}${opt("semimonthly", "Semi-monthly", "Twice a month, on set days")}${opt("biweekly", "Biweekly", "Every 2 weeks")}</div>
        ${s.freq ? `${details}
          <label for="pay">How much is each paycheck? <span style="font-weight:400">(take-home, after taxes)</span></label>
          <div class="amount-wrap"><span>$</span><input class="amount" id="pay" inputmode="decimal" autocomplete="off" placeholder="0.00" value="${s.amount ? Number(s.amount).toFixed(2) : ""}"></div>` : ""}
        <div class="err" id="err"></div>
        ${s.freq ? `<button class="btn primary" type="submit">Save</button>` : ""}
        ${state.settings ? `<button class="btn ghost" type="button" data-nav="budget">Cancel</button>` : ""}
      </form></div>`;
  }
  function startSetup() {
    const s = state.settings;
    state.setup = s ? { freq: s.pay_frequency, day1: s.pay_day1, day2: s.pay_day2, anchor: s.pay_anchor, amount: s.paycheck_amount } : { freq: null };
    state.view = "setup";
  }
  function captureSetupFields() {
    const g = (id) => { const el = document.getElementById(id); return el ? el.value : undefined; };
    const s = state.setup;
    if (g("d1") !== undefined) s.day1 = g("d1");
    if (g("d2") !== undefined) s.day2 = g("d2");
    if (g("anchor") !== undefined) s.anchor = g("anchor");
    if (g("pay") !== undefined) s.amount = String(g("pay")).replace(/[$,\s]/g, "");
  }

  // ---------- views ----------
  function viewHome() {
    const plan = planned(), pay = paycheck();
    const spent = state.spending.reduce((s, t) => s + Number(t.amount), 0);
    const left = plan - spent;
    const pct = plan > 0 ? Math.min(100, (spent / plan) * 100) : 0;
    const byCat = {};
    state.spending.forEach((t) => { byCat[t.category_id] = (byCat[t.category_id] || 0) + Number(t.amount); });

    const catRow = (c) => {
      const s = byCat[c.id] || 0, b = Number(c.monthly_budget);
      const over = b > 0 && s > b, p = b > 0 ? Math.min(100, (s / b) * 100) : (s > 0 ? 100 : 0);
      return `<div class="cat-row"><div class="cat-head"><b>${esc(c.name)}</b>
        <span class="${over ? "over" : ""}">${money(s)} of ${money(b)}</span></div>
        <div class="bar"><i class="${over || (b === 0 && s > 0) ? "over" : ""}" style="width:${p}%"></i></div></div>`;
    };
    const catRows = ["constant", "variable"].map((k) => {
      const list = state.categories.filter((c) => kindOf(c) === k);
      if (!list.length) return "";
      const tot = list.reduce((a, c) => a + Number(c.monthly_budget), 0);
      return `<div class="group-head"><span>${KIND_NAMES[k]}</span><span>${money(tot)}</span></div>` + list.map(catRow).join("");
    }).join("");

    let payLine = "";
    if (isCurrentPeriod()) {
      const daysLeft = Math.round((state.period.end - P.norm(new Date())) / 86400000);
      payLine = `<div class="payday">Next payday ${state.period.end.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })} · ${daysLeft === 1 ? "tomorrow" : daysLeft + " days"}</div>`;
    }
    let planNote = "";
    if (plan === 0) planNote = `<div class="card"><p class="note" style="margin:0">Next, decide how much of each paycheck goes to each category.</p><button class="btn gold" data-nav="budget">Set my budget</button></div>`;
    else if (pay > 0 && plan > pay) planNote = `<div class="card warn"><b>You've planned ${money(plan)}, but your paycheck is ${money(pay)}.</b><p class="note" style="margin:6px 0 0">Lower some categories by ${money(plan - pay)} so you don't spend more than you make.</p><button class="btn ghost" data-nav="budget">Adjust budget</button></div>`;
    else if (pay > plan) planNote = `<div class="card"><p class="note" style="margin:0"><b style="color:var(--navy)">${money(pay - plan)}</b> of each paycheck isn't assigned to a category yet. Put it to work, like savings.</p><button class="btn ghost" data-nav="budget">Assign it</button></div>`;

    const recent = state.spending.slice(0, 5).map(txRow).join("");
    return header(true) + `<main class="wrap">
      <div class="card hero"><div class="label">${isCurrentPeriod() ? "Left until payday" : "Left from this paycheck"}</div>
        <div class="big ${left < 0 ? "over" : ""}">${money(left)}</div>
        <div class="bar"><i class="${left < 0 ? "over" : ""}" style="width:${pct}%"></i></div>
        <div class="sub"><span>Spent ${money(spent)}</span><span>Budget ${money(plan)}</span></div>
        ${payLine}</div>
      ${planNote}
      <div class="section-title"><h2>Categories</h2></div>
      <div class="card">${catRows}</div>
      <div class="section-title"><h2>Recent</h2><a data-nav="history">See all</a></div>
      <div class="card">${recent || `<div class="empty">Nothing spent yet this paycheck. Tap + to add something.</div>`}</div>
    </main>` + nav();
  }

  function txRow(t) {
    const name = catName(t.category_id);
    return `<button class="tx" data-edit="${t.id}"><div class="dot">${esc(name.charAt(0))}</div>
      <div class="mid"><b>${esc(t.note || name)}</b><small>${esc(name)} · ${dayLabel(t.spent_on)}</small></div>
      <div class="amt">${money(t.amount)}</div></button>`;
  }

  function viewHistory() {
    let html = "", lastDay = null, group = "";
    state.spending.forEach((t) => {
      if (t.spent_on !== lastDay) {
        if (group) html += `<div class="card">${group}</div>`;
        html += `<div class="day">${dayLabel(t.spent_on)}</div>`; group = ""; lastDay = t.spent_on;
      }
      group += txRow(t);
    });
    if (group) html += `<div class="card">${group}</div>`;
    const total = state.spending.reduce((s, t) => s + Number(t.amount), 0);
    return header(true) + `<main class="wrap">
      <div class="section-title"><h2>History</h2><span class="note">${money(total)} total</span></div>
      ${html || `<div class="card"><div class="empty">No spending for the ${P.label(state.period)} paycheck.</div></div>`}
    </main>` + nav();
  }

  function viewAdd() {
    const t = state.editing || { amount: "", category_id: (state.categories[0] || {}).id, note: "", spent_on: today() };
    const chips = state.categories.map((c) => `<button type="button" class="chip ${c.id === t.category_id ? "on" : ""}" data-cat="${c.id}">${esc(c.name)}</button>`).join("");
    return header(false) + `<main class="wrap">
      <div class="section-title"><h2>${state.editing ? "Edit spending" : "Add spending"}</h2></div>
      <form class="card" id="txForm" novalidate>
        <label for="amt">How much?</label>
        <div class="amount-wrap"><span>$</span><input class="amount" id="amt" inputmode="decimal" autocomplete="off" placeholder="0.00" value="${t.amount ? Number(t.amount).toFixed(2) : ""}"></div>
        <label>Category</label><div class="chips" id="chips">${chips}</div>
        <label for="note">What was it? <span style="font-weight:400">(optional)</span></label>
        <input type="text" id="note" maxlength="80" placeholder="e.g. Walmart, gas station" value="${esc(t.note || "")}">
        <label for="date">Date</label><input type="date" id="date" value="${t.spent_on}">
        <div class="err" id="err"></div>
        <button class="btn primary" type="submit">${state.editing ? "Save changes" : "Save"}</button>
        ${state.editing ? `<button class="btn danger" type="button" data-act="delete">Delete</button>` : ""}
        <button class="btn ghost" type="button" data-nav="home">Cancel</button>
      </form></main>` + nav();
  }

  const TRASH = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6"/></svg>';
  const MOVE = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7"/></svg>';
  function budgetLine(c, kind) {
    const other = kind === "constant" ? "Variable" : "Constant";
    const name = c ? esc(c.name) : "";
    return `<div class="budget-line" data-id="${c ? c.id : ""}" data-kind="${kind}">
        <input type="text" value="${name}" placeholder="New category" aria-label="Category name" maxlength="40">
        <div class="money"><span>$</span><input type="number" min="0" step="1" inputmode="decimal" value="${c ? Number(c.monthly_budget) || "" : ""}" placeholder="0" aria-label="Amount per paycheck${c ? " for " + name : ""}"></div>
        <button class="icon-btn move" data-act="movecat" aria-label="Move to ${other}" title="Move to ${other}">${MOVE}</button>
        <button class="icon-btn" data-act="delcat" aria-label="Delete${c ? " " + name : " category"}">${TRASH}</button></div>`;
  }
  function viewBudget() {
    const s = state.settings, pay = paycheck(), tab = state.budgetTab || "constant";
    const list = (k) => state.categories.filter((c) => kindOf(c) === k).map((c) => budgetLine(c, k)).join("");
    const sum = (k) => state.categories.filter((c) => kindOf(c) === k).reduce((a, c) => a + Number(c.monthly_budget), 0);
    const total = planned();
    const tabBtn = (k) => `<button type="button" role="tab" class="tab ${tab === k ? "on" : ""}" data-tab="${k}" aria-selected="${tab === k}">${KIND_NAMES[k]} <span id="tab-${k}">${money(sum(k))}</span></button>`;
    return header(false) + `<main class="wrap">
      <div class="section-title"><h2>Your paycheck</h2></div>
      <div class="card"><div class="total-line" style="padding:0"><span>${money(pay)}</span><span class="note" style="font-weight:500">${esc(P.FREQ_NAMES[s.pay_frequency])}</span></div>
        <button class="link" data-act="paysetup">Change pay schedule or amount</button></div>
      <div class="section-title"><h2>Budget per paycheck</h2></div>
      <div class="card">
        <div class="tabs" role="tablist">${tabBtn("constant")}${tabBtn("variable")}</div>
        <p class="note tab-hint" data-for="constant" ${tab === "constant" ? "" : "hidden"}>Bills that cost the same every time, like rent, insurance or your phone.</p>
        <p class="note tab-hint" data-for="variable" ${tab === "variable" ? "" : "hidden"}>Spending that changes, like groceries, gas or eating out.</p>
        <div class="budget-lines" data-kind="constant" ${tab === "constant" ? "" : "hidden"}>${list("constant")}</div>
        <div class="budget-lines" data-kind="variable" ${tab === "variable" ? "" : "hidden"}>${list("variable")}</div>
        <button class="link" data-act="addcat">+ Add a <span id="addKind">${KIND_NAMES[tab].toLowerCase()}</span> category</button>
        <div class="total-line"><span>Planned per paycheck</span><span id="budgetTotal">${money(total)}</span></div>
        <div class="total-line" style="padding-top:6px"><span>Left to assign</span><span id="budgetLeft" class="${pay - total < 0 ? "neg" : ""}">${money(pay - total)}</span></div>
        <div class="err" id="err"></div>
        <button class="btn primary" data-act="savebudget">Save budget</button></div>
      <p class="note" style="text-align:center">Signed in as ${esc(state.user.email)}</p>
    </main>` + nav();
  }

  function viewAuth(mode) {
    mode = mode || "signin";
    if (mode === "newpass") {
      return `<div class="auth">${LOGO_NAVY}<p class="tag">Choose a new password</p>
        <form class="card" id="newPassForm"><label for="np">New password</label><input type="password" id="np" minlength="6" autocomplete="new-password" required>
        <div class="err" id="err"></div><button class="btn primary" type="submit">Save new password</button></form></div>`;
    }
    const signup = mode === "signup";
    return `<div class="auth">${LOGO_NAVY}<p class="tag">one dollar at a time</p>
      <form class="card" id="authForm" data-mode="${mode}">
        <h3 style="color:var(--navy)">${signup ? "Create your account" : mode === "forgot" ? "Reset your password" : "Welcome back"}</h3>
        <label for="em">Email</label><input type="email" id="em" autocomplete="email" required>
        ${mode !== "forgot" ? `<label for="pw">Password</label><input type="password" id="pw" minlength="6" autocomplete="${signup ? "new-password" : "current-password"}" required>` : ""}
        <div class="err" id="err"></div>
        <button class="btn primary" type="submit">${signup ? "Create account" : mode === "forgot" ? "Send reset link" : "Sign in"}</button>
      </form>
      <div style="text-align:center">
        ${mode === "signin" ? `<button class="link" data-auth="signup">New here? Create an account</button><br><button class="link" data-auth="forgot">Forgot password?</button>` : `<button class="link" data-auth="signin">Back to sign in</button>`}
      </div></div>`;
  }

  // ---------- render ----------
  function render() {
    if (state.recovering) { app.innerHTML = viewAuth("newpass"); return; }
    if (!state.user) { app.innerHTML = viewAuth(state.authMode); return; }
    if (!state.settings && state.view !== "setup") startSetup();
    const v = state.view;
    app.innerHTML = v === "setup" ? viewSetup() : v === "add" ? viewAdd() : v === "history" ? viewHistory() : v === "budget" ? viewBudget() : viewHome();
    if (v !== "setup") window.scrollTo(0, 0);
    if (v === "add") { const a = document.getElementById("amt"); if (a && !state.editing) a.focus(); }
  }
  async function refresh() {
    try { await loadSpending(); } catch (e) { toast("Couldn't load: " + e.message); }
    render();
  }

  // ---------- events ----------
  app.addEventListener("click", async (e) => {
    const el = e.target.closest("[data-nav],[data-act],[data-auth],[data-edit],[data-cat],[data-freq],[data-tab]");
    if (!el) return;
    if (el.dataset.auth) { state.authMode = el.dataset.auth; render(); return; }
    if (el.dataset.tab) { showTab(el.dataset.tab); return; }
    if (el.dataset.freq) { captureSetupFields(); state.setup.freq = el.dataset.freq; render(); return; }
    if (el.dataset.cat) {
      document.querySelectorAll("#chips .chip").forEach((c) => c.classList.toggle("on", c === el));
      return;
    }
    if (el.dataset.edit) {
      state.editing = state.spending.find((t) => t.id === el.dataset.edit) || null;
      state.view = "add"; render(); return;
    }
    if (el.dataset.nav) {
      e.preventDefault();
      state.editing = null;
      state.view = el.dataset.nav; render(); return;
    }
    const act = el.dataset.act;
    if (act === "prev" || act === "next") {
      state.period = act === "prev" ? P.prevPeriod(state.settings, state.period) : P.nextPeriod(state.settings, state.period);
      refresh();
    } else if (act === "signout") {
      await sb.auth.signOut();
    } else if (act === "paysetup") {
      startSetup(); render();
    } else if (act === "delete" && state.editing) {
      if (!(await ask("Delete this spending?", "Delete"))) return;
      const { error } = await sb.from("ob_spending").delete().eq("id", state.editing.id);
      if (error) return toast(error.message);
      state.editing = null; state.view = "home"; toast("Deleted"); refresh();
    } else if (act === "addcat") {
      const k = state.budgetTab || "constant";
      const holder = document.querySelector(`.budget-lines[data-kind="${k}"]`);
      holder.insertAdjacentHTML("beforeend", budgetLine(null, k));
      holder.lastElementChild.querySelector("input").focus();
    } else if (act === "movecat") {
      const line = el.closest(".budget-line");
      const to = line.dataset.kind === "constant" ? "variable" : "constant";
      line.dataset.kind = to;
      const other = to === "constant" ? "Variable" : "Constant";
      el.setAttribute("aria-label", "Move to " + other); el.title = "Move to " + other;
      document.querySelector(`.budget-lines[data-kind="${to}"]`).appendChild(line);
      updateBudgetTotal();
      toast(`Moved to ${KIND_NAMES[to]}. Tap Save budget to keep it.`);
    } else if (act === "delcat") {
      const line = el.closest(".budget-line");
      const id = line.dataset.id;
      if (!id) { line.remove(); updateBudgetTotal(); return; }           // new, unsaved row
      const name = line.querySelector("input[type=text]").value.trim() || "this category";
      if (!(await ask(`Delete "${name}"? Spending already logged in it will show as Uncategorized.`, "Delete"))) return;
      const { error } = await sb.from("ob_categories").delete().eq("id", id);
      if (error) return toast(error.message);
      state.categories = state.categories.filter((c) => c.id !== id);
      line.remove(); updateBudgetTotal(); toast(`Deleted ${name}`);
    } else if (act === "savebudget") {
      saveBudget(el);
    }
  });

  function showTab(k) {
    state.budgetTab = k;
    document.querySelectorAll(".tab").forEach((t) => { const on = t.dataset.tab === k; t.classList.toggle("on", on); t.setAttribute("aria-selected", on); });
    document.querySelectorAll(".budget-lines, .tab-hint").forEach((el) => { el.hidden = (el.dataset.kind || el.dataset.for) !== k; });
    const ak = document.getElementById("addKind"); if (ak) ak.textContent = KIND_NAMES[k].toLowerCase();
  }
  function updateBudgetTotal() {
    let t = 0;
    const per = { constant: 0, variable: 0 };
    document.querySelectorAll(".budget-lines .budget-line").forEach((l) => { const v = Number(l.querySelector("input[type=number]").value) || 0; t += v; per[l.dataset.kind] += v; });
    ["constant", "variable"].forEach((k) => { const el = document.getElementById("tab-" + k); if (el) el.textContent = money(per[k]); });
    const out = document.getElementById("budgetTotal"); if (out) out.textContent = money(t);
    const left = document.getElementById("budgetLeft");
    if (left) { left.textContent = money(paycheck() - t); left.classList.toggle("neg", paycheck() - t < 0); }
  }
  app.addEventListener("input", (e) => { if (e.target.closest(".budget-lines")) updateBudgetTotal(); });

  async function saveBudget(btn) {
    const err = document.getElementById("err"); err.textContent = "";
    btn.disabled = true;
    try {
      const lines = [...document.querySelectorAll(".budget-lines .budget-line")];
      const removals = [];
      const keep = lines;
      const updates = [], inserts = [];
      keep.forEach((l, i) => {
        const name = l.querySelector("input[type=text]").value.trim();
        const amt = Math.max(0, Number(l.querySelector("input[type=number]").value) || 0);
        if (!name) return;
        const kind = l.dataset.kind === "constant" ? "constant" : "variable";
        if (l.dataset.id) updates.push({ id: l.dataset.id, name, kind, monthly_budget: amt, sort_order: i });
        else inserts.push({ name, kind, monthly_budget: amt, sort_order: i });
      });
      if (removals.length) { const r = await sb.from("ob_categories").delete().in("id", removals); if (r.error) throw r.error; }
      for (const u of updates) {
        const r = await sb.from("ob_categories").update({ name: u.name, kind: u.kind, monthly_budget: u.monthly_budget, sort_order: u.sort_order }).eq("id", u.id);
        if (r.error) throw r.error;
      }
      if (inserts.length) { const r = await sb.from("ob_categories").insert(inserts); if (r.error) throw r.error; }
      await loadCategories();
      toast("Budget saved"); state.view = "home"; refresh();
    } catch (e) {
      err.textContent = /kind/.test(e.message) ? "Run supabase-update-3-constant-variable.sql in Supabase first, then try again." : e.message;
      btn.disabled = false;
    }
  }

  async function saveSetup(btn, err) {
    captureSetupFields();
    const s = state.setup;
    const amount = Number(s.amount);
    const day = (v) => { const n = parseInt(v, 10); return n >= 1 && n <= 31 ? n : null; };
    const row = { pay_frequency: s.freq, pay_day1: null, pay_day2: null, pay_anchor: null, paycheck_amount: amount > 0 ? Math.round(amount * 100) / 100 : 0, updated_at: new Date().toISOString() };
    if (s.freq === "monthly") { row.pay_day1 = day(s.day1); if (!row.pay_day1) return (err.textContent = "Enter a payday between 1 and 31."); }
    if (s.freq === "semimonthly") {
      row.pay_day1 = day(s.day1); row.pay_day2 = day(s.day2);
      if (!row.pay_day1 || !row.pay_day2) return (err.textContent = "Enter two paydays between 1 and 31.");
      if (row.pay_day1 === row.pay_day2) return (err.textContent = "The two paydays need to be different days.");
    }
    if (s.freq === "biweekly") { row.pay_anchor = s.anchor; if (!/^\d{4}-\d{2}-\d{2}$/.test(row.pay_anchor || "")) return (err.textContent = "Pick a payday date."); }
    if (!(amount > 0)) return (err.textContent = "Enter how much each paycheck is.");
    btn.disabled = true;
    const { error } = await sb.from("ob_settings").upsert({ user_id: state.user.id, ...row }, { onConflict: "user_id" });
    if (error) { btn.disabled = false; err.textContent = error.message; return; }
    const first = !state.settings;
    state.settings = { user_id: state.user.id, ...row };
    state.period = P.periodFor(state.settings, new Date());
    state.setup = null;
    toast(first ? "Paychecks set up" : "Pay schedule saved");
    state.view = planned() === 0 || first ? "budget" : "home";
    refresh();
  }

  app.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target, err = document.getElementById("err");
    const btn = f.querySelector("button[type=submit]");
    if (err) { err.textContent = ""; err.style.color = ""; }

    if (f.id === "setupForm") { saveSetup(btn, err); return; }

    if (f.id === "txForm") {
      const amount = Number(String(document.getElementById("amt").value).replace(/[$,\s]/g, ""));
      const chip = document.querySelector("#chips .chip.on");
      if (!(amount > 0)) { err.textContent = "Enter an amount above $0."; return; }
      const row = { amount: Math.round(amount * 100) / 100, category_id: chip ? chip.dataset.cat : null,
        note: document.getElementById("note").value.trim() || null, spent_on: document.getElementById("date").value || today() };
      btn.disabled = true;
      const q = state.editing ? sb.from("ob_spending").update(row).eq("id", state.editing.id) : sb.from("ob_spending").insert(row);
      const { error } = await q;
      if (error) { err.textContent = error.message; btn.disabled = false; return; }
      toast(state.editing ? "Saved" : `${money(row.amount)} added`);
      state.editing = null; state.view = "home";
      state.period = P.periodFor(state.settings, P.fromIso(row.spent_on));
      refresh(); return;
    }

    if (f.id === "newPassForm") {
      btn.disabled = true;
      const { error } = await sb.auth.updateUser({ password: document.getElementById("np").value });
      if (error) { err.textContent = error.message; btn.disabled = false; return; }
      state.recovering = false; toast("Password updated"); history.replaceState(null, "", location.pathname); start(); return;
    }

    if (f.id === "authForm") {
      const mode = f.dataset.mode, email = document.getElementById("em").value.trim();
      const pwEl = document.getElementById("pw"), password = pwEl ? pwEl.value : "";
      btn.disabled = true;
      let res;
      const redirect = location.origin + location.pathname;
      if (mode === "signup") res = await sb.auth.signUp({ email, password, options: { emailRedirectTo: redirect } });
      else if (mode === "forgot") res = await sb.auth.resetPasswordForEmail(email, { redirectTo: redirect });
      else res = await sb.auth.signInWithPassword({ email, password });
      btn.disabled = false;
      if (res.error) { err.textContent = res.error.message; return; }
      if (mode === "signup" && !res.data.session) { err.style.color = "var(--green)"; err.textContent = "Check your email to confirm your account, then sign in."; }
      if (mode === "forgot") { err.style.color = "var(--green)"; err.textContent = "Check your email for a reset link."; }
    }
  });

  // ---------- start ----------
  async function start() {
    const { data } = await sb.auth.getSession();
    state.user = data.session ? data.session.user : null;
    if (state.user) {
      try { await loadSettings(); await loadCategories(); await loadSpending(); }
      catch (e) {
        const missing = /ob_settings/.test(e.message);
        app.innerHTML = `<div class="auth">${LOGO_NAVY}<div class="card"><h3>Couldn't load your data</h3><p class="note">${esc(e.message)}</p>
          <p class="note">${missing ? "Run supabase-update-2-paycheck.sql in Supabase (Explorer / SQL editor), then reload." : "If this is a new setup, make sure you ran supabase-setup.sql in Supabase."}</p></div></div>`;
        return;
      }
    }
    render();
  }
  sb.auth.onAuthStateChange((event, session) => {
    if (event === "INITIAL_SESSION") return; // start() handles the first load
    if (event === "PASSWORD_RECOVERY") { state.recovering = true; render(); return; }
    const was = state.user && state.user.id;
    const nowId = session && session.user && session.user.id;
    if (was !== nowId && !state.recovering) { state.view = "home"; state.settings = null; state.period = null; state.categories = []; state.spending = []; setTimeout(start, 0); }
  });
  start();

  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
})();
