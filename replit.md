# Florida State Roleplay Discord Bot

## Overview
A comprehensive Discord bot built with discord.js v14 for managing a Florida State Roleplay (ERLC) community server. 25+ module systems covering moderation, logging, community engagement, staff management, anti-raid, invite tracking, and game integration. Includes a Melonly-style web dashboard.

## Architecture
- **Runtime**: Node.js with ES Modules (`"type": "module"` in package.json)
- **Database**: SQLite via `sqlite3` package (`bot_database.sqlite`)
- **Bot Framework**: discord.js v14
- **Dashboard**: Express.js on port 5000 (runs alongside bot in same process)
- **Prefix**: `!`
- **Slash Commands**: 44 registered (under 100 limit)
- **Workflow**: `node index.js` with webview output on port 5000

## File Structure
```
index.js              — Entry point, command router, event handlers, slash commands
src/
  config.js           — Constants (IDs, roles, channels, prefix)
  database.js         — SQLite setup, promisified helpers (dbRun, dbGet, dbAll)
  dashboard.js        — Express web dashboard server with REST API routes
  cases.js            — Melonly-style case system (warn/kick/ban/bolo/timeout/softban/unban) with case IDs
  modlogs.js          — Mod logging system (auto-logs events + manual lookup)
  logging.js          — Configurable per-category logging (messages/members/voice/server/moderation)
  antiraid.js         — Anti-raid detection with join rate monitoring and auto-kick
  invites.js          — Invite tracking (who invited who, leaderboard)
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
  utility.js          — Utility commands (userinfo, purge, lock, snipe, role, nick, lockdown, etc.)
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
- **Sections**: Overview, Shifts, LOA, Applications, Points, Cases (with type filters + search), Mod Logs (with search), Tickets (with search), XP Leaderboard, Logging Config, Anti-Raid
- **Design**: Premium glassmorphism dark theme with gradient accents (#6366f1/#8b5cf6), animated stat counters, toast notifications, skeleton loading, staggered animations
- **API**: REST endpoints at `/api/*` — stats, shifts, loa, applications, points, cases, modlogs, tickets, levels, logging, antiraid
- **Commands**: `!dashboard` / `/dashboard` (staff only) — sends dashboard URL in embed

## Features (25+ Modules)
### Moderation & Cases (Melonly-style)
- **Case System** — warn, kick, ban, bolo, timeout, softban, unban with auto-incrementing case IDs
- **Case Management** — view, edit, delete cases; lookup by user; DM notifications to targets
- **Role Management** — give/take roles via command
- **Nickname** — force nickname or reset
- **Server Lockdown** — lock/unlock all text channels

### Logging (Melonly-style)
- **Configurable Logging** — per-category log channels (messages, members, voice, server, moderation)
- **Message Logs** — edits, deletes, bulk deletes with content
- **Member Logs** — joins, leaves, role changes, nickname changes
- **Voice Logs** — join, leave, move, mute, deafen
- **Server Logs** — channel/role/emoji create/delete/update
- **Moderation Logs** — bans, unbans, auto-logged events

### Security
- **Anti-Raid** — join rate monitoring, auto-kick, configurable thresholds, cooldown
- **Auto-Moderation** — word filter, spam detection, link filter, caps, mention spam
- **Invite Tracking** — who invited who, invite leaderboard, join tracking

### Community
- **Ticket System** — button panel, modal subject, claim/close/transcript
- **Points** — add/remove/check with auto-threshold actions
- **Leveling** — XP per message, rank cards, leaderboard, level roles
- **Giveaways** — button entry, auto-end, reroll
- **Polls** — multi-option + quick yes/no
- **Suggestions** — submit, approve/deny
- **Applications** — template creation, DM flow, review buttons
- **Starboard** — configurable emoji, threshold, ignore channels
- **Reaction Roles** — panels with button support

### Staff Management
- **Shifts** — clock in/out, weekly/monthly stats, leaderboard
- **LOA** — request, approve/deny, active tracking

### Other
- **ERLC Integration** — server commands, player list, logs, watchlist, sessions
- **Welcome/Leave** — rich embeds with autorole
- **AFK System** — auto-reply when mentioned
- **Reminders** — timed reminders
- **Announcements** — channel/DM, embed builder, rules
- **Utility** — userinfo, serverinfo, avatar, banner, purge, lock, snipe, ping, etc.
- **Fun** — 8ball, coinflip, roll, rps, rate, choose, mock, hack, wanted, ship, fact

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
