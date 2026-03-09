# Florida State Roleplay Discord Bot

## Overview
A Discord bot built with discord.js v14 for managing a Florida State Roleplay (ERLC) community server. Features moderation, ticketing, points system, auto-moderation, ERLC game integration, and starboard.

## Architecture
- **Runtime**: Node.js with ES Modules (`"type": "module"` in package.json)
- **Database**: SQLite via `sqlite3` package (`bot_database.sqlite`)
- **Bot Framework**: discord.js v14
- **Prefix**: `!`

## File Structure
```
index.js              — Entry point, command router, help command, event setup
src/
  config.js           — Constants (IDs, roles, channels, prefix)
  database.js         — SQLite setup, promisified helpers (dbRun, dbGet, dbAll)
  modlogs.js          — Mod logging system (auto-logs events + manual lookup)
  tickets.js          — Ticket system (open, claim, close)
  points.js           — PRC-style point/warning system with thresholds
  automod.js          — Editable auto-moderation (words, spam, links, caps, mentions)
  erlc.js             — ERLC server integration (commands, auto-logger, watchlist, sessions)
  starboard.js        — Starboard with configurable settings
```

## Features
1. **Ticket System** — `!ticket`, `!claim`, `!close`
2. **Point System** — `!points add/remove/check/reset/thresholds`
3. **Mod Logs** — Auto-logs bans, kicks, role changes, message edits/deletes, joins/leaves
4. **Auto-Moderation** — Configurable word filter, spam, links, caps, mention spam
5. **ERLC Integration** — Execute commands, view players/logs/bans, auto-logger, watchlist, sessions
6. **Starboard** — Configurable emoji, threshold, self-star, channel ignore

## Environment Variables
- `DISCORD_TOKEN` — Discord bot token
- `ERLC_SERVER_KEY` — ERLC Private Server API key

## Dependencies
- discord.js — Discord bot framework
- sqlite3 — Database
- luxon — Date/time handling
- dotenv — Environment variable loading
