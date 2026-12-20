// Checks the built mod against a fake game UI and a fake stats service:
//   node simulate.mjs <decompiled mod> <decompiled game layouts> <stats page>
import fs from "node:fs";
import { createWorld, pageScript, pageUrl, runPage } from "./fake_panorama.mjs";

const [mod, game, page] = process.argv.slice(2);
const script = mod + "/panorama/scripts/see_stats.vjs", LAYOUTS = "/panorama/layout/", layout = mod + LAYOUTS + "citadel_db_page_profile.vxml";
const PAGE = pageUrl(script), CODE = pageScript(page), HERO_NAMES = { 6: "Abrams", 15: "Bebop", 25: "Warden" };
const FIELDS = ["kda", "kills_plus_assists", "player_damage_per_health", "kills", "deaths", "assists", "accuracy", "crit_shot_rate", "kd", "player_damage_per_min", "player_damage_taken_per_min", "boss_damage_per_min", "net_worth_per_min", "last_hits", "denies", "self_healing_per_min", "player_healing_per_min", "heal_prevented"];
const SERIES = ["net_worth", "player_damage", "player_damage_taken", "max_health", "boss_damage", "self_healing", "player_healing", "heal_prevented", "shots_hit", "shots_missed", "hero_bullets_hit_crit", "hero_bullets_hit"];
// 200 matches, newest first: Bebop (15) in 3 of 5 with 10 kills, Abrams (6) in 2 of 5 with 5 kills.
const MATCHES = Array.from({ length: 200 }, (_, i) => {
  const hero = i % 5 < 3 ? 15 : 6, p = { account_id: 123456, hero_id: hero, kills: hero === 15 ? 10 : 5, deaths: 5, assists: 5, last_hits: 100, denies: 2 };
  for (const s of SERIES) p["stats_" + s] = [0, 500, 1000];
  return { match_id: 1000 - i, duration_s: 1200, players: [p] };
});
const distribution = (middle) => Object.fromEntries([["avg", middle], ...[1, 5, 10, 25, 50, 75, 90, 95, 99].map((q) => ["percentile" + q, (middle * 2 * q) / 100])]);
const COMMUNITY = [[15, 10], [6, 20], [25, 1]].map(([bucket, middle]) => ({ bucket, ...Object.fromEntries(FIELDS.map((f) => [f, distribution(middle)])) }));

function service(options) {
  const calls = [];
  const find = (q) => (options.data ?? MATCHES).filter((m) => m.match_id <= Number(q.get("max_match_id") ?? Infinity)).slice(0, Number(q.get("limit")));
  const fetch = async (url) => {
    calls.push(url);
    const kind = url.includes("/matches/metadata") ? "matches" : "community", status = (kind === "community" && !url.includes("max_matches") && options.full) || (options[kind] ?? 200);
    if (url.includes("max_match_id") && options.older) return { ok: false, status: options.older, headers: new Map() };
    if (kind === "community" && options.hold && !url.includes("max_matches")) await options.hold;
    return { ok: status === 200, status, headers: new Map([["retry-after", "30"]]), json: async () => (kind === "matches" ? find(new URL(url).searchParams) : COMMUNITY) };
  };
  return { calls, fetch };
}
function open(options = {}) {
  const s = service(options);
  let pending = 0;
  const w = createWorld(script, layout, {
    heroNames: HERO_NAMES,
    onNavigate(url, title) {
      if (!url.startsWith(PAGE + "#") || options.blocked) return;
      const setTimeout = (f, ms) => { if (ms >= 1000 && !options.slow) return null; pending++; return setImmediate(() => { pending--; f(); }); }; // long waits only end when a test asks for it
      runPage(CODE, url, title, { fetch: s.fetch, setTimeout, clearTimeout() {} });
    },
  });
  w.calls = s.calls;
  w.settle = async () => { for (let quiet = 0; quiet < 5;) { await new Promise((f) => setImmediate(f)); quiet = pending ? 0 : quiet + 1; } w.run(1); };
  w.counts = () => w.chips().map((c) => c.kids.map((k) => k.text).join(" ")).join();
  w.sample = () => w.own("Sample").text;
  w.add(w.find("SelfName"), "", "Tester");
  w.section().text = "All Heroes";
  w.own("Account").text = options.account ?? "123456";
  w.run(1);
  return w;
}
let failed = 0, passed = 0;
const check = (name, ok, detail) => { console.log(`  ${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : " -> " + JSON.stringify(detail)}`); if (ok) passed++; else failed++; };
const rank = (w, a) => w.own("RankImage").visible && (w.own("RankImage").image ?? "").includes(`/players/${a}/rank/`);

