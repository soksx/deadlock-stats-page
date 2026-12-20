# Deadlock stats page

The web page behind a Deadlock mod that compares a player's stats with the community, per hero. The game cannot make web requests from scripts, so the mod opens `v3.html` (the others are for older versions) in a hidden panel and reads the result from the page title.

The page gets its data from the [Deadlock API](https://deadlock-api.com/). The account ID is passed after the `#` in the address, so it is not sent to the web host. Nothing is stored.

Not affiliated with Valve.
