/* OneBuck — one dollar at a time */
(function () {
  "use strict";

  const cfg = window.ONEBUCK_CONFIG || {};
  const app = document.getElementById("app");
  const DEFAULT_CATEGORIES = ["Housing", "Groceries", "Gas", "Bills & utilities", "Eating out", "Fun", "Other"];

  const COIN = (fill, one) =>
    `<svg viewBox="0 0 96 96" aria-hidden="true"><circle cx="48" cy="48" r="46" fill="${fill}"/><circle cx="48" cy="48" r="37" fill="none" stroke="#E0A526" stroke-width="5"/><path d="M40 34 L52 28 L52 68 M42 68 L62 68" fill="none" stroke="${one}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const LOGO_NAVY = `<div class="logo">${COIN("#1E3A8A", "#fff")}<span>neBuck</span></div>`;
  const LOGO_WHITE = `<div class="logo">${COIN("#fff", "#1E3A8A")}<span>neBuck</span></div>`;

  const ICONS = {
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/></svg>',
    budget: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-9-9v9z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15z"/></svg>'
  };

  // ---------- helpers ----------
  const money = (n) => (Number(n) || 0).toLocaleString("en-US", { style: "currency", currency: "USD" });
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pad = (n) => String(n).padStart(2, "0");
  const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = () => isoDate(new Date());
  const monthLabel = (y, m) => new Date(y, m, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });
  const dayLabel = (iso) => {
    const [y, m, d] = iso.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    if (iso === today()) return "Today";
    const yest = new Date(); yest.setDate(yest.getDate() - 1);
    if (iso === isoDate(yest)) return "Yesterday";
    return dt.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
  };
  function toast(msg) {
    const t = document.getElementById("toast");
    t.textContent = msg; t.classList.add("show");
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove("show"), 2200);
  }

  // ---------- setup check ----------
  if (!cfg.SUPABASE_URL || cfg.SUPABASE_URL.startsWith("PASTE") || !window.supabase) {
    app.innerHTML = `<div class="auth">${LOGO_NAVY}<p class="tag">one dollar at a time</p>
      <div class="card"><h3>Almost ready</h3><p class="note">Open <b>config.js</b> and paste in your Supabase Project URL and anon key, then reload this page.</p></div></div>`;
    return;
  }
  // Use only the main project address, even if extra parts like /rest/v1/ were pasted in
  let sbUrl = String(cfg.SUPABASE_URL).trim();
  try { sbUrl = new URL(sbUrl).origin; } catch (e) {}
  const sb = window.supabase.createClient(sbUrl, String(cfg.SUPABASE_ANON_KEY).trim());

  // ---------- state ----------
  const now = new Date();
  const state = { user: null, view: "home", year: now.getFullYear(), month: now.getMonth(), categories: [], spending: [], editing: null, recovering: false };

  async function loadCategories() {
    const { data, error } = await sb.from("ob_categories").select("*").order("sort_order").order("created_at");
    if (error) throw error;
    if (!data.length) {
      const rows = DEFAULT_CATEGORIES.map((name, i) => ({ name, monthly_budget: 0, sort_order: i }));
      const ins = await sb.from("ob_categories").insert(rows).select();
      if (ins.error) throw ins.error;
      state.categories = ins.data.sort((a, b) => a.sort_order - b.sort_order);
    } else state.categories = data;
  }
  async function loadSpending() {
    const start = `${state.year}-${pad(state.month + 1)}-01`;
    const endD = new Date(state.year, state.month + 1, 1);
    const end = isoDate(endD);
    const { data, error } = await sb.from("ob_spending").select("*").gte("spent_on", start).lt("spent_on", end)
      .order("spent_on", { ascending: false }).order("created_at", { ascending: false });
    if (error) throw error;
    state.spending = data;
  }
  const catName = (id) => (state.categories.find((c) => c.id === id) || {}).name || "Uncategorized";

  // ---------- layout ----------
  function header(withMonth) {
    return `<header class="top"><div class="top-inner">${LOGO_WHITE}
      ${withMonth ? `<div class="month"><button data-act="prev" aria-label="Previous month">‹</button><span>${monthLabel(state.year, state.month)}</span><button data-act="next" aria-label="Next month">›</button></div>` : ""}
      </div></header>`;
  }
  function nav() {
    const b = (v, label, icon) => `<button data-nav="${v}" class="${state.view === v ? "on" : ""}" aria-label="${label}">${ICONS[icon]}<span>${label}</span></button>`;
    return `<nav class="nav"><div class="nav-inner">${b("home", "Home", "home")}${b("history", "History", "list")}
      <button class="add" data-nav="add" aria-label="Add spending">${ICONS.plus}</button>
      ${b("budget", "Budget", "budget")}<button data-act="signout" aria-label="Sign out"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3"/></svg><span>Sign out</span></button></div></nav>`;
  }

  // ---------- views ----------
  function viewHome() {
    const totalBudget = state.categories.reduce((s, c) => s + Number(c.monthly_budget), 0);
    const spent = state.spending.reduce((s, t) => s + Number(t.amount), 0);
    const left = totalBudget - spent;
    const pct = totalBudget > 0 ? Math.min(100, (spent / totalBudget) * 100) : 0;
    const byCat = {};
    state.spending.forEach((t) => { byCat[t.category_id] = (byCat[t.category_id] || 0) + Number(t.amount); });

    const catRows = state.categories.map((c) => {
      const s = byCat[c.id] || 0, b = Number(c.monthly_budget);
      const over = b > 0 && s > b, p = b > 0 ? Math.min(100, (s / b) * 100) : (s > 0 ? 100 : 0);
      return `<div class="cat-row"><div class="cat-head"><b>${esc(c.name)}</b>
        <span class="${over ? "over" : ""}">${money(s)} of ${money(b)}</span></div>
        <div class="bar"><i class="${over || (b === 0 && s > 0) ? "over" : ""}" style="width:${p}%"></i></div></div>`;
    }).join("");

    const recent = state.spending.slice(0, 5).map(txRow).join("");
    return header(true) + `<main class="wrap">
      <div class="card hero"><div class="label">Left to spend this month</div>
        <div class="big ${left < 0 ? "over" : ""}">${money(left)}</div>
        <div class="bar"><i class="${left < 0 ? "over" : ""}" style="width:${pct}%"></i></div>
        <div class="sub"><span>Spent ${money(spent)}</span><span>Budget ${money(totalBudget)}</span></div></div>
      ${totalBudget === 0 ? `<div class="card"><p class="note" style="margin:0">Start by setting how much you want to spend in each category.</p><button class="btn gold" data-nav="budget">Set my budget</button></div>` : ""}
      <div class="section-title"><h2>Categories</h2></div>
      <div class="card">${catRows}</div>
      <div class="section-title"><h2>Recent</h2><a data-nav="history">See all</a></div>
      <div class="card">${recent || `<div class="empty">Nothing spent yet this month. Tap + to add something.</div>`}</div>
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
      ${html || `<div class="card"><div class="empty">No spending in ${monthLabel(state.year, state.month)}.</div></div>`}
    </main>` + nav();
  }

  function viewAdd() {
    const t = state.editing || { amount: "", category_id: (state.categories[0] || {}).id, note: "", spent_on: today() };
    if (!state.editing && state.year === now.getFullYear() && state.month === now.getMonth()) t.spent_on = today();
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

  function viewBudget() {
    const lines = state.categories.map((c) => `<div class="budget-line" data-id="${c.id}">
        <input type="text" value="${esc(c.name)}" aria-label="Category name" maxlength="40">
        <div class="money"><span>$</span><input type="number" min="0" step="1" inputmode="decimal" value="${Number(c.monthly_budget) || ""}" placeholder="0" aria-label="Monthly amount for ${esc(c.name)}"></div>
        <button class="icon-btn" data-act="delcat" aria-label="Remove ${esc(c.name)}">✕</button></div>`).join("");
    const total = state.categories.reduce((s, c) => s + Number(c.monthly_budget), 0);
    return header(false) + `<main class="wrap">
      <div class="section-title"><h2>Monthly budget</h2></div>
      <div class="card"><p class="note" style="margin-top:0">How much do you want to spend each month in each category? The same budget repeats every month.</p>
        <div id="lines">${lines}</div>
        <button class="link" data-act="addcat">+ Add a category</button>
        <div class="total-line"><span>Total per month</span><span id="budgetTotal">${money(total)}</span></div>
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
  async function render() {
    if (state.recovering) { app.innerHTML = viewAuth("newpass"); return; }
    if (!state.user) { app.innerHTML = viewAuth(state.authMode); return; }
    const v = state.view;
    app.innerHTML = v === "add" ? viewAdd() : v === "history" ? viewHistory() : v === "budget" ? viewBudget() : viewHome();
    window.scrollTo(0, 0);
    if (v === "add") { const a = document.getElementById("amt"); if (a && !state.editing) a.focus(); }
  }
  async function refresh() {
    try { await loadSpending(); } catch (e) { toast("Couldn't load: " + e.message); }
    render();
  }

  // ---------- events ----------
  app.addEventListener("click", async (e) => {
    const el = e.target.closest("[data-nav],[data-act],[data-auth],[data-edit],[data-cat]");
    if (!el) return;
    if (el.dataset.auth) { state.authMode = el.dataset.auth; render(); return; }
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
      state.month += act === "prev" ? -1 : 1;
      if (state.month < 0) { state.month = 11; state.year--; }
      if (state.month > 11) { state.month = 0; state.year++; }
      refresh();
    } else if (act === "signout") {
      await sb.auth.signOut();
    } else if (act === "delete" && state.editing) {
      if (!confirm("Delete this spending?")) return;
      const { error } = await sb.from("ob_spending").delete().eq("id", state.editing.id);
      if (error) return toast(error.message);
      state.editing = null; state.view = "home"; toast("Deleted"); refresh();
    } else if (act === "addcat") {
      const lines = document.getElementById("lines");
      const div = document.createElement("div");
      div.className = "budget-line"; div.dataset.id = "";
      div.innerHTML = `<input type="text" placeholder="New category" aria-label="Category name" maxlength="40">
        <div class="money"><span>$</span><input type="number" min="0" step="1" inputmode="decimal" placeholder="0" aria-label="Monthly amount"></div>
        <button class="icon-btn" data-act="delcat" aria-label="Remove category">✕</button>`;
      lines.appendChild(div); div.querySelector("input").focus();
    } else if (act === "delcat") {
      const line = el.closest(".budget-line");
      if (line.dataset.id && !confirm("Remove this category? Spending already logged in it will show as Uncategorized.")) return;
      line.dataset.removed = "1"; line.style.display = "none"; updateBudgetTotal();
    } else if (act === "savebudget") {
      saveBudget(el);
    }
  });

  function updateBudgetTotal() {
    let t = 0;
    document.querySelectorAll("#lines .budget-line").forEach((l) => { if (!l.dataset.removed) t += Number(l.querySelector("input[type=number]").value) || 0; });
    const out = document.getElementById("budgetTotal"); if (out) out.textContent = money(t);
  }
  app.addEventListener("input", (e) => { if (e.target.closest("#lines")) updateBudgetTotal(); });

  async function saveBudget(btn) {
    const err = document.getElementById("err"); err.textContent = "";
    btn.disabled = true;
    try {
      const lines = [...document.querySelectorAll("#lines .budget-line")];
      const removals = lines.filter((l) => l.dataset.removed && l.dataset.id).map((l) => l.dataset.id);
      const keep = lines.filter((l) => !l.dataset.removed);
      const updates = [], inserts = [];
      keep.forEach((l, i) => {
        const name = l.querySelector("input[type=text]").value.trim();
        const amt = Math.max(0, Number(l.querySelector("input[type=number]").value) || 0);
        if (!name) return;
        if (l.dataset.id) updates.push({ id: l.dataset.id, name, monthly_budget: amt, sort_order: i });
        else inserts.push({ name, monthly_budget: amt, sort_order: i });
      });
      if (removals.length) { const r = await sb.from("ob_categories").delete().in("id", removals); if (r.error) throw r.error; }
      for (const u of updates) {
        const r = await sb.from("ob_categories").update({ name: u.name, monthly_budget: u.monthly_budget, sort_order: u.sort_order }).eq("id", u.id);
        if (r.error) throw r.error;
      }
      if (inserts.length) { const r = await sb.from("ob_categories").insert(inserts); if (r.error) throw r.error; }
      await loadCategories();
      toast("Budget saved"); state.view = "home"; refresh();
    } catch (e) { err.textContent = e.message; btn.disabled = false; }
  }

  app.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target, err = document.getElementById("err");
    const btn = f.querySelector("button[type=submit]");
    if (err) err.textContent = "";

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
      const [y, m] = row.spent_on.split("-").map(Number);
      state.year = y; state.month = m - 1;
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
      try { await loadCategories(); await loadSpending(); }
      catch (e) { app.innerHTML = `<div class="auth">${LOGO_NAVY}<div class="card"><h3>Couldn't load your data</h3><p class="note">${esc(e.message)}</p><p class="note">If this is a new setup, make sure you ran supabase-setup.sql in Supabase.</p></div></div>`; return; }
    }
    render();
  }
  sb.auth.onAuthStateChange((event, session) => {
    if (event === "INITIAL_SESSION") return; // start() handles the first load
    if (event === "PASSWORD_RECOVERY") { state.recovering = true; render(); return; }
    const was = state.user && state.user.id;
    const nowId = session && session.user && session.user.id;
    if (was !== nowId && !state.recovering) { state.view = "home"; state.categories = []; state.spending = []; setTimeout(start, 0); }
  });
  start();

  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
})();
