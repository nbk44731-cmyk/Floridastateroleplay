import { dbRun, dbGet, dbAll } from './database.js';
import { DateTime } from 'luxon';
import { ROLES } from './config.js';

function formatDuration(totalSeconds) {
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    const parts = [];
    if (hours > 0) parts.push(`${hours}h`);
    if (minutes > 0) parts.push(`${minutes}m`);
    if (seconds > 0 || parts.length === 0) parts.push(`${seconds}s`);
    return parts.join(' ');
}

export async function handleShiftCommand(message, command, args, bot) {
    if (command === 'duty' || command === 'clockin') {
        return handleClockIn(message);
    } else if (command === 'offduty' || command === 'clockout') {
        return handleClockOut(message);
    } else if (command === 'shifttime') {
        return handleShiftTime(message, args);
    } else if (command === 'shifttop') {
        return handleShiftTop(message);
    } else if (command === 'loa') {
        return handleLoaCommand(message, args);
    }
}

async function handleClockIn(message) {
    const existing = await dbGet(
        "SELECT * FROM shifts WHERE user_id = ? AND guild_id = ? AND end_time IS NULL",
        [message.author.id, message.guild.id]
    );

    if (existing) {
        return message.reply('⚠️ You are already on duty! Use `!offduty` to clock out first.');
    }

    const now = DateTime.utc().toISO();
    await dbRun(
        "INSERT INTO shifts (user_id, guild_id, start_time, type) VALUES (?, ?, ?, ?)",
        [message.author.id, message.guild.id, now, 'general']
    );

    await message.reply({
        embeds: [{
            color: 0x00FF00,
            title: '🟢 On Duty',
            description: `${message.author} has clocked in!`,
            fields: [
                { name: 'Started At', value: `<t:${Math.floor(Date.now() / 1000)}:F>`, inline: true }
            ],
            timestamp: new Date().toISOString()
        }]
    });
}

async function handleClockOut(message) {
    const existing = await dbGet(
        "SELECT * FROM shifts WHERE user_id = ? AND guild_id = ? AND end_time IS NULL",
        [message.author.id, message.guild.id]
    );

    if (!existing) {
        return message.reply('⚠️ You are not currently on duty! Use `!duty` to clock in first.');
    }

    const now = DateTime.utc();
    const start = DateTime.fromISO(existing.start_time);
    const totalSeconds = Math.floor(now.diff(start, 'seconds').seconds);

    await dbRun(
        "UPDATE shifts SET end_time = ?, total_seconds = ? WHERE id = ?",
        [now.toISO(), totalSeconds, existing.id]
    );

    await message.reply({
        embeds: [{
            color: 0xFF0000,
            title: '🔴 Off Duty',
            description: `${message.author} has clocked out!`,
            fields: [
                { name: 'Shift Duration', value: formatDuration(totalSeconds), inline: true },
                { name: 'Started', value: `<t:${Math.floor(start.toSeconds())}:F>`, inline: true },
                { name: 'Ended', value: `<t:${Math.floor(now.toSeconds())}:F>`, inline: true }
            ],
            timestamp: new Date().toISOString()
        }]
    });
}

async function handleShiftTime(message, args) {
    const target = message.mentions.users.first() || message.author;

    const now = DateTime.utc();
    const weekStart = now.startOf('week').toISO();
    const monthStart = now.startOf('month').toISO();

    const weeklyShifts = await dbAll(
        "SELECT total_seconds FROM shifts WHERE user_id = ? AND guild_id = ? AND end_time IS NOT NULL AND start_time >= ?",
        [target.id, message.guild.id, weekStart]
    );

    const monthlyShifts = await dbAll(
        "SELECT total_seconds FROM shifts WHERE user_id = ? AND guild_id = ? AND end_time IS NOT NULL AND start_time >= ?",
        [target.id, message.guild.id, monthStart]
    );

    const allTimeShifts = await dbAll(
        "SELECT total_seconds FROM shifts WHERE user_id = ? AND guild_id = ? AND end_time IS NOT NULL",
        [target.id, message.guild.id]
    );

    const weeklyTotal = weeklyShifts.reduce((sum, s) => sum + (s.total_seconds || 0), 0);
    const monthlyTotal = monthlyShifts.reduce((sum, s) => sum + (s.total_seconds || 0), 0);
    const allTimeTotal = allTimeShifts.reduce((sum, s) => sum + (s.total_seconds || 0), 0);

    const activeShift = await dbGet(
        "SELECT * FROM shifts WHERE user_id = ? AND guild_id = ? AND end_time IS NULL",
        [target.id, message.guild.id]
    );

    const fields = [
        { name: '📅 This Week', value: formatDuration(weeklyTotal), inline: true },
        { name: '📆 This Month', value: formatDuration(monthlyTotal), inline: true },
        { name: '⏱️ All Time', value: formatDuration(allTimeTotal), inline: true },
        { name: '📊 Total Shifts', value: `${allTimeShifts.length}`, inline: true },
        { name: '🔵 Status', value: activeShift ? '🟢 On Duty' : '🔴 Off Duty', inline: true }
    ];

    await message.reply({
        embeds: [{
            color: 0x5555FF,
            title: `⏰ Shift Time — ${target.tag || target.username}`,
            fields,
            timestamp: new Date().toISOString()
        }]
    });
}

