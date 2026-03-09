# Florida State Roleplay Discord Bot

## Overview
A full-featured Discord bot built with discord.js v14 for managing a Florida State Roleplay (ERLC) community server. 20+ module systems covering moderation, community engagement, staff management, and game integration. Includes a web dashboard for managing shifts, LOA, applications, and more.

## Architecture
- **Runtime**: Node.js with ES Modules (`"type": "module"` in package.json)
- **Database**: SQLite via `sqlite3` package (`bot_database.sqlite`)
- **Bot Framework**: discord.js v14
- **Dashboard**: Express.js on port 5000 (runs alongside bot in same process)
- **Prefix**: `!`
- **Workflow**: `node index.js` with webview output on port 5000

## File Structure
```
index.js              — Entry point, command router, event handlers, help system, dashboard startup
src/
  config.js           — Constants (IDs, roles, channels, prefix)
  database.js         — SQLite setup, promisified helpers (dbRun, dbGet, dbAll), all table definitions
  dashboard.js        — Express web dashboard server with REST API routes
  modlogs.js          — Mod logging system (auto-logs events + manual lookup)
  tickets.js          — Ticket Tool-style system (button panel, modals, claim/close/transcript)
  points.js           — PRC-style point/warning system with thresholds
  automod.js          — Editable auto-moderation (words, spam, links, caps, mentions)
  erlc.js             — ERLC server integration (commands, auto-logger, watchlist, sessions)
  starboard.js        — Starboard with configurable settings
  afk.js              — AFK system + timed reminders
  welcome.js          — Welcome/leave messages with autorole
  levels.js           — XP/leveling system with rank cards, leaderboard, level roles
  giveaways.js        — Button-based giveaway system with auto-end
  polls.js            — Reaction polls and quick polls with results
  suggestions.js      — Suggestion system with approve/deny workflow
  applications.js     — DM-based application system with templates and review buttons
  shifts.js           — Shift/duty clock-in system + LOA requests
  utility.js          — Utility commands (userinfo, purge, lock, snipe, etc.)
  fun.js              — Fun commands (8ball, coinflip, rps, hack, etc.)
  reactionroles.js    — Reaction role panels with button support
  announce.js         — Announcements, embed builder, rules posting
dashboard/
  public/
    index.html        — Dashboard SPA (login, sidebar nav, all management sections)
```

## Web Dashboard
- **URL**: Port 5000 (visible in Replit webview)
- **Auth**: Password-based login using `DASHBOARD_KEY` environment variable
- **Sections**: Overview stats, Shifts (active/history/leaderboard), LOA (approve/deny), Applications (approve/deny), Points, Mod Logs, Tickets, XP Leaderboard
- **API**: REST endpoints at `/api/*` — stats, shifts, loa, applications, points, modlogs, tickets, levels

## Features (20 Bot Modules + Dashboard)
1. **Ticket System** — Button panel, modal subject, claim/close/transcript/delete
2. **Point System** — Add/remove/check/reset points with auto-threshold actions
3. **Mod Logs** — Auto-logs bans, kicks, role changes, message edits/deletes
4. **Auto-Moderation** — Word filter, spam detection, link filter, caps, mention spam
5. **ERLC Integration** — Server commands, player list, kill/command/modcall logs, watchlist, sessions
6. **Starboard** — Configurable emoji, threshold, self-star, channel ignore
7. **AFK System** — Auto-reply when mentioned, auto-remove on message
8. **Reminders** — Timed reminders (30s check interval)
9. **Welcome/Leave** — Rich embed cards, autorole, custom messages with placeholders
10. **Leveling** — XP gain per message, rank cards, leaderboard, level role rewards
11. **Giveaways** — Button entry, auto-end, reroll, countdown embeds
12. **Polls** — Multi-option reaction polls, quick yes/no polls, results with bar charts
13. **Suggestions** — Submit, approve/deny with embed updates
14. **Applications** — Template creation, DM question flow, review with buttons
15. **Shifts/Duty** — Clock in/out, weekly/monthly stats, leaderboard
16. **LOA** — Request, approve/deny, active LOA tracking
17. **Reaction Roles** — Panel creation, emoji-role mapping, button support
18. **Announcements** — Channel/DM announcements, interactive embed builder
19. **Utility** — userinfo, serverinfo, avatar, banner, purge, lock, snipe, ping, etc.
20. **Fun** — 8ball, coinflip, roll, rps, rate, choose, mock, hack, wanted, ship, fact
21. **Web Dashboard** — Full management panel for shifts, LOA, applications, points, logs

## Environment Variables
- `DISCORD_TOKEN` — Discord bot token
- `ERLC_SERVER_KEY` — ERLC Private Server API key
- `DASHBOARD_KEY` — Dashboard login password

## Key IDs
- Guild: `1468369989961646296`
- Staff Role: `1477506853746507919`
- Bot Owner: `1372332178905763840`

## Dependencies
- discord.js — Discord bot framework
- sqlite3 — Database
- luxon — Date/time handling
- dotenv — Environment variable loading
- express — Web dashboard server
- express-session — Dashboard session management
- cookie-parser — Cookie handling
