import { dbRun, dbGet, dbAll } from './database.js';
import { DateTime } from 'luxon';

const TIME_UNITS = { s: 1000, m: 60000, h: 3600000, d: 86400000 };

function parseTime(input) {
    const match = input.match(/^(\d+)(s|m|h|d)$/i);
    if (!match) return null;
    const amount = parseInt(match[1]);
    const unit = match[2].toLowerCase();
    return amount * TIME_UNITS[unit];
}

function formatDuration(ms) {
    const seconds = Math.floor(ms / 1000);
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    const parts = [];
    if (days) parts.push(`${days}d`);
    if (hours) parts.push(`${hours}h`);
    if (minutes) parts.push(`${minutes}m`);
    if (secs) parts.push(`${secs}s`);
    return parts.join(' ') || '0s';
}

export async function handleAfkCommand(message, args) {
    const reason = args.length > 0 ? args.join(' ') : 'AFK';
    const timestamp = DateTime.utc().toISO();

    const existing = await dbGet("SELECT * FROM afk_users WHERE user_id = ?", [message.author.id]);
    if (existing) {
        await dbRun("UPDATE afk_users SET reason = ?, timestamp = ? WHERE user_id = ?", [reason, timestamp, message.author.id]);
    } else {
        await dbRun("INSERT INTO afk_users (user_id, reason, timestamp) VALUES (?, ?, ?)", [message.author.id, reason, timestamp]);
    }

    await message.reply({
        embeds: [{
            color: 0xFFA500,
            description: `💤 ${message.author} is now AFK: **${reason}**`
        }]
    });
}

export async function handleAfkCheck(message) {
    if (message.author.bot) return;

    const afkUser = await dbGet("SELECT * FROM afk_users WHERE user_id = ?", [message.author.id]);
    if (afkUser) {
        await dbRun("DELETE FROM afk_users WHERE user_id = ?", [message.author.id]);
        const duration = Date.now() - new Date(afkUser.timestamp).getTime();
        try {
            await message.reply({
                embeds: [{
                    color: 0x00FF00,
                    description: `👋 Welcome back ${message.author}! You were AFK for **${formatDuration(duration)}**.`
                }]
            });
        } catch (e) {}
    }

    if (message.mentions.users.size > 0) {
        for (const [, mentionedUser] of message.mentions.users) {
            const afk = await dbGet("SELECT * FROM afk_users WHERE user_id = ?", [mentionedUser.id]);
            if (afk) {
                const duration = Date.now() - new Date(afk.timestamp).getTime();
                try {
                    await message.reply({
                        embeds: [{
                            color: 0xFFA500,
                            description: `💤 **${mentionedUser.username}** is AFK: **${afk.reason}** (${formatDuration(duration)} ago)`
                        }]
                    });
                } catch (e) {}
            }
        }
    }
}

export async function handleRemindmeCommand(message, args) {
    if (args.length < 2) {
        return message.reply('Usage: `!remindme <time> <message>` — e.g. `!remindme 30m Check logs` or `!remindme 2h Meeting`\nSupported formats: `s` (seconds), `m` (minutes), `h` (hours), `d` (days)');
    }

    const timeStr = args[0];
    const ms = parseTime(timeStr);
    if (!ms) {
        return message.reply('Invalid time format. Use a number followed by `s`, `m`, `h`, or `d`. Example: `30m`, `2h`, `1d`');
    }

    const reminderText = args.slice(1).join(' ');
    const now = DateTime.utc();
    const remindAt = now.plus({ milliseconds: ms }).toISO();

    await dbRun(
        "INSERT INTO reminders (user_id, channel_id, reminder, remind_at, created_at) VALUES (?, ?, ?, ?, ?)",
        [message.author.id, message.channel.id, reminderText, remindAt, now.toISO()]
    );

    await message.reply({
        embeds: [{
            color: 0x00BFFF,
            description: `⏰ I'll remind you in **${formatDuration(ms)}**: **${reminderText}**`
        }]
    });
}

export function startReminderInterval(bot) {
    setInterval(async () => {
        try {
            const now = DateTime.utc().toISO();
            const dueReminders = await dbAll("SELECT * FROM reminders WHERE remind_at <= ?", [now]);

            for (const reminder of dueReminders) {
                try {
                    let channel = bot.channels.cache.get(reminder.channel_id);
                    if (!channel) {
                        try { channel = await bot.channels.fetch(reminder.channel_id); } catch {}
                    }
                    if (channel) {
                        await channel.send({
                            content: `<@${reminder.user_id}>`,
                            embeds: [{
                                color: 0x00BFFF,
                                title: '⏰ Reminder!',
                                description: reminder.reminder,
                                footer: { text: `Set at ${reminder.created_at}` }
                            }]
                        });
                        await dbRun("DELETE FROM reminders WHERE id = ?", [reminder.id]);
                    }
                } catch (e) {
                    console.error('Failed to send reminder:', e.message);
                }
            }
        } catch (e) {
            console.error('Reminder check error:', e.message);
        }
    }, 30000);
}