async function handleShiftTop(message) {
    const now = DateTime.utc();
    const weekStart = now.startOf('week').toISO();

    const rows = await dbAll(
        "SELECT user_id, SUM(total_seconds) as total FROM shifts WHERE guild_id = ? AND end_time IS NOT NULL AND start_time >= ? GROUP BY user_id ORDER BY total DESC LIMIT 10",
        [message.guild.id, weekStart]
    );

    if (rows.length === 0) {
        return message.reply('No shift data found for this week.');
    }

    const lines = rows.map((r, i) => {
        const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `**${i + 1}.**`;
        return `${medal} <@${r.user_id}> — ${formatDuration(r.total)}`;
    });

    await message.reply({
        embeds: [{
            color: 0xFFD700,
            title: '🏆 Weekly Shift Leaderboard',
            description: lines.join('\n'),
            timestamp: new Date().toISOString(),
            footer: { text: 'Resets every week' }
        }]
    });
}

async function handleLoaCommand(message, args) {
    const sub = args[0]?.toLowerCase();

    if (!sub) {
        return message.reply('Usage: `!loa request <start> <end> <reason>`, `!loa approve <id>`, `!loa deny <id> [reason]`, `!loa list`, `!loa active`');
    }

    if (sub === 'request') {
        return handleLoaRequest(message, args.slice(1));
    } else if (sub === 'approve') {
        return handleLoaApprove(message, args.slice(1));
    } else if (sub === 'deny') {
        return handleLoaDeny(message, args.slice(1));
    } else if (sub === 'list') {
        return handleLoaList(message);
    } else if (sub === 'active') {
        return handleLoaActive(message);
    } else {
        return message.reply('Unknown LOA subcommand. Use: `request`, `approve`, `deny`, `list`, `active`');
    }
}

async function handleLoaRequest(message, args) {
    if (args.length < 3) {
        return message.reply('Usage: `!loa request <start_date> <end_date> <reason>`\nExample: `!loa request 2025-01-15 2025-01-20 Family vacation`');
    }

    const startDate = args[0];
    const endDate = args[1];
    const reason = args.slice(2).join(' ');

    const start = DateTime.fromISO(startDate);
    const end = DateTime.fromISO(endDate);

    if (!start.isValid || !end.isValid) {
        return message.reply('Invalid date format. Use YYYY-MM-DD format.');
    }

    if (end < start) {
        return message.reply('End date must be after start date.');
    }

    const now = DateTime.utc().toISO();
    const result = await dbRun(
        "INSERT INTO loa_requests (user_id, reason, start_date, end_date, status, timestamp) VALUES (?, ?, ?, ?, ?, ?)",
        [message.author.id, reason, startDate, endDate, 'pending', now]
    );

    await message.reply({
        embeds: [{
            color: 0xFFAA00,
            title: '📋 LOA Request Submitted',
            fields: [
                { name: 'Request ID', value: `#${result.lastID}`, inline: true },
                { name: 'Start Date', value: startDate, inline: true },
                { name: 'End Date', value: endDate, inline: true },
                { name: 'Reason', value: reason, inline: false },
                { name: 'Status', value: '⏳ Pending', inline: true }
            ],
            timestamp: new Date().toISOString()
        }]
    });
}

