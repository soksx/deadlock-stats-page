// A small stand-in for the game's UI: builds the panels from a decompiled layout and runs a mod script in it.
import fs from "node:fs";
import vm from "node:vm";

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
export function parseXml(text) {
  const root = { tag: "", attrs: {}, kids: [] }, stack = [root];
  for (const [, close, tag, attrs, empty] of text.matchAll(/<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<(\/?)([\w.-]+)((?:\s+[\w:.-]+="[^"]*")*)\s*(\/?)>/g)) {
    if (!tag) continue;
    if (close) { stack.pop(); continue; }
    const node = { tag, attrs: Object.fromEntries([...attrs.matchAll(/([\w:.-]+)="([^"]*)"/g)].map((m) => [m[1], m[2].replace(/&(\w+);/g, (s, e) => ENTITIES[e] ?? s)])), kids: [] };
    stack.at(-1).kids.push(node);
    if (!empty) stack.push(node);
  }
  return root.kids[0];
}

export function createWorld(script, layout, { onNavigate = () => {}, heroNames = {} } = {}) {
  const xml = parseXml(fs.readFileSync(layout, "utf8"));
  const snippets = new Map((xml.kids.find((k) => k.tag === "snippets")?.kids ?? []).map((s) => [s.attrs.name, s.kids[0]]));
  let now = 0, queue = [], n = 0;
  const images = [], urls = [], log = [], opened = [];

  class Panel {
    constructor(type, id, parent) { Object.assign(this, { type, id, parent, text: "", visible: true, hittest: true, style: {}, events: {}, handlers: {}, kids: [], classes: new Set() }); }
    fill({ attrs, kids }) { // apply a layout node
      for (const c of (attrs.class ?? "").split(/\s+/).filter(Boolean)) this.classes.add(c);
      if (attrs.text !== undefined) { this.text = /\{\w:/.test(attrs.text) ? "" : attrs.text; this.template = attrs.text; }
      if (attrs.visible === "false") this.visible = false;
      if (attrs.visibility) this.style.visibility = attrs.visibility;
      for (const k of kids) { const p = new Panel(k.tag, k.attrs.id ?? "", this); this.kids.push(p); p.fill(k); }
      return this;
    }
    IsValid() { return true; }
    GetParent() { return this.parent ?? null; }
    GetChildCount() { return this.kids.length; }
    GetChild(i) { return this.kids[i] ?? null; }
    FindChildTraverse(id) { for (const k of this.kids) { const r = k.id === id ? k : k.FindChildTraverse(id); if (r) return r; } return null; }
    BHasClass(c) { return this.classes.has(c); }
    AddClass(c) { this.classes.add(c); }
    RemoveClass(c) { this.classes.delete(c); }
    SetPanelEvent(e, f) { this.events[e] = f; }
    SetImage(u) { if (u) images.push(u); this.image = u; }
    SetIgnoreCursor() {}
    SetURL(u) { urls.push(u); this.url = u; onNavigate(u, (title) => this.handlers.HTMLTitle?.(title)); }
    RemoveAndDeleteChildren() { this.kids = []; }
    GetSelected() { return this.selected ?? null; }
    BLoadLayoutSnippet(name) { if (!snippets.has(name)) throw new Error(`no snippet ${name}`); this.fill(snippets.get(name)); return true; }
    SetDialogVariableInt(name, v) {
      if (this.template?.includes(`:${name}}`)) this.text = heroNames[v] ?? (v ? `Hero ${v}` : "");
      for (const k of this.kids) k.SetDialogVariableInt(name, v);
    }
  }

  const top = xml.kids.at(-1), root = new Panel(top.tag, top.attrs.id ?? "", null).fill(top);
  const $ = {
    GetContextPanel: () => root, Localize: (t) => (t === "#Citadel_Profile_Stats_All" ? "All Heroes" : t), Msg: (m) => log.push(String(m)),
    Schedule(d, f) { queue.push({ t: now + d, f, i: ++n }); return n; }, RegisterEventHandler(e, p, f) { p.handlers[e] = f; },
    DispatchEvent(...a) { opened.push(a); }, CreatePanel(type, parent, id) { const p = new Panel(type, id, parent); parent.kids.push(p); return p; },
  };
  const start = Date.now();
  vm.runInNewContext(fs.readFileSync(script, "utf8"), { $, Date: { now: () => start + now * 1000 } });
  const find = (id) => { const p = root.FindChildTraverse(id); if (!p) throw new Error("missing panel " + id); return p; };
  const own = (id) => find("SeeStats" + id);
  return {
    root, find, own, images, urls, log, opened, add: (parent, id, text) => { const p = new Panel("Label", id, parent); p.text = text; parent.kids.push(p); return p; },
    run(seconds) { const to = now + seconds; for (;;) { queue.sort((a, b) => a.t - b.t || a.i - b.i); if (!queue[0] || queue[0].t > to) break; const x = queue.shift(); now = x.t; x.f(); } now = to; },
    click(id) { own(id).events.onactivate(); },
    size(count) { own("Size").selected = own("Size" + count); own("Size").events.oninputsubmit(); },
    section: () => find("StatsTitle").kids.find((k) => k.BHasClass("statSectionName")),
    chips: () => own("Heroes").kids,
    chip(name) { return own("Heroes").kids.find((c) => c.kids[0].text === name); },
    shown: (p) => p.style.visibility !== "collapse",
    status: () => own("Status").text,
    metric: (name, column = "Player") => own("Metric" + name).FindChildTraverse(column).text,
    tip(panel) { const b = panel.FindChildTraverse("Badge"); b.events.onmouseover(); const [event, p, text] = opened.at(-1); return event === "UIShowTextTooltip" && p === b ? text : ""; },
  };
}

export const pageUrl = (script) => /const PAGE = "(https:[^"]+)"/.exec(fs.readFileSync(script, "utf8"))[1];
export const pageScript = (html) => /<script>([\s\S]*)<\/script>/.exec(fs.readFileSync(html, "utf8"))[1];
// Runs the stats page for an address the mod opened.
export const runPage = (code, url, onTitle, env = {}) => vm.runInNewContext(code, {
  document: { set title(t) { onTitle(t); } }, location: { hash: new URL(url).hash }, addEventListener() {}, fetch, URLSearchParams, AbortSignal, setTimeout, clearTimeout, ...env,
});