{ // rank
  const w = open({ account: "" });
  w.run(3); w.own("Account").text = "123456"; w.run(1);
  check("rank shows when the account arrives late", rank(w, 123456), w.images);
  w.own("Account").text = "654321"; w.run(1);
  check("rank follows a switch to another player", rank(w, 654321), w.images);
  w.run(60);
  check("one image request per player, no stats request", w.images.length === 2 && w.calls.length === 0, [w.images, w.calls]);
}
{ // comparison
  const w = open();
  check("starts closed", !w.shown(w.own("Panel")) && w.own("OpenText").text === "VS COMMUNITY");
  w.click("Open"); await w.settle();
  check("comparison loads", w.status() === "Comparison loaded." && w.shown(w.own("Panel")) && w.shown(w.own("Grid")) && w.own("OpenText").text === "BACK TO STATS", w.status());
  check("title names the player", w.own("Title").text === "Tester VS COMMUNITY", w.own("Title").text);
  check("matches in two batches, only the viewed player's data", w.calls.length === 3 && w.calls.filter((u) => u.includes("only_filtered_players=true") && u.includes("limit=150")).length === 2 && w.calls[2].includes("max_match_id=850"), w.calls);
  check("all heroes: average of both heroes", w.metric("Kills") === "8.0", w.metric("Kills"));
  check("all heroes: community weighted by heroes played", w.metric("Kills", "Community") === "14.0", w.metric("Kills", "Community"));
  check("hero buttons sorted by matches", w.counts() === "All Heroes 50,Bebop 30,Abrams 20", w.counts());
  w.chip("Bebop").events.onactivate();
  check("hero button compares that hero", w.metric("Kills") === "10.0" && w.metric("Kills", "Community") === "10.0" && w.metric("Kills", "Badge") === "TOP 50%", [w.metric("Kills"), w.metric("Kills", "Badge")]);
  check("selected hero is highlighted", w.chip("Bebop").BHasClass("selected") && !w.chip("All Heroes").BHasClass("selected"));
  w.section().text = "Abrams"; w.run(1);
  check("the game's hero list selects the hero", w.metric("Kills") === "5.0" && w.sample() === "Ranked Abrams: 20 of the last 50 matches", w.sample());
  w.size(150);
  check("match count changes the hero and the buttons without loading", w.sample() === "Ranked Abrams: 60 of the last 150 matches" && w.counts() === "All Heroes 150,Bebop 90,Abrams 60" && w.chip("Abrams").BHasClass("selected") && w.calls.length === 3, [w.sample(), w.counts()]);
  w.size(300);
  check("300 uses everything there is", w.sample() === "Ranked Abrams: 80 of the last 200 matches" && w.counts() === "All Heroes 200,Bebop 120,Abrams 80", [w.sample(), w.counts()]);
  w.section().text = "Warden"; w.run(1);
  check("hero without matches is explained", w.status() === "Warden was not played in the last 200 Ranked matches." && !w.shown(w.own("Grid")), w.status());
  w.section().text = "All Heroes"; w.run(1);
  check("back to all heroes", w.sample() === "Ranked: last 200 matches", w.sample());
  w.click("Standard"); await w.settle();
  check("standard matches load separately", w.calls.length === 6 && w.calls.slice(3).every((u) => u.includes("match_mode=unranked")) && w.own("Standard").BHasClass("selected") && !w.own("Ranked").BHasClass("selected"), w.calls.length);
  w.click("Ranked"); await w.settle();
  check("ranked comes back from memory", w.calls.length === 6 && w.status() === "Comparison loaded." && w.own("Ranked").BHasClass("selected"), w.calls.length);
  w.click("Open"); check("button returns to the stats", !w.shown(w.own("Panel")));
  w.click("Open"); await w.settle(); w.own("Account").text = "654321"; w.run(1);
  check("switching player closes the comparison", !w.shown(w.own("Panel")));
  w.click("Statlocker"); check("statlocker opens the viewed player", w.opened.at(-1)[1] === "https://statlocker.gg/profile/654321/matches", w.opened.at(-1));
  check("no script errors", w.log.length === 0, w.log);
}
{ // opened from a hero
  const w = open(); w.section().text = "Abrams"; w.run(1); w.click("Open"); await w.settle();
  check("opens on the hero already selected", w.sample() === "Ranked Abrams: 20 of the last 50 matches", w.sample());
}
{ // hover
  const w = open(); w.click("Open"); await w.settle();
  const rows = [...w.own("Left").kids, ...w.own("Right").kids].flatMap((g) => g.kids.filter((k) => k.BHasClass("SeeStatsMetric")));
  const bad = rows.filter((r) => !w.tip(r).startsWith(r.FindChildTraverse("MetricName").text.toUpperCase() + ": ") || /undefined|NaN|null/.test(w.tip(r)));
  check("all 18 stats explain themselves", rows.length === 18 && !bad.length, bad.map((r) => w.tip(r)));
  check("all heroes are named as such", w.tip(w.own("MetricKills")).includes("single matches by players of the same heroes") && w.tip(w.own("MetricKills")).includes("Average: 14.0"), w.tip(w.own("MetricKills")));
  w.chip("Bebop").events.onactivate();
  const kills = w.tip(w.own("MetricKills")), deaths = w.tip(w.own("MetricDeaths")), taken = w.tip(w.own("MetricDamageTaken")), group = w.tip(w.own("Group3"));
  check("typical values", ["KILLS: TOP 50%", "The average of 10.0 is better than about 50% of single matches by Bebop players.", "Top 10%: 18.0 or more", "Top 25%: 15.0 or more", "Middle: 10.0", "Bottom 25%: 5.0 or less", "Average: 10.0"].every((t) => kills.includes(t)), kills);
  check("fewer deaths is better", ["Top 10%: 2.0 or less", "Bottom 25%: 15.0 or more", "Fewer deaths is better."].every((t) => deaths.includes(t)), deaths);
  check("damage taken is neutral", /HIGHER|LOWER/.test(taken) && taken.includes("Highest 10%:") && !/better|Top|TOP/.test(taken), taken);
  check("group badge lists its stats", group.startsWith("DAMAGE<br>") && group.includes("Player damage / min: ") && !group.includes("Damage taken / min") && group.includes("not included"), group);
  w.size(150); check("other match counts keep the typical values", w.tip(w.own("MetricKills")).includes("Middle: 10.0"));
  w.click("Open"); check("closing hides the hover text", w.opened.at(-1)[0] === "UIHideTextTooltip", w.opened.at(-1)[0]);
  check("no script errors while hovering", w.log.length === 0, w.log);
}
{ // a hero that only appears in the older matches
  const data = MATCHES.map((m, i) => (i === 120 ? { ...m, players: [{ ...m.players[0], hero_id: 25 }] } : m));
  const w = open({ data }); w.section().text = "Warden"; w.run(1); w.click("Open"); await w.settle();
  check("hero outside the selected matches is explained", w.status() === "Warden was not played in the last 50 Ranked matches." && !w.chip("Warden"), w.status());
  w.size(150); check("a higher match count finds the hero", w.sample() === "Ranked Warden: 1 of the last 150 matches" && w.shown(w.own("Grid")) && w.chip("Warden").BHasClass("selected"), w.sample());
  w.size(50); check("a lower match count explains it again", !w.shown(w.own("Grid")) && w.shown(w.own("Heroes")), w.status());
}
{ // changes while loading
  let release; const w = open({ hold: new Promise((f) => { release = f; }) }); w.click("Open"); w.click("Standard"); w.size(100); await w.settle(); release(); await w.settle();
  check("mode and match count can change while loading", w.status() === "Comparison loaded." && w.sample() === "Standard: last 100 matches", [w.status(), w.sample()]);
}
{ // slow community data
  let release; const w = open({ hold: new Promise((f) => { release = f; }) }); w.click("Open"); await w.settle();
  check("player numbers show before the community data", w.metric("Kills") === "8.0" && w.metric("Kills", "Badge") === "\u2014" && w.status() === "Loading community data...", w.status());
  check("hover works before the community data", w.tip(w.own("MetricKda")).includes("no community data"), w.tip(w.own("MetricKda")));
  release(); await w.settle();
  check("community data fills in", w.status() === "Comparison loaded." && w.metric("Kills", "Badge") !== "\u2014", w.status());
}
{ // community data that never arrives in time, or fails at once
  let w = open({ hold: new Promise(() => {}), slow: true }); w.click("Open"); await w.settle();
  check("slow community data is replaced by the smaller sample", w.status() === "Comparison loaded." && w.calls.length === 4 && w.calls.some((u) => u.includes("max_matches=20000")), [w.status(), w.calls.length]);
  w = open({ full: 504 }); w.click("Open"); await w.settle();
  check("failed community data is replaced by the smaller sample", w.status() === "Comparison loaded." && w.calls.length === 4, [w.status(), w.calls.length]);
  w = open({ community: 429 }); w.click("Open"); await w.settle();
  check("no extra request when rate-limited", w.calls.length === 2 && /rate-limited/.test(w.status()), [w.status(), w.calls.length]);
}
{ // failures
  let w = open({ older: 500 }); w.click("Open"); await w.settle(); w.size(300);
  check("failed older matches keep the first comparison", w.status() === "Comparison loaded." && w.chip("Bebop").kids[1].text === "90", [w.status(), w.counts()]);
  w = open({ community: 504 }); w.click("Open"); await w.settle();
  check("community failure keeps the player numbers", w.metric("Kills") === "8.0" && /missing.*HTTP 504/.test(w.status()) && w.shown(w.own("Retry")), w.status());
  w = open({ matches: 429 }); w.click("Open"); await w.settle(); const calls = w.calls.length;
  check("rate limit is explained", /rate-limited.*30 seconds/.test(w.status()), w.status());
  w.click("Retry"); await w.settle(); check("no requests while rate-limited", w.calls.length === calls, w.calls.length);
  w.run(31); w.click("Retry"); await w.settle(); check("retry works after the wait", w.calls.length > calls, w.calls.length);
  w = open({ matches: 404 }); w.click("Open"); await w.settle();
  check("404 means no matches", w.status() === "No recent matches found for this player." && !w.shown(w.own("Retry")), w.status());
  w = open({ data: [] }); w.click("Open"); await w.settle();
  check("player without matches", w.status() === "No recent matches found for this player.", w.status());
  const options = { blocked: true }; w = open(options); w.click("Open"); w.run(13);
  check("a page that does not load is explained", w.status() === "The stats page did not load." && w.shown(w.own("Retry")) && w.own("Web").url === "about:blank", w.status());
  options.blocked = false; w.click("Retry"); await w.settle(); check("retry loads the page again", w.status() === "Comparison loaded.", w.status());
}
{ // right-click menu
  const w = createWorld(mod + "/panorama/scripts/see_stats_menu.vjs", mod + LAYOUTS + "citadel_ui_context_menu_player.vxml");
  const id = w.add(w.find("ProfileCard"), "SeeStatsCardAccount", ""); w.run(1);
  const button = w.own("MenuRow").FindChildTraverse("MenuButton");
  button.events.onactivate(); check("menu waits for the account", w.opened.length === 0, w.opened);
  id.text = "123456"; button.events.onactivate();
  check("menu opens the player's profile", w.opened[0]?.[0] === "CitadelShowProfilePageForAccount" && w.opened[0][1] === 123456, w.opened);
}
{ // files
  for (const f of fs.readdirSync(game + LAYOUTS).filter((f) => f.endsWith(".vxml"))) {
    const ours = fs.readFileSync(mod + LAYOUTS + f, "utf8").split("\n"); let at = 0;
    const missing = fs.readFileSync(game + LAYOUTS + f, "utf8").split("\n").find((line) => { const i = ours.indexOf(line, at); if (i < 0) return true; at = i + 1; return false; });
    check(`${f} keeps every line of the game's version`, missing === undefined, missing);
  }
  const files = fs.readdirSync(mod, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => `${f.parentPath}/${f.name}`);
  check("nothing from the original mod", !files.some((f) => /ProfileStatsCommunity|profile_stats_community|hantu|ko-fi/i.test(f + fs.readFileSync(f, "utf8"))));
}
console.log(failed ? `${failed} checks failed` : `All ${passed} checks passed`);
process.exit(failed ? 1 : 0);
