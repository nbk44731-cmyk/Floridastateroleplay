import discordpkg from 'discord.js';
const { EmbedBuilder } = discordpkg;
import { dbRun, dbGet, dbAll } from './database.js';
import { ROLES } from './config.js';

const LOG_CATEGORIES = ['messages', 'members', 'voice', 'server', 'moderation'];

const CATEGORY_COLORS = {
    messages: {
        edit: 0xAAAAFF,
        delete: 0xFF6666,
        bulk_delete: 0xFF3333,
        purge: 0xFF4444
    },
    members: {
        join: 0x00FF88,
        leave: 0xFF4444,
        role_change: 0x00AAFF,
        nickname_change: 0xFFAA00
    },
    voice: {
        join: 0x00CC88,
        leave: 0xFF6644,
        move: 0x5555FF,
        mute: 0xFFAA00,
        deafen: 0xFF8800
    },
    server: {
        channel_create: 0x00CCAA,
        channel_delete: 0xCC6600,
        channel_update: 0x00AACC,
        role_create: 0x00FF66,
        role_delete: 0xFF3300,
        role_update: 0xFFAA33,
        emoji_create: 0x00FFAA,
        emoji_delete: 0xFF5500
    },
    moderation: {
        case: 0xFF0000,
        ban: 0xFF0000,
        kick: 0xFF6600,
        timeout: 0xFFAA00
    }
};

export async function initLogTables() {
    await dbRun(`CREATE TABLE IF NOT EXISTS log_channels (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        guild_id TEXT NOT NULL,
        category TEXT NOT NULL,
        channel_id TEXT NOT NULL,
        UNIQUE(guild_id, category)
    )`);
}

async function getLogChannel(bot, guildId, category) {
    const row = await dbGet(
        "SELECT channel_id FROM log_channels WHERE guild_id = ? AND category = ?",
        [guildId, category]
    );
    if (!row) return null;
    return bot.channels.cache.get(row.channel_id) || null;
}

async function sendLogEmbed(bot, guildId, category, embed) {
    const channel = await getLogChannel(bot, guildId, category);
    if (!channel) return;
    try {
        await channel.send({ embeds: [embed] });
    } catch (e) {
        console.error(`Failed to send ${category} log:`, e.message);
    }
}

export async function handleLoggingCommand(message, args) {
    if (!message.member.roles.cache.has(ROLES.STAFF)) {
        return message.reply('Only staff can configure logging.');
    }

    const guildId = message.guild.id;

    if (!args[0] || args[0].toLowerCase() === 'status') {
        const rows = await dbAll("SELECT category, channel_id FROM log_channels WHERE guild_id = ?", [guildId]);
        if (rows.length === 0) {
            return message.reply({ embeds: [new EmbedBuilder()
                .setColor(0xFFAA00)
                .setTitle('📋 Logging Status')
                .setDescription('No logging categories are configured.\nUse `!logging <category> <#channel>` to set one up.')
                .addFields({ name: 'Available Categories', value: LOG_CATEGORIES.map(c => `\`${c}\``).join(', ') })
            ] });
        }
        const embed = new EmbedBuilder()
            .setColor(0x5555FF)
            .setTitle('📋 Logging Status')
            .setTimestamp();
        for (const cat of LOG_CATEGORIES) {
            const row = rows.find(r => r.category === cat);
            embed.addFields({
                name: cat.charAt(0).toUpperCase() + cat.slice(1),
                value: row ? `<#${row.channel_id}>` : '`Disabled`',
                inline: true
            });
        }
        return message.reply({ embeds: [embed] });
    }

    if (args[0].toLowerCase() === 'disable') {
        const category = args[1]?.toLowerCase();
        if (!category || !LOG_CATEGORIES.includes(category)) {
            return message.reply(`Invalid category. Available: ${LOG_CATEGORIES.map(c => `\`${c}\``).join(', ')}`);
        }
        await dbRun("DELETE FROM log_channels WHERE guild_id = ? AND category = ?", [guildId, category]);
        return message.reply({ embeds: [new EmbedBuilder()
            .setColor(0xFF6666)
            .setTitle('🔕 Logging Disabled')
            .setDescription(`**${category}** logging has been disabled.`)
        ] });
    }

    const category = args[0].toLowerCase();
    if (!LOG_CATEGORIES.includes(category)) {
        return message.reply(`Invalid category. Available: ${LOG_CATEGORIES.map(c => `\`${c}\``).join(', ')}`);
    }

    const channel = message.mentions.channels.first();
    if (!channel) {
        return message.reply('Please mention a channel. Usage: `!logging <category> <#channel>`');
    }

    await dbRun(
        "INSERT INTO log_channels (guild_id, category, channel_id) VALUES (?, ?, ?) ON CONFLICT(guild_id, category) DO UPDATE SET channel_id = excluded.channel_id",
        [guildId, category, channel.id]
    );

    return message.reply({ embeds: [new EmbedBuilder()
        .setColor(0x00FF88)
        .setTitle('🔔 Logging Configured')
        .setDescription(`**${category}** logs will now be sent to ${channel}.`)
    ] });
}