async function handleLoaApprove(message, args) {
    if (!message.member.roles.cache.has(ROLES.STAFF)) {
        return message.reply('Only staff can approve LOA requests.');
    }

    const id = parseInt(args[0]);
    if (isNaN(id)) {
        return message.reply('Usage: `!loa approve <id>`');
    }

    const request = await dbGet("SELECT * FROM loa_requests WHERE id = ?", [id]);
    if (!request) {
        return message.reply(`LOA request #${id} not found.`);
    }

    if (request.status !== 'pending') {
        return message.reply(`LOA request #${id} has already been ${request.status}.`);
    }

    await dbRun(
        "UPDATE loa_requests SET status = ?, reviewed_by = ? WHERE id = ?",
        ['approved', message.author.id, id]
    );

    await message.reply({
        embeds: [{
            color: 0x00FF00,
            title: '✅ LOA Request Approved',
            fields: [
                { name: 'Request ID', value: `#${id}`, inline: true },
                { name: 'User', value: `<@${request.user_id}>`, inline: true },
                { name: 'Period', value: `${request.start_date} → ${request.end_date}`, inline: true },
                { name: 'Reason', value: request.reason, inline: false },
                { name: 'Approved By', value: `${message.author}`, inline: true }
            ],
            timestamp: new Date().toISOString()
        }]
    });
}

async function handleLoaDeny(message, args) {
    if (!message.member.roles.cache.has(ROLES.STAFF)) {
        return message.reply('Only staff can deny LOA requests.');
    }

    const id = parseInt(args[0]);
    if (isNaN(id)) {
        return message.reply('Usage: `!loa deny <id> [reason]`');
    }

    const request = await dbGet("SELECT * FROM loa_requests WHERE id = ?", [id]);
    if (!request) {
        return message.reply(`LOA request #${id} not found.`);
    }

    if (request.status !== 'pending') {
        return message.reply(`LOA request #${id} has already been ${request.status}.`);
    }

    const denyReason = args.slice(1).join(' ') || 'No reason provided';

    await dbRun(
        "UPDATE loa_requests SET status = ?, reviewed_by = ? WHERE id = ?",
        ['denied', message.author.id, id]
    );

    await message.reply({
        embeds: [{
            color: 0xFF0000,
            title: '❌ LOA Request Denied',
            fields: [
                { name: 'Request ID', value: `#${id}`, inline: true },
                { name: 'User', value: `<@${request.user_id}>`, inline: true },
                { name: 'Period', value: `${request.start_date} → ${request.end_date}`, inline: true },
                { name: 'Reason for Denial', value: denyReason, inline: false },
                { name: 'Denied By', value: `${message.author}`, inline: true }
            ],
            timestamp: new Date().toISOString()
        }]
    });
}

async function handleLoaList(message) {
    const requests = await dbAll(
        "SELECT * FROM loa_requests ORDER BY timestamp DESC LIMIT 15"
    );

    if (requests.length === 0) {
        return message.reply('No LOA requests found.');
    }

    const statusEmoji = { pending: '⏳', approved: '✅', denied: '❌' };

    const lines = requests.map(r => {
        const emoji = statusEmoji[r.status] || '❓';
        return `${emoji} **#${r.id}** — <@${r.user_id}> | ${r.start_date} → ${r.end_date} | ${r.status.toUpperCase()}\n> ${r.reason}`;
    });

    await message.reply({
        embeds: [{
            color: 0x5555FF,
            title: '📋 LOA Requests',
            description: lines.join('\n\n'),
            timestamp: new Date().toISOString(),
            footer: { text: `Showing ${requests.length} most recent requests` }
        }]
    });
}

async function handleLoaActive(message) {
    const today = DateTime.utc().toISODate();

    const active = await dbAll(
        "SELECT * FROM loa_requests WHERE status = 'approved' AND start_date <= ? AND end_date >= ?",
        [today, today]
    );

    if (active.length === 0) {
        return message.reply('No active LOAs at this time.');
    }

    const lines = active.map(r => {
        return `🟡 <@${r.user_id}> — ${r.start_date} → ${r.end_date}\n> ${r.reason}`;
    });

    await message.reply({
        embeds: [{
            color: 0xFFAA00,
            title: '🟡 Currently Active LOAs',
            description: lines.join('\n\n'),
            timestamp: new Date().toISOString(),
            footer: { text: `${active.length} active LOA(s)` }
        }]
    });
}
