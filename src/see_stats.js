// Profile page: rank image and the player/community comparison.
(function () {
  "use strict";
  const PAGE = "https://soksx.github.io/deadlock-stats-page/v3.html"; // src/stats_page.js
  const FRESH_MS = 10 * 60 * 1000, PAGE_START_MS = 12000, TIMEOUT_MS = 45000, ALL = 0, SIZES = [50, 100, 150, 300];
  // Groups of [id, name, format], in the order the stats page sends them.
  const GROUPS = [
    ["OVERALL", [["Kda", "KDA", "ratio"], ["KillsAssists", "Kills + assists"], ["DamageHealth", "Player damage / health", "ratio"]]],
    ["PER MATCH", [["Kills", "Kills"], ["Deaths", "Deaths"], ["Assists", "Assists"]]],
    ["AIM AND K/D", [["Accuracy", "Accuracy", "percent"], ["Crits", "Critical hit rate", "percent"], ["Kd", "K/D", "ratio"]]],
    ["DAMAGE", [["Damage", "Player damage / min"], ["DamageTaken", "Damage taken / min"], ["Objectives", "Objective damage / min"]]],
    ["ECONOMY", [["NetWorth", "Net worth / min"], ["LastHits", "Last hits"], ["Denies", "Denies"]]],
    ["HEALING", [["SelfHealing", "Self healing / min"], ["PlayerHealing", "Player healing / min"], ["HealPrevented", "Healing prevented"]]],
  ];
  const LESS_IS_BETTER = "Deaths", NEUTRAL = "DamageTaken"; // neutral: neither good nor bad, so it is left out of the group average
  const ERRORS = {
    net: "The stats service could not be reached.",
    http: "The stats service is unavailable.",
    rate: "The stats service is rate-limited.",
    empty: "No recent matches found for this player.",
    page: "The stats page did not load.",
  };

  let root, open = false, mode = "ranked", size = 50;
  let hero = ALL, heroName = "", nativeName = "", shownAccount = "", rankAccount = "";
  let request = null, counter = 0, blockedUntil = 0, chipsFor = null, current = null, tipOn = null;
  const cache = new Map(), groups = [];

  const valid = (p) => { try { return !!p && p.IsValid(); } catch (e) { return false; } };
  const find = (p, id) => { try { const r = p.FindChildTraverse(id); return valid(r) ? r : null; } catch (e) { return null; } };
  const own = (id) => find(root, "SeeStats" + id);
  const text = (p) => { try { return p && p.text ? String(p.text).trim() : ""; } catch (e) { return ""; } };
  const setText = (p, v) => { if (p) p.text = v; };
  const show = (p, on) => { if (p) p.style.visibility = on ? "visible" : "collapse"; };
  const toggle = (p, c, on) => { if (p) { if (on) p.AddClass(c); else p.RemoveClass(c); } };
  const on = (p, event, f) => { if (p) p.SetPanelEvent(event, f); };
  const same = (a, b) => a !== "" && a.toLowerCase() === b.toLowerCase();
  const children = (p) => { const list = []; for (let i = 0; p && i < p.GetChildCount(); i++) if (valid(p.GetChild(i))) list.push(p.GetChild(i)); return list; };
  const fromSnippet = (parent, id, snippet) => { const p = $.CreatePanel("Panel", parent, id); p.BLoadLayoutSnippet(snippet); return p; };

  const account = () => { const t = text(own("Account")); return /^[1-9]\d{0,9}$/.test(t) && Number(t) <= 4294967295 ? t : ""; };
  const playerName = () => { const p = find(root, "SelfName"); return text(p) || children(p).map(text).find(Boolean) || "PLAYER"; };
  const sectionName = () => text(children(find(root, "StatsTitle")).find((p) => p.BHasClass("statSectionName")));
  const allHeroes = () => { try { return $.Localize("#Citadel_Profile_Stats_All"); } catch (e) { return "All Heroes"; } };
  const modeName = () => (mode === "ranked" ? "Ranked" : "Standard");
  const key = () => account() + ":" + mode;
  // A hero's numbers within the selected number of matches. A size is only sent when it adds matches of that hero.
  const pick = (data, h) => (data.rows.get(h) || []).filter((r) => r.n <= size).pop();

  function updateRank() {
    const image = own("RankImage"), a = account();
    if (!image || a === rankAccount) return;
    rankAccount = a;
    image.visible = false;
    image.SetImage(a ? "https://api.deadlock-api.com/v1/players/" + a + "/rank/image?format=webp" : "");
    image.visible = !!a;
  }

  // ---- display ----
  function badge(v, neutral) {
    if (v === null) return "\u2014";
    if (neutral) return (v >= 50 ? "HIGHER " : "LOWER ") + Math.round(v) + "%";
    return (v >= 50 ? "TOP " : "BOTTOM ") + Math.max(1, Math.round(v >= 50 ? 100 - v : v)) + "%";
  }
  function value(v, format) {
    if (v === null) return "\u2014";
    if (format === "percent") return (v * 100).toFixed(1) + "%";
    if (format === "ratio") return v.toFixed(2);
    return v >= 10000 ? (v / 1000).toFixed(1) + "k" : v.toFixed(1);
  }
  function setBadge(p, v, neutral) {
    setText(p, badge(v, neutral));
    toggle(p, "good", v !== null && !neutral && v >= 50);
    toggle(p, "bad", v !== null && !neutral && v < 50);
  }
  function status(message, retry) { setText(own("Status"), message); show(own("Retry"), !!retry); }
  function showData(visible) { if (!visible) hideTip(); show(own("Grid"), visible); show(own("Footer"), visible); }

  function buildGrid() {
    let i = 0;
    GROUPS.forEach(([title, metrics], g) => {
      const panel = fromSnippet(own(g % 2 ? "Right" : "Left"), "SeeStatsGroup" + g, "SeeStatsGroup"), group = { title, badge: find(panel, "Badge"), metrics: [] };
      setText(find(panel, "GroupTitle"), title);
      for (const [id, name, format] of metrics) {
        const row = fromSnippet(panel, "SeeStatsMetric" + id, "SeeStatsMetric"), m = { id, name, format, i: i++, player: find(row, "Player"), community: find(row, "Community"), badge: find(row, "Badge") };
        setText(find(row, "MetricName"), name);
        hover(m.badge, () => metricTip(m));
        group.metrics.push(m);
      }
      hover(group.badge, () => groupTip(group));
      groups.push(group);
    });
  }

  const chipName = (p) => text(find(p, "HeroName"));
  function buildChips(data) {
    const list = own("Heroes");
    if (!list) return;
    const total = (h) => pick(data, h).count;
    const heroes = [...data.rows.keys()].filter((h) => h !== ALL && pick(data, h)).sort((a, b) => total(b) - total(a));
    show(list, true);
    const shown = heroes.map((h) => h + ":" + total(h)).join();
    if (chipsFor === shown) return;
    chipsFor = shown;
    list.RemoveAndDeleteChildren();
    for (const h of [ALL, ...heroes]) {
      const chip = fromSnippet(list, "SeeStatsHero" + h, "SeeStatsHero");
      chip.SetDialogVariableInt("hero_id", h);
      if (h === ALL) setText(find(chip, "HeroName"), allHeroes());
      setText(find(chip, "HeroCount"), String(total(h)));
      on(chip, "onactivate", () => { hero = h; heroName = h === ALL ? "" : chipName(chip); render(); });
    }
  }
  // The game's own hero list picks the hero too; it only tells us the hero's name.
  function followNative(name) {
    if (!name || same(name, allHeroes())) { hero = ALL; heroName = ""; return; }
    const chip = children(own("Heroes")).find((c) => same(chipName(c), name));
    hero = chip ? Number(chip.id.slice("SeeStatsHero".length)) : null;
    heroName = name;
  }

  function render() {
    const data = cache.get(key());
    if (!open || !data) return false;
    buildChips(data);
    if (hero === null) followNative(heroName);
    for (const c of children(own("Heroes"))) toggle(c, "selected", c.id === "SeeStatsHero" + hero);
    const row = pick(data, hero), played = pick(data, ALL).count;
    if (!row) {
      showData(false);
      status(heroName + " was not played in the last " + played + " " + modeName() + " matches.");
      return true;
    }
    for (const g of groups) {
      const used = [];
      for (const m of g.metrics) {
        setText(m.player, value(row.p[m.i], m.format));
        setText(m.community, value(row.c[m.i], m.format));
        setBadge(m.badge, row.s[m.i], m.id === NEUTRAL);
        if (m.id !== NEUTRAL) used.push(row.s[m.i]);
      }
      setBadge(g.badge, used.includes(null) ? null : used.reduce((a, b) => a + b, 0) / used.length);
    }
    current = { row, data };
    showData(true);
    setText(own("Sample"), modeName() + (hero === ALL ? ": last " : " " + heroName + ": " + row.count + " of the last ") + played + " matches");
    setText(own("Basis"), hero === ALL ? "Compared with players of the same heroes" : "Compared with other " + heroName + " players");
    if (data.error) status(data.error, true);
    else if (data.stage === 1) status("Loading community data...");
    else status(data.full ? "Comparison loaded." : "Comparison loaded. Adding older matches...");
    return true;
  }

  // ---- hover ----
  function metricTip(m) {
    const { row, data } = current, s = row.s[m.i], neutral = m.id === NEUTRAL, fewer = m.id === LESS_IS_BETTER, title = m.name.toUpperCase();
    if (s === null) return title + "<br><br>There is no community data to compare with.";
    const lines = [title + ": " + badge(s, neutral), "",
      "The average of " + value(row.p[m.i], m.format) + " is " + (neutral ? "higher" : "better") + " than about " + s + "% of single matches by " + (hero === ALL ? "players of the same heroes" : heroName + " players") + "."
      + (neutral ? " That is neither good nor bad." : fewer ? " Fewer deaths is better." : "")];
    const d = row.d && row.d[m.i];
    if (d) {
      const [more, less] = fewer ? [" or less", " or more"] : [" or more", " or less"], [top, bottom] = neutral ? ["Highest", "Lowest"] : ["Top", "Bottom"];
      const line = (name, v, suffix) => name + ": " + value(v, m.format) + (v === 0 ? "" : suffix);
      lines.push("", "Typical single matches:", line(top + " 10%", d[0], more), line(top + " 25%", d[1], more), line("Middle", d[2], ""), line(bottom + " 25%", d[3], less));
    } else lines.push("");
    lines.push("Average: " + value(row.c[m.i], m.format), "");
    lines.push(d ? "This ranks single matches, not players. Averages vary less than single matches, so they rarely reach the top or bottom." : data.error ? "" : "More details appear when loading finishes.");
    return lines.join("<br>");
  }
  function groupTip(g) {
    const used = g.metrics.filter((m) => m.id !== NEUTRAL), lines = [g.title, "", "The average of these percentiles:", ...used.map((m) => m.name + ": " + badge(current.row.s[m.i]))];
    if (used.length < g.metrics.length) lines.push("", "Damage taken is not included, because it is neither good nor bad.");
    return lines.join("<br>");
  }
  function hideTip() {
    if (tipOn) try { $.DispatchEvent("UIHideTextTooltip", tipOn); } catch (e) {}
    tipOn = null;
  }
  function hover(p, tip) {
    on(p, "onmouseover", () => { if (!current) return; try { $.DispatchEvent("UIShowTextTooltip", p, tip()); tipOn = p; } catch (e) { $.Msg("[SeeStats] " + e); } });
    on(p, "onmouseout", hideTip);
  }

  // ---- loading ----
  function stop() {
    request = null;
    const web = own("Web");
    if (!web) return;
    try { web.SetURL("about:blank"); } catch (e) {}
    web.visible = false;
  }
  const waitText = () => " Try again in " + Math.ceil((blockedUntil - Date.now()) / 1000) + " seconds.";
  function fail(code, http, retryAfter) {
    const data = cache.get(key());
    stop();
    if (data && data.stage === 2) { data.stage = 3; data.full = true; render(); return; } // only the older matches are missing
    if (code === "rate") blockedUntil = Date.now() + Math.max(5, retryAfter || 0) * 1000;
    const message = (ERRORS[code] || ERRORS.net) + (http ? " (HTTP " + http + ")" : "") + (code === "rate" ? waitText() : "");
    if (data) { data.error = "Community data is missing. " + message; render(); } else { showData(false); status(message, code !== "empty"); }
  }
  function load(force) {
    stop();
    if (!open) return;
    const a = account(), data = cache.get(key()), web = own("Web");
    if (!a) { showData(false); status("The viewed profile account is unavailable.", true); return; }
    if (data && data.full && !force && Date.now() - data.at < FRESH_MS) { render(); return; }
    showData(false);
    show(own("Heroes"), false);
    if (Date.now() < blockedUntil) { status(ERRORS.rate + waitText(), true); return; }
    cache.delete(key());
    chipsFor = null;
    status("Loading " + modeName() + " comparison...");
    request = { id: "p" + Date.now().toString(36) + (++counter).toString(36), at: Date.now(), up: false, parts: {} };
    if (!web) { fail("page"); return; }
    web.visible = true;
    try { web.SetIgnoreCursor(true); } catch (e) {}
    try { web.SetURL(PAGE + "#a=" + a + "&m=" + mode + "&r=" + request.id); } catch (e) { fail("page"); }
  }
  function store(list, stage) { // stage 1: player only, 2: compared, 3: compared with older matches
    const full = stage === 3, rows = new Map();
    for (const [h, n, count, p, c, s, d] of list) {
      const none = p.map(() => null);
      if (!rows.has(h)) rows.set(h, []);
      const before = rows.get(h)[0]; // a hero's community numbers are the same for every size
      rows.get(h).push({ n, count, p, c: c || none, s: s || none, d: d || (before && before.d) });
    }
    if (cache.size >= 12) cache.delete(cache.keys().next().value);
    cache.set(key(), { at: Date.now(), rows, stage, full });
    if (full) stop();
    render();
  }
  function onTitle(...args) {
    const title = args.length > 1 ? args[1] : args[0];
    if (!request || !open || typeof title !== "string" || title.length > 4096 || title.indexOf("DLS5:") !== 0) return;
    try {
      const m = JSON.parse(title.slice(5));
      if (m.r !== request.id) return;
      request.up = true;
      if (m.t === "err") fail(m.c, m.st, m.ra);
      if (m.t !== "rows") return;
      const parts = (request.parts[m.s] = request.parts[m.s] || []);
      parts[m.i] = m.d;
      if (parts.filter(Boolean).length === m.n) store([].concat(...parts), m.s);
    } catch (e) { if (request) fail("net"); }
  }

  // ---- panel ----
  function setOpen(next) {
    open = next;
    hideTip();
    show(own("Panel"), open);
    setText(own("OpenText"), open ? "BACK TO STATS" : "VS COMMUNITY");
    if (!open) { stop(); return; }
    setText(own("Title"), playerName() + " VS COMMUNITY");
    shownAccount = account();
    nativeName = heroName = sectionName();
    hero = nativeName ? null : ALL;
    load();
  }
  function setMode(next) {
    const changed = mode !== next;
    mode = next;
    toggle(own("Ranked"), "selected", mode === "ranked");
    toggle(own("Standard"), "selected", mode === "standard");
    if (changed) { chipsFor = null; load(); }
  }
  function tick() {
    if (!valid(root)) return;
    try {
      updateRank();
      if (open && account() !== shownAccount) setOpen(false);
      if (open) {
        const name = sectionName();
        if (name !== nativeName) { nativeName = name; followNative(name); render(); }
        else if (hero === null) render(); // hero names appear a moment after their buttons
        if (request) {
          const age = Date.now() - request.at;
          if (!request.up && age > PAGE_START_MS) fail("page");
          else if (age > TIMEOUT_MS) fail("net");
        }
      }
    } catch (e) { $.Msg("[SeeStats] " + e); }
    $.Schedule(0.5, tick);
  }
  function start() {
    root = $.GetContextPanel();
    buildGrid();
    setOpen(false);
    setMode(mode);
    on(own("Open"), "onactivate", () => setOpen(!open));
    on(own("Ranked"), "onactivate", () => setMode("ranked"));
    on(own("Standard"), "onactivate", () => setMode("standard"));
    on(own("Retry"), "onactivate", () => load(true));
    on(own("Statlocker"), "onactivate", () => { const a = account(); if (a) $.DispatchEvent("ExternalBrowserGoToURL", "https://statlocker.gg/profile/" + a + "/matches"); });
    on(own("Credit"), "onactivate", () => $.DispatchEvent("ExternalBrowserGoToURL", "https://deadlock-api.com/"));
    on(own("Size"), "oninputsubmit", () => {
      const s = own("Size").GetSelected(), n = s ? Number(String(s.id).replace(/\D/g, "")) : 0;
      if (!SIZES.includes(n) || n === size) return;
      size = n;
      if (!render()) load();
    });
    const web = own("Web");
    if (web) $.RegisterEventHandler("HTMLTitle", web, onTitle);
    tick();
  }
  $.Schedule(0.01, start);
})();
