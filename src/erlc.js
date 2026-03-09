import { dbRun, dbGet, dbAll } from './database.js';
import { DateTime } from 'luxon';
import { ROLES, CHANNELS } from './config.js';
import { logAction } from './modlogs.js';

const API_BASE = 'https://api.policeroleplay.community/v1';
let serverKey = process.env.ERLC_SERVER_KEY || '';

const lastSeenLogs = {
    kills: [],
    commands: [],
    modcalls: []
};

const watchlistAlerted = new Set();

let autoLogInterval = null;
let autoLogChannels = {
    kills: null,
    commands: null,
    modcalls: null
};
let autoLogIntervalMs = 30000;

async function erlcFetch(endpoint) {
    if (!serverKey) throw new Error('ERLC server key not configured. Set ERLC_SERVER_KEY in environment.');
    const res = await fetch(`${API_BASE}${endpoint}`, {
        headers: { 'server-key': serverKey }
    });
    if (!res.ok) {
        const text = await res.text();
        throw new Error(`ERLC API error (${res.status}): ${text}`);
    }
    return res.json();
}

async function erlcPost(command) {
    if (!serverKey) throw new Error('ERLC server key not configured. Set ERLC_SERVER_KEY in environment.');
    const res = await fetch(`${API_BASE}/server/command`, {
        method: 'POST',
        headers: {
            'server-key': serverKey,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({ command })
    });
    if (!res.ok) {
        const text = await res.text();
        throw new Error(`ERLC API error (${res.status}): ${text}`);
    }
    return true;
}

export async function handleErlcCommand(message, args, bot) {
    if (!message.member.roles.cache.has(ROLES.STAFF)) {
        return message.reply('Only staff can use ERLC commands.');
    }

    const sub = args[0]?.toLowerCase();
    if (!sub) {
        return message.reply('Usage: `!erlc <command|players|killlogs|commandlogs|modcalls|bans|server|kick|ban|message|pm|watch|unwatch|watchlist|autolog|session>`');
    }

    try {
        if (sub === 'server') {
            const data = await erlcFetch('/server');
            return message.reply({
                embeds: [{
                    color: 0x00DDFF,
                    title: '🎮 ERLC Server Info',
                    fields: [
                        { name: 'Name', value: data.Name || 'N/A', inline: true },
                        { name: 'Players', value: `${data.CurrentPlayers || 0}/${data.MaxPlayers || 0}`, inline: true },
                        { name: 'Join Key', value: data.JoinKey || 'N/A', inline: true },
                        { name: 'Owner', value: data.OwnerId ? `${data.OwnerId}` : 'N/A', inline: true },
                        { name: 'Team Balance', value: data.TeamBalance ? 'Enabled' : 'Disabled', inline: true }
                    ],
                    timestamp: new Date().toISOString()
                }]
            });
        }

        if (sub === 'players') {
            const data = await erlcFetch('/server/players');
            if (!data || data.length === 0) return message.reply('No players currently online.');

            const playerList = data.map(p =>
                `**${p.Player?.split(':')[0] || 'Unknown'}** — ${p.Team || 'No Team'} ${p.Callsign ? `(${p.Callsign})` : ''}`
            ).join('\n');

            return message.reply({
                embeds: [{
                    color: 0x00DDFF,
                    title: `👥 Online Players (${data.length})`,
                    description: playerList.substring(0, 4000),
                    timestamp: new Date().toISOString()
                }]
            });
        }

        if (sub === 'killlogs') {
            const data = await erlcFetch('/server/killlogs');
            if (!data || data.length === 0) return message.reply('No recent kill logs.');
            const logs = data.slice(0, 15).map(k =>
                `**${k.Killer?.split(':')[0] || '?'}** killed **${k.Killed?.split(':')[0] || '?'}**`
            ).join('\n');
            return message.reply({
                embeds: [{
                    color: 0xFF4444,
                    title: '💀 Recent Kill Logs',
                    description: logs.substring(0, 4000),
                    timestamp: new Date().toISOString()
                }]
            });
        }

        if (sub === 'commandlogs') {
            const data = await erlcFetch('/server/commandlogs');
            if (!data || data.length === 0) return message.reply('No recent command logs.');
            const logs = data.slice(0, 15).map(c =>
                `**${c.Player?.split(':')[0] || '?'}**: \`${c.Command || '?'}\``
            ).join('\n');
            return message.reply({
                embeds: [{
                    color: 0xFFAA00,
                    title: '📜 Recent Command Logs',
                    description: logs.substring(0, 4000),
                    timestamp: new Date().toISOString()
                }]
            });
        }

        if (sub === 'modcalls') {
            const data = await erlcFetch('/server/modcalls');
            if (!data || data.length === 0) return message.reply('No active mod calls.');
            const calls = data.slice(0, 15).map(m =>
                `**${m.Caller?.split(':')[0] || '?'}** — ${m.Moderator ? `Responded by ${m.Moderator.split(':')[0]}` : '⏳ Waiting'}`
            ).join('\n');
            return message.reply({
                embeds: [{
                    color: 0xFF6600,
                    title: '📞 Mod Calls',
                    description: calls.substring(0, 4000),
                    timestamp: new Date().toISOString()
                }]
            });
        }

        if (sub === 'bans') {
            const data = await erlcFetch('/server/bans');
            if (!data || Object.keys(data).length === 0) return message.reply('No banned players.');
            const bans = Object.entries(data).slice(0, 20).map(([id, name]) =>
                `**${name}** (${id})`
            ).join('\n');
            return message.reply({
                embeds: [{
                    color: 0xFF0000,
                    title: '🔨 Banned Players',
                    description: bans.substring(0, 4000),
                    timestamp: new Date().toISOString()
                }]
            });
        }

        if (sub === 'command') {
            const cmd = args.slice(1).join(' ');
            if (!cmd) return message.reply('Usage: `!erlc command <:command>`');
            await erlcPost(cmd);
            await message.reply(`✅ Command executed: \`${cmd}\``);
            await logAction(bot, 'ERLC_COMMAND', 'SYSTEM', message.author.id, `ERLC command executed`, cmd);
            return;
        }

        if (sub === 'kick') {
            const username = args[1];
            const reason = args.slice(2).join(' ') || 'No reason';
            if (!username) return message.reply('Usage: `!erlc kick <username> <reason>`');
            await erlcPost(`:kick ${username} ${reason}`);
            await message.reply(`✅ Kicked **${username}** — ${reason}`);
            await logAction(bot, 'ERLC_COMMAND', 'SYSTEM', message.author.id, `ERLC kick: ${username}`, reason);
            return;
        }

        if (sub === 'ban') {
            const username = args[1];
            const reason = args.slice(2).join(' ') || 'No reason';
            if (!username) return message.reply('Usage: `!erlc ban <username> <reason>`');
            await erlcPost(`:ban ${username} ${reason}`);
            await message.reply(`✅ Banned **${username}** — ${reason}`);
            await logAction(bot, 'ERLC_COMMAND', 'SYSTEM', message.author.id, `ERLC ban: ${username}`, reason);
            return;
        }

        if (sub === 'message' || sub === 'msg') {
            const text = args.slice(1).join(' ');
            if (!text) return message.reply('Usage: `!erlc message <text>`');
            await erlcPost(`:m ${text}`);
            await message.reply(`✅ Server message sent.`);
            await logAction(bot, 'ERLC_COMMAND', 'SYSTEM', message.author.id, 'ERLC server message', text);
            return;
        }

        if (sub === 'pm') {
            const username = args[1];
            const text = args.slice(2).join(' ');
            if (!username || !text) return message.reply('Usage: `!erlc pm <username> <message>`');
            await erlcPost(`:pm ${username} ${text}`);
            await message.reply(`✅ PM sent to **${username}**.`);
            await logAction(bot, 'ERLC_COMMAND', 'SYSTEM', message.author.id, `ERLC PM to ${username}`, text);
            return;
        }

        if (sub === 'watch') {
            const username = args[1];
            const reason = args.slice(2).join(' ') || 'No reason';
            if (!username) return message.reply('Usage: `!erlc watch <username> <reason>`');
            const existing = await dbGet("SELECT * FROM erlc_watchlist WHERE roblox_username = ?", [username.toLowerCase()]);
            if (existing) return message.reply(`**${username}** is already on the watchlist.`);
            await dbRun(
                "INSERT INTO erlc_watchlist (roblox_username, reason, added_by, timestamp) VALUES (?, ?, ?, ?)",
                [username.toLowerCase(), reason, message.author.id, DateTime.utc().toISO()]
            );
            return message.reply(`✅ Added **${username}** to the watchlist. Reason: ${reason}`);
        }

        if (sub === 'unwatch') {
            const username = args[1];
            if (!username) return message.reply('Usage: `!erlc unwatch <username>`');
            await dbRun("DELETE FROM erlc_watchlist WHERE roblox_username = ?", [username.toLowerCase()]);
            return message.reply(`✅ Removed **${username}** from the watchlist.`);
        }

        if (sub === 'watchlist') {
            const list = await dbAll("SELECT * FROM erlc_watchlist ORDER BY timestamp DESC");
            if (list.length === 0) return message.reply('Watchlist is empty.');
            const entries = list.map(w =>
                `**${w.roblox_username}** — ${w.reason} (added by <@${w.added_by}>)`
            ).join('\n');
            return message.reply({
                embeds: [{
                    color: 0xFFAA00,
                    title: '👁️ ERLC Player Watchlist',
                    description: entries.substring(0, 4000),
                    timestamp: new Date().toISOString()
                }]
            });
        }

        if (sub === 'autolog') {
            return handleAutoLog(message, args.slice(1), bot);
        }

        if (sub === 'session') {
            return handleSession(message, args.slice(1), bot);
        }

        return message.reply('Unknown ERLC subcommand. Use `!help` to see all commands.');
    } catch (e) {
        return message.reply(`❌ ERLC Error: ${e.message}`);
    }
}

async function handleAutoLog(message, args, bot) {
    const action = args[0]?.toLowerCase();

    if (action === 'start') {
        if (autoLogInterval) return message.reply('Auto-logging is already running.');
        autoLogInterval = setInterval(() => pollLogs(bot), autoLogIntervalMs);
        return message.reply(`✅ Auto-logging started (interval: ${autoLogIntervalMs / 1000}s).`);
    }

    if (action === 'stop') {
        if (!autoLogInterval) return message.reply('Auto-logging is not running.');
        clearInterval(autoLogInterval);
        autoLogInterval = null;
        return message.reply('✅ Auto-logging stopped.');
    }

    if (action === 'channel') {
        const type = args[1]?.toLowerCase();
        const channel = message.mentions.channels.first();
        if (!type || !channel || !['kills', 'commands', 'modcalls'].includes(type)) {
            return message.reply('Usage: `!erlc autolog channel <kills|commands|modcalls> <#channel>`');
        }
        autoLogChannels[type] = channel.id;
        return message.reply(`✅ ${type} logs will be sent to ${channel}.`);
    }

    if (action === 'interval') {
        const seconds = parseInt(args[1]);
        if (isNaN(seconds) || seconds < 15) return message.reply('Usage: `!erlc autolog interval <seconds>` (min: 15)');
        autoLogIntervalMs = seconds * 1000;
        if (autoLogInterval) {
            clearInterval(autoLogInterval);
            autoLogInterval = setInterval(() => pollLogs(bot), autoLogIntervalMs);
        }
        return message.reply(`✅ Auto-log interval set to ${seconds} seconds.`);
    }

    return message.reply({
        embeds: [{
            color: 0x00DDFF,
            title: '📡 Auto-Log Status',
            fields: [
                { name: 'Status', value: autoLogInterval ? '✅ Running' : '❌ Stopped', inline: true },
                { name: 'Interval', value: `${autoLogIntervalMs / 1000}s`, inline: true },
                { name: 'Kill Logs', value: autoLogChannels.kills ? `<#${autoLogChannels.kills}>` : 'Not set', inline: true },
                { name: 'Command Logs', value: autoLogChannels.commands ? `<#${autoLogChannels.commands}>` : 'Not set', inline: true },
                { name: 'Mod Calls', value: autoLogChannels.modcalls ? `<#${autoLogChannels.modcalls}>` : 'Not set', inline: true }
            ]
        }]
    });
}

async function pollLogs(bot) {
    try {
        if (autoLogChannels.kills) {
            const kills = await erlcFetch('/server/killlogs');
            if (kills && kills.length > 0) {
                const newKills = kills.filter(k => {
                    const key = `${k.Killer}-${k.Killed}-${k.Timestamp || ''}`;
                    return !lastSeenLogs.kills.includes(key);
                });
                if (newKills.length > 0) {
                    lastSeenLogs.kills = kills.map(k => `${k.Killer}-${k.Killed}-${k.Timestamp || ''}`);
                    const channel = bot.channels.cache.get(autoLogChannels.kills);
                    if (channel) {
                        const desc = newKills.slice(0, 10).map(k =>
                            `💀 **${k.Killer?.split(':')[0] || '?'}** killed **${k.Killed?.split(':')[0] || '?'}**`
                        ).join('\n');
                        await channel.send({ embeds: [{ color: 0xFF4444, title: 'Kill Log Update', description: desc, timestamp: new Date().toISOString() }] });
                    }
                }
            }
        }

        if (autoLogChannels.commands) {
            const cmds = await erlcFetch('/server/commandlogs');
            if (cmds && cmds.length > 0) {
                const newCmds = cmds.filter(c => {
                    const key = `${c.Player}-${c.Command}-${c.Timestamp || ''}`;
                    return !lastSeenLogs.commands.includes(key);
                });
                if (newCmds.length > 0) {
                    lastSeenLogs.commands = cmds.map(c => `${c.Player}-${c.Command}-${c.Timestamp || ''}`);
                    const channel = bot.channels.cache.get(autoLogChannels.commands);
                    if (channel) {
                        const desc = newCmds.slice(0, 10).map(c =>
                            `📜 **${c.Player?.split(':')[0] || '?'}**: \`${c.Command || '?'}\``
                        ).join('\n');
                        await channel.send({ embeds: [{ color: 0xFFAA00, title: 'Command Log Update', description: desc, timestamp: new Date().toISOString() }] });
                    }
                }
            }
        }

        if (autoLogChannels.modcalls) {
            const calls = await erlcFetch('/server/modcalls');
            if (calls && calls.length > 0) {
                const newCalls = calls.filter(m => {
                    const key = `${m.Caller}-${m.Timestamp || ''}`;
                    return !lastSeenLogs.modcalls.includes(key);
                });
                if (newCalls.length > 0) {
                    lastSeenLogs.modcalls = calls.map(m => `${m.Caller}-${m.Timestamp || ''}`);
                    const channel = bot.channels.cache.get(autoLogChannels.modcalls);
                    if (channel) {
                        const desc = newCalls.slice(0, 10).map(m =>
                            `📞 **${m.Caller?.split(':')[0] || '?'}** — ${m.Moderator ? `Responded by ${m.Moderator.split(':')[0]}` : '⏳ Waiting'}`
                        ).join('\n');
                        await channel.send({ embeds: [{ color: 0xFF6600, title: 'Mod Call Update', description: desc, timestamp: new Date().toISOString() }] });
                    }
                }
            }
        }

        const watchlist = await dbAll("SELECT * FROM erlc_watchlist");
        if (watchlist.length > 0) {
            try {
                const players = await erlcFetch('/server/players');
                if (players) {
                    const onlineNames = new Set(players.map(p => p.Player?.split(':')[0]?.toLowerCase()).filter(Boolean));
                    for (const watched of watchlist) {
                        const isOnline = onlineNames.has(watched.roblox_username.toLowerCase());
                        const alreadyAlerted = watchlistAlerted.has(watched.roblox_username.toLowerCase());
                        if (isOnline && !alreadyAlerted) {
                            watchlistAlerted.add(watched.roblox_username.toLowerCase());
                            const found = players.find(p =>
                                p.Player?.split(':')[0]?.toLowerCase() === watched.roblox_username.toLowerCase()
                            );
                            const alertChannel = bot.channels.cache.get(autoLogChannels.modcalls || autoLogChannels.commands || autoLogChannels.kills);
                            if (alertChannel) {
                                await alertChannel.send({
                                    embeds: [{
                                        color: 0xFF0000,
                                        title: '🚨 Watchlist Alert',
                                        description: `**${watched.roblox_username}** has joined the server!`,
                                        fields: [
                                            { name: 'Reason', value: watched.reason, inline: true },
                                            { name: 'Added By', value: `<@${watched.added_by}>`, inline: true },
                                            { name: 'Team', value: found?.Team || 'N/A', inline: true }
                                        ],
                                        timestamp: new Date().toISOString()
                                    }]
                                });
                            }
                        } else if (!isOnline && alreadyAlerted) {
                            watchlistAlerted.delete(watched.roblox_username.toLowerCase());
                        }
                    }
                }
            } catch (e) {}
        }
    } catch (e) {
        console.error('Auto-log poll error:', e.message);
    }
}

async function handleSession(message, args, bot) {
    const action = args[0]?.toLowerCase();

    if (action === 'start') {
        const type = args.slice(1).join(' ') || 'General';
        const existing = await dbGet("SELECT * FROM erlc_sessions WHERE end_time IS NULL");
        if (existing) return message.reply(`There's already an active session (${existing.type}) started by <@${existing.host_id}>.`);

        let participants = '[]';
        try {
            const players = await erlcFetch('/server/players');
            participants = JSON.stringify(players?.map(p => p.Player?.split(':')[0]) || []);
        } catch (e) {}

        const timestamp = DateTime.utc().toISO();
        await dbRun(
            "INSERT INTO erlc_sessions (host_id, start_time, type, participants) VALUES (?, ?, ?, ?)",
            [message.author.id, timestamp, type, participants]
        );

        const sessionChannel = bot.channels.cache.get(CHANNELS.SESSIONS);
        if (sessionChannel) {
            await sessionChannel.send({
                embeds: [{
                    color: 0x00FF88,
                    title: '🟢 Session Started',
                    fields: [
                        { name: 'Type', value: type, inline: true },
                        { name: 'Host', value: `<@${message.author.id}>`, inline: true },
                        { name: 'Started At', value: timestamp, inline: true }
                    ],
                    timestamp: new Date().toISOString()
                }]
            });
        }

        return message.reply(`✅ **${type}** session started!`);
    }

    if (action === 'end') {
        const session = await dbGet("SELECT * FROM erlc_sessions WHERE end_time IS NULL");
        if (!session) return message.reply('No active session to end.');

        const endTime = DateTime.utc().toISO();
        let endParticipants = '[]';
        try {
            const players = await erlcFetch('/server/players');
            endParticipants = JSON.stringify(players?.map(p => p.Player?.split(':')[0]) || []);
        } catch (e) {}

        const startTime = DateTime.fromISO(session.start_time);
        const duration = DateTime.fromISO(endTime).diff(startTime, ['hours', 'minutes']);

        await dbRun("UPDATE erlc_sessions SET end_time = ?, participants = ? WHERE id = ?", [endTime, endParticipants, session.id]);

        const sessionChannel = bot.channels.cache.get(CHANNELS.SESSIONS);
        if (sessionChannel) {
            await sessionChannel.send({
                embeds: [{
                    color: 0xFF4444,
                    title: '🔴 Session Ended',
                    fields: [
                        { name: 'Type', value: session.type, inline: true },
                        { name: 'Host', value: `<@${session.host_id}>`, inline: true },
                        { name: 'Duration', value: `${Math.floor(duration.hours)}h ${Math.floor(duration.minutes)}m`, inline: true },
                        { name: 'Ended By', value: `<@${message.author.id}>`, inline: true }
                    ],
                    timestamp: new Date().toISOString()
                }]
            });
        }

        return message.reply(`✅ Session ended. Duration: ${Math.floor(duration.hours)}h ${Math.floor(duration.minutes)}m`);
    }

    if (action === 'active') {
        const session = await dbGet("SELECT * FROM erlc_sessions WHERE end_time IS NULL");
        if (!session) return message.reply('No active session.');
        const startTime = DateTime.fromISO(session.start_time);
        const duration = DateTime.utc().diff(startTime, ['hours', 'minutes']);
        return message.reply({
            embeds: [{
                color: 0x00FF88,
                title: '🟢 Active Session',
                fields: [
                    { name: 'Type', value: session.type, inline: true },
                    { name: 'Host', value: `<@${session.host_id}>`, inline: true },
                    { name: 'Running For', value: `${Math.floor(duration.hours)}h ${Math.floor(duration.minutes)}m`, inline: true }
                ],
                timestamp: new Date().toISOString()
            }]
        });
    }

    if (action === 'history') {
        const sessions = await dbAll("SELECT * FROM erlc_sessions ORDER BY start_time DESC LIMIT 10");
        if (sessions.length === 0) return message.reply('No session history.');
        const fields = sessions.map(s => {
            const dur = s.end_time
                ? DateTime.fromISO(s.end_time).diff(DateTime.fromISO(s.start_time), ['hours', 'minutes'])
                : null;
            return {
                name: `${s.type} — ${s.start_time}`,
                value: `Host: <@${s.host_id}> | Duration: ${dur ? `${Math.floor(dur.hours)}h ${Math.floor(dur.minutes)}m` : '⏳ Active'}`,
                inline: false
            };
        });
        return message.reply({
            embeds: [{
                color: 0x00DDFF,
                title: '📋 Session History',
                fields,
                footer: { text: 'Showing last 10 sessions' }
            }]
        });
    }

    return message.reply('Usage: `!erlc session <start|end|active|history> [type]`');
}