export function setupLoggingEvents(bot) {
    bot.on('messageDelete', async (message) => {
        if (!message.guild || !message.author || message.author.bot) return;
        const content = message.content ? message.content.substring(0, 1024) : '[No text content]';
        const embed = new EmbedBuilder()
            .setColor(CATEGORY_COLORS.messages.delete)
            .setTitle('🗑️ Message Deleted')
            .setAuthor({ name: message.author.tag, iconURL: message.author.displayAvatarURL() })
            .addFields(
                { name: 'Author', value: `<@${message.author.id}> (${message.author.id})`, inline: true },
                { name: 'Channel', value: `<#${message.channel.id}>`, inline: true },
                { name: 'Content', value: content }
            )
            .setTimestamp()
            .setFooter({ text: `Message ID: ${message.id}` });

        if (message.attachments.size > 0) {
            embed.addFields({ name: 'Attachments', value: message.attachments.map(a => a.url).join('\n').substring(0, 1024) });
        }

        await sendLogEmbed(bot, message.guild.id, 'messages', embed);
    });

    bot.on('messageDeleteBulk', async (messages) => {
        const first = messages.first();
        if (!first?.guild) return;
        const embed = new EmbedBuilder()
            .setColor(CATEGORY_COLORS.messages.bulk_delete)
            .setTitle('🗑️ Bulk Messages Deleted')
            .addFields(
                { name: 'Channel', value: `<#${first.channel.id}>`, inline: true },
                { name: 'Count', value: `${messages.size} messages`, inline: true }
            )
            .setTimestamp()
            .setFooter({ text: 'Bulk Delete' });

        await sendLogEmbed(bot, first.guild.id, 'messages', embed);
    });

    bot.on('messageUpdate', async (oldMessage, newMessage) => {
        if (!oldMessage.guild || !oldMessage.author || oldMessage.author.bot) return;
        if (oldMessage.content === newMessage.content) return;
        const oldContent = oldMessage.content ? oldMessage.content.substring(0, 512) : '[No content]';
        const newContent = newMessage.content ? newMessage.content.substring(0, 512) : '[No content]';
        const embed = new EmbedBuilder()
            .setColor(CATEGORY_COLORS.messages.edit)
            .setTitle('✏️ Message Edited')
            .setAuthor({ name: oldMessage.author.tag, iconURL: oldMessage.author.displayAvatarURL() })
            .addFields(
                { name: 'Author', value: `<@${oldMessage.author.id}> (${oldMessage.author.id})`, inline: true },
                { name: 'Channel', value: `<#${oldMessage.channel.id}>`, inline: true },
                { name: 'Before', value: oldContent },
                { name: 'After', value: newContent }
            )
            .setTimestamp()
            .setFooter({ text: `Message ID: ${oldMessage.id}` });

        if (newMessage.url) {
            embed.addFields({ name: 'Jump to Message', value: `[Click here](${newMessage.url})` });
        }

        await sendLogEmbed(bot, oldMessage.guild.id, 'messages', embed);
    });

    bot.on('guildMemberAdd', async (member) => {
        const accountAge = Math.floor((Date.now() - member.user.createdTimestamp) / 86400000);
        const embed = new EmbedBuilder()
            .setColor(CATEGORY_COLORS.members.join)
            .setTitle('📥 Member Joined')
            .setThumbnail(member.user.displayAvatarURL({ size: 256 }))
            .addFields(
                { name: 'User', value: `<@${member.user.id}> (${member.user.tag})`, inline: true },
                { name: 'User ID', value: member.user.id, inline: true },
                { name: 'Account Age', value: `${accountAge} days`, inline: true },
                { name: 'Account Created', value: `<t:${Math.floor(member.user.createdTimestamp / 1000)}:F>` },
                { name: 'Member Count', value: `${member.guild.memberCount}`, inline: true }
            )
            .setTimestamp()
            .setFooter({ text: 'Member Join' });

        if (accountAge < 7) {
            embed.addFields({ name: '⚠️ New Account Warning', value: `Account is only ${accountAge} day(s) old!` });
        }

        await sendLogEmbed(bot, member.guild.id, 'members', embed);
    });

    bot.on('guildMemberRemove', async (member) => {
        const roles = member.roles.cache.filter(r => r.name !== '@everyone').map(r => r.toString());
        const joinedAt = member.joinedTimestamp ? `<t:${Math.floor(member.joinedTimestamp / 1000)}:F>` : 'Unknown';
        const embed = new EmbedBuilder()
            .setColor(CATEGORY_COLORS.members.leave)
            .setTitle('📤 Member Left')
            .setThumbnail(member.user.displayAvatarURL({ size: 256 }))
            .addFields(
                { name: 'User', value: `<@${member.user.id}> (${member.user.tag})`, inline: true },
                { name: 'User ID', value: member.user.id, inline: true },
                { name: 'Joined At', value: joinedAt, inline: true },
                { name: 'Roles', value: roles.length > 0 ? roles.join(', ').substring(0, 1024) : 'None' },
                { name: 'Member Count', value: `${member.guild.memberCount}`, inline: true }
            )
            .setTimestamp()
            .setFooter({ text: 'Member Leave' });

        await sendLogEmbed(bot, member.guild.id, 'members', embed);
    });

    bot.on('guildMemberUpdate', async (oldMember, newMember) => {
        const addedRoles = newMember.roles.cache.filter(r => !oldMember.roles.cache.has(r.id));
        const removedRoles = oldMember.roles.cache.filter(r => !newMember.roles.cache.has(r.id));

        if (addedRoles.size > 0 || removedRoles.size > 0) {
            const embed = new EmbedBuilder()
                .setColor(CATEGORY_COLORS.members.role_change)
                .setTitle('🔄 Member Roles Updated')
                .setAuthor({ name: newMember.user.tag, iconURL: newMember.user.displayAvatarURL() })
                .addFields(
                    { name: 'User', value: `<@${newMember.user.id}> (${newMember.user.id})`, inline: true }
                )
                .setTimestamp()
                .setFooter({ text: 'Role Update' });

            if (addedRoles.size > 0) {
                embed.addFields({ name: '➕ Roles Added', value: addedRoles.filter(r => r.name !== '@everyone').map(r => r.toString()).join(', ') || 'None' });
            }
            if (removedRoles.size > 0) {
                embed.addFields({ name: '➖ Roles Removed', value: removedRoles.filter(r => r.name !== '@everyone').map(r => r.toString()).join(', ') || 'None' });
            }

            await sendLogEmbed(bot, newMember.guild.id, 'members', embed);
        }

        if (oldMember.nickname !== newMember.nickname) {
            const embed = new EmbedBuilder()
                .setColor(CATEGORY_COLORS.members.nickname_change)
                .setTitle('📝 Nickname Changed')
                .setAuthor({ name: newMember.user.tag, iconURL: newMember.user.displayAvatarURL() })
                .addFields(
                    { name: 'User', value: `<@${newMember.user.id}> (${newMember.user.id})`, inline: true },
                    { name: 'Before', value: oldMember.nickname || oldMember.user.username, inline: true },
                    { name: 'After', value: newMember.nickname || newMember.user.username, inline: true }
                )
                .setTimestamp()
                .setFooter({ text: 'Nickname Update' });

            await sendLogEmbed(bot, newMember.guild.id, 'members', embed);
        }
    });

    bot.on('voiceStateUpdate', async (oldState, newState) => {
        const member = newState.member || oldState.member;
        if (!member) return;
        const guildId = (newState.guild || oldState.guild).id;

        if (!oldState.channel && newState.channel) {
            const embed = new EmbedBuilder()
                .setColor(CATEGORY_COLORS.voice.join)
                .setTitle('🔊 Voice Channel Joined')
                .setAuthor({ name: member.user.tag, iconURL: member.user.displayAvatarURL() })
                .addFields(
                    { name: 'User', value: `<@${member.user.id}>`, inline: true },
                    { name: 'Channel', value: `🔊 ${newState.channel.name}`, inline: true }
                )
                .setTimestamp()
                .setFooter({ text: 'Voice Join' });
            await sendLogEmbed(bot, guildId, 'voice', embed);
        } else if (oldState.channel && !newState.channel) {
            const embed = new EmbedBuilder()
                .setColor(CATEGORY_COLORS.voice.leave)
                .setTitle('🔇 Voice Channel Left')
                .setAuthor({ name: member.user.tag, iconURL: member.user.displayAvatarURL() })
                .addFields(
                    { name: 'User', value: `<@${member.user.id}>`, inline: true },
                    { name: 'Channel', value: `🔊 ${oldState.channel.name}`, inline: true }
                )
                .setTimestamp()
                .setFooter({ text: 'Voice Leave' });
            await sendLogEmbed(bot, guildId, 'voice', embed);
        } else if (oldState.channel && newState.channel && oldState.channelId !== newState.channelId) {
            const embed = new EmbedBuilder()
                .setColor(CATEGORY_COLORS.voice.move)
                .setTitle('🔀 Voice Channel Moved')
                .setAuthor({ name: member.user.tag, iconURL: member.user.displayAvatarURL() })
                .addFields(
                    { name: 'User', value: `<@${member.user.id}>`, inline: true },
                    { name: 'From', value: `🔊 ${oldState.channel.name}`, inline: true },
                    { name: 'To', value: `🔊 ${newState.channel.name}`, inline: true }
                )
                .setTimestamp()
                .setFooter({ text: 'Voice Move' });
            await sendLogEmbed(bot, guildId, 'voice', embed);
        }

        if (oldState.serverMute !== newState.serverMute) {
            const embed = new EmbedBuilder()
                .setColor(CATEGORY_COLORS.voice.mute)
                .setTitle(newState.serverMute ? '🔇 Server Muted' : '🔊 Server Unmuted')
                .setAuthor({ name: member.user.tag, iconURL: member.user.displayAvatarURL() })
                .addFields(
                    { name: 'User', value: `<@${member.user.id}>`, inline: true },
                    { name: 'Status', value: newState.serverMute ? 'Muted' : 'Unmuted', inline: true }
                )
                .setTimestamp()
                .setFooter({ text: 'Voice Mute' });
            await sendLogEmbed(bot, guildId, 'voice', embed);
        }

        if (oldState.serverDeaf !== newState.serverDeaf) {
            const embed = new EmbedBuilder()
                .setColor(CATEGORY_COLORS.voice.deafen)
                .setTitle(newState.serverDeaf ? '🔇 Server Deafened' : '🔊 Server Undeafened')
                .setAuthor({ name: member.user.tag, iconURL: member.user.displayAvatarURL() })
                .addFields(
                    { name: 'User', value: `<@${member.user.id}>`, inline: true },
                    { name: 'Status', value: newState.serverDeaf ? 'Deafened' : 'Undeafened', inline: true }
                )
                .setTimestamp()
                .setFooter({ text: 'Voice Deafen' });
            await sendLogEmbed(bot, guildId, 'voice', embed);
        }
    });

    bot.on('channelCreate', async (channel) => {
        if (!channel.guild) return;
        const embed = new EmbedBuilder()
            .setColor(CATEGORY_COLORS.server.channel_create)
            .setTitle('📁 Channel Created')
            .addFields(
                { name: 'Channel', value: `<#${channel.id}> (${channel.name})`, inline: true },
                { name: 'Type', value: `${channel.type}`, inline: true },
                { name: 'Channel ID', value: channel.id, inline: true }
            )
            .setTimestamp()
            .setFooter({ text: 'Channel Create' });

        if (channel.parent) {
            embed.addFields({ name: 'Category', value: channel.parent.name, inline: true });
        }

        await sendLogEmbed(bot, channel.guild.id, 'server', embed);
    });

    bot.on('channelDelete', async (channel) => {
        if (!channel.guild) return;
        const embed = new EmbedBuilder()
            .setColor(CATEGORY_COLORS.server.channel_delete)
            .setTitle('🗑️ Channel Deleted')
            .addFields(
                { name: 'Channel', value: `#${channel.name}`, inline: true },
                { name: 'Type', value: `${channel.type}`, inline: true },
                { name: 'Channel ID', value: channel.id, inline: true }
            )
            .setTimestamp()
            .setFooter({ text: 'Channel Delete' });

        await sendLogEmbed(bot, channel.guild.id, 'server', embed);
    });

    bot.on('channelUpdate', async (oldChannel, newChannel) => {
        if (!newChannel.guild) return;
        const changes = [];
        if (oldChannel.name !== newChannel.name) changes.push(`**Name:** ${oldChannel.name} → ${newChannel.name}`);
        if (oldChannel.topic !== newChannel.topic) changes.push(`**Topic:** ${oldChannel.topic || 'None'} → ${newChannel.topic || 'None'}`);
        if (oldChannel.nsfw !== newChannel.nsfw) changes.push(`**NSFW:** ${oldChannel.nsfw} → ${newChannel.nsfw}`);
        if (oldChannel.rateLimitPerUser !== newChannel.rateLimitPerUser) changes.push(`**Slowmode:** ${oldChannel.rateLimitPerUser}s → ${newChannel.rateLimitPerUser}s`);

        if (changes.length === 0) return;

        const embed = new EmbedBuilder()
            .setColor(CATEGORY_COLORS.server.channel_update)
            .setTitle('📝 Channel Updated')
            .addFields(
                { name: 'Channel', value: `<#${newChannel.id}> (${newChannel.name})`, inline: true },
                { name: 'Changes', value: changes.join('\n') }
            )
            .setTimestamp()
            .setFooter({ text: 'Channel Update' });

        await sendLogEmbed(bot, newChannel.guild.id, 'server', embed);
    });

    bot.on('roleCreate', async (role) => {
        const embed = new EmbedBuilder()
            .setColor(CATEGORY_COLORS.server.role_create)
            .setTitle('🏷️ Role Created')
            .addFields(
                { name: 'Role', value: `${role} (${role.name})`, inline: true },
                { name: 'Role ID', value: role.id, inline: true },
                { name: 'Color', value: role.hexColor, inline: true },
                { name: 'Mentionable', value: role.mentionable ? 'Yes' : 'No', inline: true },
                { name: 'Hoisted', value: role.hoist ? 'Yes' : 'No', inline: true }
            )
            .setTimestamp()
            .setFooter({ text: 'Role Create' });

        await sendLogEmbed(bot, role.guild.id, 'server', embed);
    });

    bot.on('roleDelete', async (role) => {
        const embed = new EmbedBuilder()
            .setColor(CATEGORY_COLORS.server.role_delete)
            .setTitle('🗑️ Role Deleted')
            .addFields(
                { name: 'Role', value: role.name, inline: true },
                { name: 'Role ID', value: role.id, inline: true },
                { name: 'Color', value: role.hexColor, inline: true }
            )
            .setTimestamp()
            .setFooter({ text: 'Role Delete' });

        await sendLogEmbed(bot, role.guild.id, 'server', embed);
    });

    bot.on('roleUpdate', async (oldRole, newRole) => {
        const changes = [];
        if (oldRole.name !== newRole.name) changes.push(`**Name:** ${oldRole.name} → ${newRole.name}`);
        if (oldRole.hexColor !== newRole.hexColor) changes.push(`**Color:** ${oldRole.hexColor} → ${newRole.hexColor}`);
        if (oldRole.hoist !== newRole.hoist) changes.push(`**Hoisted:** ${oldRole.hoist} → ${newRole.hoist}`);
        if (oldRole.mentionable !== newRole.mentionable) changes.push(`**Mentionable:** ${oldRole.mentionable} → ${newRole.mentionable}`);
        if (oldRole.permissions.bitfield !== newRole.permissions.bitfield) changes.push(`**Permissions Updated**`);

        if (changes.length === 0) return;

        const embed = new EmbedBuilder()
            .setColor(CATEGORY_COLORS.server.role_update)
            .setTitle('📝 Role Updated')
            .addFields(
                { name: 'Role', value: `${newRole} (${newRole.name})`, inline: true },
                { name: 'Changes', value: changes.join('\n') }
            )
            .setTimestamp()
            .setFooter({ text: 'Role Update' });

        await sendLogEmbed(bot, newRole.guild.id, 'server', embed);
    });

    bot.on('emojiCreate', async (emoji) => {
        const embed = new EmbedBuilder()
            .setColor(CATEGORY_COLORS.server.emoji_create)
            .setTitle('😀 Emoji Created')
            .setThumbnail(emoji.url)
            .addFields(
                { name: 'Emoji', value: `${emoji} \`:${emoji.name}:\``, inline: true },
                { name: 'Emoji ID', value: emoji.id, inline: true },
                { name: 'Animated', value: emoji.animated ? 'Yes' : 'No', inline: true }
            )
            .setTimestamp()
            .setFooter({ text: 'Emoji Create' });

        await sendLogEmbed(bot, emoji.guild.id, 'server', embed);
    });

    bot.on('emojiDelete', async (emoji) => {
        const embed = new EmbedBuilder()
            .setColor(CATEGORY_COLORS.server.emoji_delete)
            .setTitle('🗑️ Emoji Deleted')
            .addFields(
                { name: 'Emoji', value: `:${emoji.name}:`, inline: true },
                { name: 'Emoji ID', value: emoji.id, inline: true }
            )
            .setTimestamp()
            .setFooter({ text: 'Emoji Delete' });

        await sendLogEmbed(bot, emoji.guild.id, 'server', embed);
    });

    bot.on('guildBanAdd', async (ban) => {
        const embed = new EmbedBuilder()
            .setColor(CATEGORY_COLORS.moderation.ban)
            .setTitle('🔨 Member Banned')
            .setThumbnail(ban.user.displayAvatarURL({ size: 256 }))
            .addFields(
                { name: 'User', value: `<@${ban.user.id}> (${ban.user.tag})`, inline: true },
                { name: 'User ID', value: ban.user.id, inline: true },
                { name: 'Reason', value: ban.reason || 'No reason provided' }
            )
            .setTimestamp()
            .setFooter({ text: 'Ban' });

        await sendLogEmbed(bot, ban.guild.id, 'moderation', embed);
    });

    bot.on('guildBanRemove', async (ban) => {
        const embed = new EmbedBuilder()
            .setColor(0x00FF00)
            .setTitle('🔓 Member Unbanned')
            .setThumbnail(ban.user.displayAvatarURL({ size: 256 }))
            .addFields(
                { name: 'User', value: `<@${ban.user.id}> (${ban.user.tag})`, inline: true },
                { name: 'User ID', value: ban.user.id, inline: true }
            )
            .setTimestamp()
            .setFooter({ text: 'Unban' });

        await sendLogEmbed(bot, ban.guild.id, 'moderation', embed);
    });
}
