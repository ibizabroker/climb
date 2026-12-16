# Standings admin

Replays the runs on the Global Standings, lists the fake ones, and removes them after you say yes. It runs on your own machine and talks to D1 through Cloudflare's HTTP query API. Nothing runs on Cloudflare.

## Keys

Put these in `scripts/standings-admin/.env` or in `.env` at the repo root. Both are git-ignored, and a variable already in your shell wins.

```
CLOUDFLARE_ACCOUNT_ID=...
D1_DATABASE_ID=...
CLOUDFLARE_D1_TOKEN=...
```

Make the token in the Cloudflare dashboard under My Profile, API Tokens, with one permission: Account, D1, Edit. The script never prints it.

## Commands

Run each as `npm run standings-admin -- <command>`.

| Command | What it does |
| --- | --- |
| `status` | Players, runs per board as the rank index counts them, unchecked runs, recordings, and the database size against the 500 MB free limit. `status --deep` also counts each board's runs and says so when the index disagrees with them. |
| `check` | Downloads each unchecked run's recording, replays it with the game's own rules, and marks the runs that match `checked = 1`. Prints each failure with name, board, player id, claimed time and reason, and saves it to `last-check.json` here as it is found, so a stopped check keeps them. A run recorded under a rules version this checkout does not know, or claiming more than 2 hours, is reported as skipped and left unchecked: one replay of 2 hours takes about 15 seconds, and a claim that long ranks below nearly every run. |
| `remove` | Shows the failures in `last-check.json`, asks y/N, then takes each off its board. A run its player has beaten since the check is left alone and reported. |
| `ban <name>` or `ban #<id>` | Shows the player and their runs, asks y/N, then bans them, frees the name and removes their runs. No replay needed. A ban frees the name, so name a banned player by the id `check` and `ban` print. |
| `prune` | Deletes the recordings of checked runs below each board's top 1,000. |
| `rebuild` | Rebuilds both boards' rank index from the runs and checks the totals. Use it after a hand edit in the dashboard. |

Every command is safe to run twice, and a stopped `check` keeps what it already marked. Each prints the rows it read and wrote at the end, which count toward D1's daily limits. A command exits 1 when it could not finish, as when players kept submitting while it changed a board: run it again.

## How it writes

The HTTP API takes one statement at a time here, so a board's index changes copy-on-write: the new chunk rows go in under new ids, one guarded `UPDATE` swaps the index row only if nobody changed it since it was read, then the old chunks go. If a player submits in between, the command reads again. A crash in between leaves at most unused chunk rows, which `rebuild` clears.
