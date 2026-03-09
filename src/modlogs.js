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
    'ERLC_COMMAND': 0x00DDFF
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
    bot.on('guildBanAdd', async (ban) => {
        await logAction(bot, 'BAN', ban.user.id, 'SYSTEM', ban.reason || 'No reason', `Banned from ${ban.guild.name}`);
    });

    bot.on('guildBanRemove', async (ban) => {
        await logAction(bot, 'UNBAN', ban.user.id, 'SYSTEM', 'Ban removed', `Unbanned from ${ban.guild.name}`);
    });

    bot.on('guildMemberAdd', async (member) => {
        await logAction(bot, 'MEMBER_JOIN', member.user.id, 'SYSTEM', 'Member joined', `Account created: ${member.user.createdAt.toISOString()}`);
    });

    bot.on('guildMemberRemove', async (member) => {
        await logAction(bot, 'MEMBER_LEAVE', member.user.id, 'SYSTEM', 'Member left', `Roles: ${member.roles.cache.map(r => r.name).join(', ')}`);
    });

    bot.on('guildMemberUpdate', async (oldMember, newMember) => {
        const addedRoles = newMember.roles.cache.filter(r => !oldMember.roles.cache.has(r.id));
        const removedRoles = oldMember.roles.cache.filter(r => !newMember.roles.cache.has(r.id));

        for (const [, role] of addedRoles) {
            if (role.name === '@everyone') continue;
            await logAction(bot, 'ROLE_ADD', newMember.user.id, 'SYSTEM', `Role added: ${role.name}`, `Role ID: ${role.id}`);
        }
        for (const [, role] of removedRoles) {
            if (role.name === '@everyone') continue;
            await logAction(bot, 'ROLE_REMOVE', newMember.user.id, 'SYSTEM', `Role removed: ${role.name}`, `Role ID: ${role.id}`);
        }
    });

    bot.on('messageDelete', async (message) => {
        if (!message.author || message.author.bot) return;
        const content = message.content ? message.content.substring(0, 500) : '[No content]';
        await logAction(bot, 'MSG_DELETE', message.author.id, 'SYSTEM', 'Message deleted', `Channel: <#${message.channel.id}>\nContent: ${content}`);
    });

    bot.on('messageUpdate', async (oldMessage, newMessage) => {
        if (!oldMessage.author || oldMessage.author.bot) return;
        if (oldMessage.content === newMessage.content) return;
        const oldContent = oldMessage.content ? oldMessage.content.substring(0, 250) : '[No content]';
        const newContent = newMessage.content ? newMessage.content.substring(0, 250) : '[No content]';
        await logAction(bot, 'MSG_EDIT', oldMessage.author.id, 'SYSTEM', 'Message edited', `Channel: <#${oldMessage.channel.id}>\n**Before:** ${oldContent}\n**After:** ${newContent}`);
    });

    bot.on('channelCreate', async (channel) => {
        await logAction(bot, 'CHANNEL_CREATE', 'SYSTEM', 'SYSTEM', 'Channel created', `#${channel.name} (${channel.id})`);
    });

    bot.on('channelDelete', async (channel) => {
        await logAction(bot, 'CHANNEL_DELETE', 'SYSTEM', 'SYSTEM', 'Channel deleted', `#${channel.name} (${channel.id})`);
    });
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
