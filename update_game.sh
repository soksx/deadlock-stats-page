#!/usr/bin/env bash
# Run after a Deadlock update: copies the game's current layouts into game/.
set -euo pipefail
GAME="${1:-C:/Program Files (x86)/Steam/steamapps/common/Deadlock/game/citadel}"
cd "$(dirname "$0")"
for PY in python3 python; do "$PY" -c "" 2>/dev/null && break; done
"$PY" -I tools/extract.py x "$GAME/pak01_dir.vpk" game citadel_db_page_profile.vxml_c citadel_ui_context_menu_player.vxml_c layout/profile_card.vxml_c
grep -E "ClientVersion" "$GAME/steam.inf" | tr -d '\r' | cut -d= -f2 > game/VERSION
echo "Game build $(cat game/VERSION)"
git status --short game
