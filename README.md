# Deadlock See Stats

A Deadlock mod that adds ranks to player profiles and compares a player's stats with the community, per hero. This repository holds both the mod and the [GitHub Pages](https://soksx.github.io/deadlock-stats-page/v3.html) page it loads its stats through.

![All heroes compared with the community](docs/all-heroes.png)

| One hero | What a percentile means |
|---|---|
| ![Comparison for one hero](docs/hero.png) | ![Hover text of a percentile](docs/hover.png) |

*The pictures show real stats, drawn outside the game by the emulator in `tools/`. Fonts and surroundings look different in Deadlock.*

## Features

- **Rank** next to the player's name.
- **VS COMMUNITY** on the profile page: 18 stats for the last 50 to 300 Ranked or Standard matches. Pick a hero with the buttons or in the game's own list.
- **Percentiles** with typical community values when you hover them. They rank single matches, not players: TOP 20% means the player's average beats about 80% of single matches.
- **Player Profile** in the right-click menu of a player.

## Install

1. Download `see_stats.vpk` from the [releases](https://github.com/soksx/deadlock-stats-page/releases).
2. Rename it to a free number such as `pak09_dir.vpk` and put it in `Deadlock/game/citadel/addons`.
3. If you have not used mods before, Deadlock also needs `addons` in the search paths of `gameinfo.gi`.

A Deadlock update that changes the profile page needs a new version of the mod.

## How it works

| Path | What it is |
|---|---|
| `src/layout.xml` | The panels the mod adds to the game's layouts |
| `src/see_stats.js`, `.css` | The profile page: rank, hero buttons and comparison |
| `src/see_stats_menu.js` | The right-click menu entry |
| `src/stats_page.js` | The web page: fetches the stats and calculates the comparison |
| `game/` | The game's original layouts that the mod extends |
| `site/` | Older versions of the web page, for installed mods that still use them |

Game scripts cannot make web requests, so the mod opens the web page in a hidden panel and reads the result from the page title. If the messages between them change, give the page a new file name (`v4.html`) in `build.sh`, `src/see_stats.js` and `tools/`, and keep the old one in `site/`.

## Build

`./build.sh` needs Bash (Git Bash on Windows), Python 3, Node.js 22 and the .NET 10 SDK. It creates `build/see_stats.vpk` and `build/site`, and tests both in a simulated game UI.

- **Automatic builds:** GitHub builds and tests every push. A push to `main` also publishes the website, and creates a release if the number in `VERSION` is new. Numbers such as `1.1.0-beta.1` become pre-releases.
- **After a Deadlock update:** run `./update_game.sh` on a PC with the game, raise `VERSION` and push.
- **Pictures:** `node tools/screenshot.mjs <account id> <player name>` redraws `docs/` with Chrome.

## Privacy

The mod sends the account ID of the profile you view to `api.deadlock-api.com`. GitHub Pages does not receive it, and nothing is stored.

## Credits

Stats and rank images come from the [Deadlock API](https://deadlock-api.com/). The idea comes from [See Ranks, Stats and See Account ID](https://gamebanana.com/mods/602711) by Hanturaya; this mod is written from scratch and contains none of its files. The layouts in `game/` belong to Valve. Not affiliated with Valve.
