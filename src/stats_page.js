// Runs in the mod's hidden HTML panel, published as a web page because the game only opens https addresses. Fetches the stats, compares them per hero and reports back through the page title.
(() => {
  addEventListener("hashchange", () => location.reload()); // a new request does not reload the page by itself
  // a: account, m: mode, r: request. They come after the # so they are never sent to the web host.
  const q = Object.fromEntries(new URLSearchParams(location.hash.slice(1)));
  if (!/^[1-9]\d{0,9}$/.test(q.a) || !/^(ranked|standard)$/.test(q.m) || !/^\w{1,40}$/.test(q.r)) return;
  const API = "https://api.deadlock-api.com/v1/", MODE = q.m === "ranked" ? "ranked" : "unranked";
  const BATCH = 150, SIZES = [50, 100, 150, 300], P = [1, 5, 10, 25, 50, 75, 90, 95, 99];
  let out = Promise.resolve();
  const send = (messages) => {
    out = out.then(async () => {
      for (const m of messages) {
        document.title = "DLS5:" + JSON.stringify({ r: q.r, ...m });
        await new Promise((f) => setTimeout(f, 25));
      }
    });
    return out;
  };
  const num = (v) => {
    if (Array.isArray(v)) {
      for (let i = v.length - 1; i >= 0; i--) { const n = num(v[i]); if (n !== null) return n; }
      return null;
    }
    return typeof v === "number" && isFinite(v) ? Math.max(0, v) : null;
  };
  const add = (a, b) => (a === null || b === null ? null : a + b);
  const div = (a, b) => (a === null || b === null ? null : a / Math.max(1, b));
  const min = (k) => (x) => (x[k] === null || x.t === null ? null : x[k] / (Math.max(1, x.t) / 60));
  // [community field, decimals, value for one match], in the order the mod displays them
  const METRICS = [
    ["kda", 2, (x) => div(add(x.kills, x.assists), x.deaths)],
    ["kills_plus_assists", 1, (x) => add(x.kills, x.assists)],
    ["player_damage_per_health", 2, (x) => div(x.player_damage, x.max_health)],
    ["kills", 1, (x) => x.kills],
    ["deaths", 1, (x) => x.deaths],
    ["assists", 1, (x) => x.assists],
    ["accuracy", 3, (x) => div(x.shots_hit, add(x.shots_hit, x.shots_missed))],
    ["crit_shot_rate", 3, (x) => div(x.hero_bullets_hit_crit, add(x.hero_bullets_hit_crit, x.hero_bullets_hit))],
    ["kd", 2, (x) => div(x.kills, x.deaths)],
    ["player_damage_per_min", 1, min("player_damage")],
    ["player_damage_taken_per_min", 1, min("player_damage_taken")],
    ["boss_damage_per_min", 1, min("boss_damage")],
    ["net_worth_per_min", 1, min("net_worth")],
    ["last_hits", 1, (x) => x.last_hits],
    ["denies", 1, (x) => x.denies],
    ["self_healing_per_min", 1, min("self_healing")],
    ["player_healing_per_min", 1, min("player_healing")],
    ["heal_prevented", 1, (x) => x.heal_prevented],
  ];
  const SERIES = ["net_worth", "player_damage", "player_damage_taken", "max_health", "boss_damage", "self_healing", "player_healing", "heal_prevented", "shots_hit", "shots_missed", "hero_bullets_hit_crit", "hero_bullets_hit"];
  const round = (v, d) => (v === null ? null : Number(v.toFixed(d)));
  const get = async (path, params) => {
    let r;
    try { r = await fetch(API + path + "?" + new URLSearchParams(params), { signal: AbortSignal.timeout(20000) }); } catch { throw { c: "net" }; }
    if (!r.ok) throw { c: r.status === 429 ? "rate" : "http", st: r.status, ra: Number(r.headers.get("retry-after")) || 0 };
    try { return await r.json(); } catch { throw { c: "net" }; }
  };
  const matches = async (newest) => {
    const data = await get("matches/metadata", {
      include_info: false, extra_match_columns: "duration_s", include_player_kda: true, only_filtered_players: true,
      match_mode: MODE, account_ids: q.a, extra_player_columns: ["last_hits", "denies", ...SERIES.map((s) => "stats." + s)].join(","),
      order_by: "start_time", order_direction: "desc", limit: BATCH, format: "json", ...(newest ? { max_match_id: newest } : {}),
    }).catch((e) => { throw e.st === 404 ? { c: "empty" } : e; }); // 404 = no matches
    const rows = [];
    for (const m of Array.isArray(data) ? data : []) {
      const p = (m.players || []).find((x) => String(x.account_id) === String(q.a));
      if (!p) continue;
      const x = { id: m.match_id, hero: p.hero_id, t: num(m.duration_s) };
      for (const k of ["kills", "deaths", "assists", "last_hits", "denies"]) x[k] = num(p[k]);
      for (const k of SERIES) x[k] = num(p.stats?.[k] ?? p["stats_" + k]);
      rows.push(x);
    }
    return rows;
  };
  const mean = (list) => {
    let sum = 0, n = 0;
    for (const v of list) if (v !== null) { sum += v; n++; }
    return n ? sum / n : null;
  };
  // Community numbers for a set of matches: every hero's distribution, weighted by how often it was played.
  const baseline = (rows, heroes, field) => {
    const weight = new Map();
    for (const x of rows) weight.set(x.hero, (weight.get(x.hero) || 0) + 1);
    const sum = Array(P.length + 1).fill(0);
    let total = 0;
    for (const [hero, w] of weight) {
      const e = heroes.get(hero)?.[field];
      if (!e) continue;
      const v = [e.avg, ...P.map((p) => e["percentile" + p])];
      if (v.some((n) => typeof n !== "number" || !isFinite(n))) continue;
      v.forEach((n, i) => { sum[i] += n * w; });
      total += w;
    }
    return total ? sum.map((n) => n / total) : null;
  };
  const percentile = (v, b, lowerIsBetter) => {
    let r = 99;
    if (v <= b[1]) r = 1;
    else for (let i = 1; i < P.length; i++) if (v <= b[i + 1]) {
      const span = b[i + 1] - b[i];
      r = span > 0 ? P[i - 1] + ((v - b[i]) / span) * (P[i] - P[i - 1]) : P[i];
      break;
    }
    return Math.min(99, Math.max(1, lowerIsBetter ? 100 - r : r));
  };
  const compare = (rows, heroes) => {
    const p = [], c = [], s = [], d4 = []; // d4: the community's top 10%, top 25%, middle and bottom 25%
    for (const [field, d, f] of METRICS) {
      const v = mean(rows.map(f)), b = heroes && baseline(rows, heroes, field);
      p.push(round(v, d));
      c.push(b ? round(b[0], d) : null);
      s.push(b && v !== null ? Math.round(percentile(v, b, field === "deaths")) : null);
      d4.push(b ? (field === "deaths" ? [10, 25, 50, 75] : [90, 75, 50, 25]).map((n) => round(b[P.indexOf(n) + 1], d)) : null);
    }
    return heroes ? [p, c, s, d4] : [p];
  };
  const report = (rows, heroes, stage) => {
    const parts = [[]], sent = new Map();
    let size = 0;
    for (const n of SIZES) {
      const byHero = new Map([[0, rows.slice(0, n)]]); // the last n matches; 0 = all heroes
      for (const x of byHero.get(0)) {
        if (!byHero.has(x.hero)) byHero.set(x.hero, []);
        byHero.get(x.hero).push(x);
      }
      for (const [hero, list] of byHero) {
        if (sent.get(hero) === list.length) continue; // same matches as for the previous size
        const row = [hero, n, list.length, ...compare(list, heroes)];
        if (heroes && (stage < 3 || (hero && sent.has(hero)))) row.pop(); // the hover details come last, and once per hero
        sent.set(hero, list.length);
        const length = JSON.stringify(row).length;
        if (size && size + length > 1700) { parts.push([]); size = 0; }
        parts[parts.length - 1].push(row);
        size += length + 1;
      }
    }
    return send(parts.map((d, i) => ({ t: "rows", s: stage, i, n: parts.length, d })));
  };
  send([{ t: "up" }]);
  const fail = (e) => send([{ t: "err", c: e?.c || "net", st: e?.st || 0, ra: e?.ra || 0 }]);
  // The full community data is instant when the service has it cached, but can take 20 s or fail otherwise.
  // If it fails or takes over a second, also ask for a 20,000 match sample and use whichever comes first.
  const community = new Promise((resolve, reject) => {
    let waiting = 0, sampled = false;
    const ask = (extra) => {
      waiting++;
      get("analytics/player-stats/metrics", { match_mode: MODE, bucket: "hero", ...extra }).then((list) => {
        clearTimeout(timer);
        resolve(new Map(list.map((h) => [h.bucket, h])));
      }, (e) => {
        waiting--;
        clearTimeout(timer);
        if (e.c !== "rate") sample();
        if (!waiting) reject(e);
      });
    };
    const sample = () => { if (!sampled) { sampled = true; ask({ max_matches: 20000 }); } };
    const timer = setTimeout(sample, 1000);
    ask({});
  });
  let ready = false;
  community.then(() => { ready = true; }, () => {});
  matches().then(async (rows) => {
    if (!rows.length) return fail({ c: "empty" });
    if (!ready) await report(rows, null, 1); // show the player's own numbers while the community data loads
    const heroes = await community;
    if (rows.length < BATCH) return report(rows, heroes, 3);
    await report(rows, heroes, 2); // then add the previous matches, for the 300 option
    const known = new Set(rows.map((x) => x.id)), older = await matches(Math.min(...known) - 1).catch(() => []);
    await report([...rows, ...older.filter((x) => !known.has(x.id))], heroes, 3);
  }).catch(fail);
})();
