// Right-click menu of a player: opens their profile page.
(function () {
  "use strict";
  const find = (p, id) => { const r = p && p.FindChildTraverse(id); return r && r.IsValid() ? r : null; };
  $.Schedule(0.01, () => {
    const root = $.GetContextPanel(), button = find(find(root, "SeeStatsMenuRow"), "MenuButton");
    if (!button) return;
    button.SetPanelEvent("onactivate", () => {
      const label = find(find(root, "ProfileCard"), "SeeStatsCardAccount"), id = label ? String(label.text).trim() : "";
      if (/^[1-9]\d{0,9}$/.test(id)) $.DispatchEvent("CitadelShowProfilePageForAccount", Number(id));
    });
  });
})();
