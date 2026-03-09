import { dbRun, dbGet, dbAll } from './database.js';
import { DateTime } from 'luxon';
import { ROLES, BOT_OWNER_ID, CHANNELS } from './config.js';
import { logAction } from './modlogs.js';

const crossedThresholds = new Map();

async function checkThresholds(bot, userId, totalPoints, guild) {
    const thresholds = await dbAll("SELECT * FROM point_thresholds ORDER BY points_required ASC");

    if (!crossedThresholds.has(userId)) crossedThresholds.set(userId, new Set());
    const crossed = crossedThresholds.get(userId);

    for (const threshold of thresholds) {
        if (totalPoints >= threshold.points_required && !crossed.has(threshold.points_required)) {
            crossed.add(threshold.points_required);
            const channel = bot.channels.cache.get(CHANNELS.INFRACTIONS);
            if (channel) {
                await channel.send({
                    embeds: [{
                        color: 0xFF0044,
                        title: `⚠️ Point Threshold Reached`,
                        fields: [
                            { name: 'User', value: `<@${userId}>`, inline: true },
                            { name: 'Total Points', value: `${totalPoints}`, inline: true },
                            { name: 'Threshold', value: `${threshold.points_required} points`, inline: true },
                            { name: 'Action', value: threshold.action, inline: true },
                            { name: 'Details', value: threshold.action_details, inline: false }
                        ],
                        timestamp: new Date().toISOString()
                    }]
                });
            }
            await logAction(bot, 'THRESHOLD', userId, 'SYSTEM', `Threshold reached: ${threshold.action}`, `${totalPoints} points — ${threshold.action_details}`);
        } else if (totalPoints < threshold.points_required) {
            crossed.delete(threshold.points_required);
        }
    }
}

export async function handlePointsCommand(message, args, bot) {
    const subcommand = args[0]?.toLowerCase();

    if (!subcommand) {
        return message.reply('Usage: `!points <add|remove|check|reset|thresholds> ...`');
    }

    if (subcommand === 'thresholds') {
        const thresholds = await dbAll("SELECT * FROM point_thresholds ORDER BY points_required ASC");
        if (thresholds.length === 0) {
            return message.reply('No thresholds configured.');
        }
        const fields = thresholds.map(t => ({
            name: `${t.points_required} Points`,
            value: `**${t.action}** — ${t.action_details}`,
            inline: false
        }));
        return message.reply({
            embeds: [{
                color: 0xFF8800,
                title: '📊 Point Thresholds',
                fields,
                footer: { text: 'Points accumulate and trigger actions at each threshold' }
            }]
        });
    }

    if (subcommand === 'check') {
        const target = message.mentions.users.first();
        if (!target) return message.reply('Usage: `!points check <@user>`');

        const history = await dbAll(
            "SELECT * FROM points WHERE user_id = ? ORDER BY timestamp DESC LIMIT 10",
            [target.id]
        );

        const totalRow = await dbGet(
            "SELECT COALESCE(SUM(points), 0) as total FROM points WHERE user_id = ?",
            [target.id]
        );

        const fields = history.map(h => ({
            name: `${h.points > 0 ? '+' : ''}${h.points} points — ${h.timestamp}`,
            value: `**Reason:** ${h.reason}\n**By:** <@${h.issued_by}>`,
            inline: false
        }));

        return message.reply({
            embeds: [{
                color: 0xFF8800,
                title: `📊 Points for ${target.tag}`,
                description: `**Total Points: ${totalRow.total}**`,
                fields: fields.length > 0 ? fields : [{ name: 'No History', value: 'This user has no point history.' }],
                footer: { text: 'Showing last 10 entries' }
            }]
        });
    }

    if (!message.member.roles.cache.has(ROLES.STAFF)) {
        return message.reply('Only staff can manage points.');
    }

    if (subcommand === 'add') {
        const target = message.mentions.users.first();
        const amount = parseInt(args[2]);
        const reason = args.slice(3).join(' ');

        if (!target || isNaN(amount) || amount <= 0 || !reason) {
            return message.reply('Usage: `!points add <@user> <amount> <reason>`');
        }

        const timestamp = DateTime.utc().toISO();
        await dbRun(
            "INSERT INTO points (user_id, points, reason, issued_by, timestamp) VALUES (?, ?, ?, ?, ?)",
            [target.id, amount, reason, message.author.id, timestamp]
        );

        const totalRow = await dbGet(
            "SELECT COALESCE(SUM(points), 0) as total FROM points WHERE user_id = ?",
            [target.id]
        );

        await message.reply({
            embeds: [{
                color: 0xFF4444,
                title: '⚠️ Points Added',
                fields: [
                    { name: 'User', value: `<@${target.id}>`, inline: true },
                    { name: 'Points Added', value: `+${amount}`, inline: true },
                    { name: 'New Total', value: `${totalRow.total}`, inline: true },
                    { name: 'Reason', value: reason, inline: false },
                    { name: 'Issued By', value: `<@${message.author.id}>`, inline: true }
                ],
                timestamp: new Date().toISOString()
            }]
        });

        await logAction(bot, 'POINTS_ADD', target.id, message.author.id, reason, `+${amount} points (total: ${totalRow.total})`);
        await checkThresholds(bot, target.id, totalRow.total, message.guild);
    }

    if (subcommand === 'remove') {
        const target = message.mentions.users.first();
        const amount = parseInt(args[2]);
        const reason = args.slice(3).join(' ');

        if (!target || isNaN(amount) || amount <= 0 || !reason) {
            return message.reply('Usage: `!points remove <@user> <amount> <reason>`');
        }

        const timestamp = DateTime.utc().toISO();
        await dbRun(
            "INSERT INTO points (user_id, points, reason, issued_by, timestamp) VALUES (?, ?, ?, ?, ?)",
            [target.id, -amount, reason, message.author.id, timestamp]
        );

        const totalRow = await dbGet(
            "SELECT COALESCE(SUM(points), 0) as total FROM points WHERE user_id = ?",
            [target.id]
        );

        await message.reply({
            embeds: [{
                color: 0x44FF44,
                title: '✅ Points Removed',
                fields: [
                    { name: 'User', value: `<@${target.id}>`, inline: true },
                    { name: 'Points Removed', value: `-${amount}`, inline: true },
                    { name: 'New Total', value: `${totalRow.total}`, inline: true },
                    { name: 'Reason', value: reason, inline: false },
                    { name: 'Issued By', value: `<@${message.author.id}>`, inline: true }
                ],
                timestamp: new Date().toISOString()
            }]
        });

        await logAction(bot, 'POINTS_REMOVE', target.id, message.author.id, reason, `-${amount} points (total: ${totalRow.total})`);
    }

    if (subcommand === 'reset') {
        if (message.author.id !== BOT_OWNER_ID) {
            return message.reply('Only the bot owner can reset points.');
        }

        const target = message.mentions.users.first();
        if (!target) return message.reply('Usage: `!points reset <@user>`');

        await dbRun("DELETE FROM points WHERE user_id = ?", [target.id]);
        await message.reply({
            embeds: [{
                color: 0x00FF88,
                title: '🔄 Points Reset',
                description: `All points for <@${target.id}> have been reset to 0.`,
                timestamp: new Date().toISOString()
            }]
        });

        await logAction(bot, 'POINTS_REMOVE', target.id, message.author.id, 'Points reset', 'All points cleared');
    }
}
