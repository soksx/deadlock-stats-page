// Pictures of the mod outside the game: runs the built mod and stats page in the fake game UI with a real player's stats and draws the panels with Chrome.
//   node tools/screenshot.mjs <account id> <player name> [output folder]        (run ./build.sh first; CHROME overrides the browser path)
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createWorld, pageScript, pageUrl, runPage } from "./fake_panorama.mjs";

const [account, name, out = "docs"] = process.argv.slice(2);
if (!/^\d+$/.test(account ?? "") || !name) { console.error("usage: node tools/screenshot.mjs <account id> <player name> [output folder]"); process.exit(1); }
const CHROME = process.env.CHROME ?? { win32: "C:/Program Files/Google/Chrome/Application/chrome.exe", darwin: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" }[process.platform] ?? "google-chrome";
const script = "build/src/panorama/scripts/see_stats.vjs", code = pageScript("build/site/v3.html");
const heroNames = Object.fromEntries((await (await fetch("https://api.deadlock-api.com/v1/assets/heroes")).json()).map((h) => [h.id, h.name]));

// ---- the mod, loaded with real stats ----
const w = createWorld(script, "build/src/panorama/layout/citadel_db_page_profile.vxml", { heroNames, onNavigate: (url, title) => { if (url.startsWith(pageUrl(script))) runPage(code, url, title); } });
w.add(w.find("SelfName"), "", name);
w.section().text = "All Heroes";
w.own("Account").text = account;
w.run(1);
const loaded = async () => {
  for (const end = Date.now() + 60000; w.status() !== "Comparison loaded.";) {
    if (Date.now() > end || w.shown(w.own("Retry"))) throw new Error(w.status());
    await new Promise((f) => setTimeout(f, 100));
  }
  w.run(1);
};

// ---- the game's styles, translated for a browser ----
const TYPES = "CitadelProfilePage|CitadelHTMLPanel|CitadelUserName|DropDown|Button|Label|Image|Panel";
const STYLES = {
  "flow-children": (v) => `flex-direction:${v.startsWith("right") ? "row" : "column"}`,
  "ignore-parent-flow": () => "position:absolute",
  "horizontal-align": (v) => ({ center: "align-self:center;margin-left:auto;margin-right:auto", right: "margin-left:auto" })[v] ?? "",
  "vertical-align": (v) => (v === "center" ? "margin-top:auto;margin-bottom:auto" : ""),
  "text-overflow": () => "overflow:hidden",
  visibility: (v) => (v === "collapse" ? "display:none" : ""),
  overflow: (v) => `overflow:${v === "noclip" ? "visible" : "hidden"}`,
};
const declaration = (key, v) => (key in STYLES ? STYLES[key](v) : /^fill-parent-flow/.test(v) ? `${key}:0;flex:1 1 0` : `${key}:${v}`);
const css = fs.readFileSync("build/src/panorama/styles/see_stats.vcss", "utf8").replace(/([^{}]+)\{([^{}]*)\}/g, (_, selector, body) => {
  const rules = body.split(";").map((d) => d.split(/:(.*)/s).map((x) => x.trim())).filter((d) => d[0]).map(([k, v]) => declaration(k, v)).join(";");
  return `${selector.trim().replace(new RegExp(`(^|[\\s,])(${TYPES})(?![\\w-])`, "g"), "$1.$2")}{${rules}}\n`;
});
const escape = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const html = (p) => {
  if (p.visible === false || p.style.visibility === "collapse") return "";
  if (p.type === "DropDown") return `<div id="${p.id}" class="DropDown">${html(p.GetSelected() ?? p.kids[0])}<div class="arrow"></div></div>`;
  return `<div id="${p.id}" class="${[p.type, ...p.classes].join(" ")}">${p.type === "Image" ? `<img src="${escape(p.image ?? "")}">` : escape(p.text) + p.kids.map(html).join("")}</div>`;
};
// The game's page around the panels is only hinted at.
const page = (tip) => `<!doctype html><meta charset="utf-8"><style>
*{box-sizing:border-box}body{margin:0;width:1240px;height:640px;overflow:hidden;background:#070c0b;font-family:"Segoe UI","Noto Sans",sans-serif;line-height:1.25}
div{display:flex;flex-direction:column;flex-shrink:0;position:relative;min-width:0}.Label{display:block}img{width:100%;height:100%;object-fit:contain}
${css}
#frame{flex-direction:row;height:560px}#HeroList{width:275px;background:#000805}#StatsBlock{flex:1}
#ProfileInfo{height:80px;padding:22px 24px}#SelfName{font-size:26px;font-weight:bold;color:#ffefd7}
#SeeStatsSize{flex-direction:row}#SeeStatsSize .Label{height:auto;flex:1}#MetricName,#SeeStatsTitle{line-height:1.5}.arrow{margin:auto 14px auto auto;border:5px solid transparent;border-top-color:#ffefd799;top:3px}
#tip{position:absolute;z-index:9;max-width:350px;padding:14px 16px;font-size:16px;color:#ffefd7;background:#16201d;border:1px solid #ffffff22;box-shadow:0 6px 30px #000c;display:block}
</style><div id="ProfileInfo" class="CitadelProfilePage">${html(w.find("SelfName"))}${html(w.own("Rank"))}</div>
<div id="frame"><div id="HeroList"></div>${html(w.own("Open"))}<div id="StatsBlock">${html(w.own("Panel"))}</div></div>
${tip ? `<div id="tip">${tip.text.split("<br>").map(escape).join("<br>")}</div><script>
const b=document.querySelector("#${tip.panel.id} #Badge").getBoundingClientRect(),t=document.getElementById("tip");
t.style.left=(b.left-t.offsetWidth-14)+"px";t.style.top=Math.max(12,Math.min(b.top+b.height/2-t.offsetHeight/2,628-t.offsetHeight))+"px"</script>` : ""}`;

const temp = fs.mkdtempSync(path.join(os.tmpdir(), "see-stats-"));
fs.mkdirSync(out, { recursive: true });
function shoot(file, hover) {
  const tip = hover && { panel: w.own(hover), text: w.tip(w.own(hover)) }, source = path.join(temp, "page.html"), target = path.resolve(out, file);
  fs.writeFileSync(source, page(tip));
  execFileSync(CHROME, ["--headless=new", `--user-data-dir=${path.join(temp, "profile")}`, "--no-first-run", "--hide-scrollbars", "--force-device-scale-factor=1.5", "--window-size=1240,640", "--virtual-time-budget=10000", `--screenshot=${target}`, "file:///" + source.replaceAll("\\", "/")], { stdio: "ignore" });
  console.log(`${path.join(out, file)}: ${w.own("Sample").text}, ${w.chips().length - 1} heroes`);
}
try {
  w.click("Open");
  const matches = {};
  for (const mode of ["Ranked", "Standard"]) { w.click(mode); await loaded().catch(() => {}); w.size(300); matches[mode] = Number(w.chips()[0]?.kids[1].text ?? 0); }
  w.click(matches.Ranked > matches.Standard ? "Ranked" : "Standard");
  await loaded();
  w.size([50, 100, 150, 300].find((n) => n >= Math.max(...Object.values(matches))) ?? 300);
  const hero = (i) => w.chips()[Math.min(i, w.chips().length - 1)].events.onactivate();
  hero(0); shoot("all-heroes.png");
  hero(2); shoot("hero.png");
  hero(1); shoot("hover.png", "MetricKills");
  if (w.log.length) throw new Error(w.log.join("\n"));
} finally { fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
