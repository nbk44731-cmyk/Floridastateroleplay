import { dbRun, dbAll } from './database.js';
import { DateTime } from 'luxon';
import { ROLES } from './config.js';

const ACTION_COLORS = {
    'BAN': 0xFF0000,
    'UNBAN': 0x00FF00,
    'KICK': 0xFF6600,
    'MUTE': 0xFFAA00,
    'WARN': 0xFFFF00,
    'ROLE_ADD': 0x00AAFF,
    'ROLE_REMOVE': 0x0066CC,
    'MSG_DELETE': 0x999999,
    'MSG_EDIT': 0xAAAAFF,
    'MEMBER_JOIN': 0x00FF88,
    'MEMBER_LEAVE': 0xFF4444,
    'CHANNEL_CREATE': 0x00CCAA,
    'CHANNEL_DELETE': 0xCC6600,
    'POINTS_ADD': 0xFF8800,
    'POINTS_REMOVE': 0x44FF44,
    'TICKET_OPEN': 0x5555FF,
    'TICKET_CLOSE': 0x8888AA,
    'AUTOMOD': 0xFF00FF,
    'THRESHOLD': 0xFF0044,
    'ERLC_COMMAND': 0x00DDFF,
    'TIMEOUT': 0xFFAA00,
    'SOFTBAN': 0xFF4400
};

let modLogChannelId = null;

export function setModLogChannel(channelId) {
    modLogChannelId = channelId;
}

export function getModLogChannel() {
    return modLogChannelId;
}

export async function logAction(bot, action, targetId, moderatorId, reason, details) {
    const timestamp = DateTime.utc().toISO();
    await dbRun(
        "INSERT INTO modlogs (action, target_id, moderator_id, reason, details, timestamp) VALUES (?, ?, ?, ?, ?, ?)",
        [action, targetId, moderatorId || 'SYSTEM', reason || 'No reason provided', details || '', timestamp]
    );

    if (!modLogChannelId) return;
    const channel = bot.channels.cache.get(modLogChannelId);
    if (!channel) return;

    const color = ACTION_COLORS[action] || 0x808080;
    const embed = {
        color,
        title: `📋 ${action.replace(/_/g, ' ')}`,
        fields: [],
        timestamp: new Date().toISOString(),
        footer: { text: `Mod Log` }
    };

    if (targetId && targetId !== 'SYSTEM') {
        embed.fields.push({ name: 'Target', value: `<@${targetId}> (${targetId})`, inline: true });
    }
    if (moderatorId && moderatorId !== 'SYSTEM') {
        embed.fields.push({ name: 'Moderator', value: `<@${moderatorId}>`, inline: true });
    }
    if (reason) {
        embed.fields.push({ name: 'Reason', value: reason, inline: false });
    }
    if (details) {
        embed.fields.push({ name: 'Details', value: details, inline: false });
    }

    try {
        await channel.send({ embeds: [embed] });
    } catch (e) {
        console.error('Failed to send mod log:', e.message);
    }
}

export function setupModLogEvents(bot) {
}

export async function handleModlogsCommand(message, args) {
    if (!message.member.roles.cache.has(ROLES.STAFF)) {
        return message.reply('Only staff can view mod logs.');
    }

    const target = message.mentions.users.first();
    if (!target) {
        return message.reply('Usage: `!modlogs <@user>`');
    }

    const logs = await dbAll(
        "SELECT * FROM modlogs WHERE target_id = ? ORDER BY timestamp DESC LIMIT 15",
        [target.id]
    );

    if (logs.length === 0) {
        return message.reply(`No mod logs found for ${target.tag}.`);
    }

    const fields = logs.map(log => ({
        name: `${log.action} — ${log.timestamp}`,
        value: `**Reason:** ${log.reason}\n${log.details ? `**Details:** ${log.details}` : ''}`,
        inline: false
    }));

    await message.reply({
        embeds: [{
            color: 0x5555FF,
            title: `📋 Mod Logs for ${target.tag}`,
            fields: fields.slice(0, 25),
            footer: { text: `Showing ${Math.min(logs.length, 15)} most recent entries` }
        }]
    });
}
