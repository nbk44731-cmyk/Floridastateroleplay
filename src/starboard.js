import { dbRun, dbGet, dbAll } from './database.js';
import { ROLES } from './config.js';

async function getSettings(guildId) {
    let row = await dbGet("SELECT * FROM starboard_settings WHERE guild_id = ?", [guildId]);
    if (!row) {
        await dbRun(
            "INSERT INTO starboard_settings (guild_id, emoji, threshold, self_star, ignore_channels) VALUES (?, '⭐', 3, 0, '[]')",
            [guildId]
        );
        row = await dbGet("SELECT * FROM starboard_settings WHERE guild_id = ?", [guildId]);
    }
    return row;
}

export function setupStarboardEvents(bot) {
    bot.on('messageReactionAdd', async (reaction, user) => {
        await handleReactionChange(reaction, bot);
    });

    bot.on('messageReactionRemove', async (reaction, user) => {
        await handleReactionChange(reaction, bot);
    });
}

async function handleReactionChange(reaction, bot) {
    try {
        if (reaction.partial) await reaction.fetch();
        if (reaction.message.partial) await reaction.message.fetch();
    } catch (e) {
        return;
    }

    const message = reaction.message;
    if (!message.guild) return;

    const settings = await getSettings(message.guild.id);
    if (!settings.channel_id) return;

    const ignoreChannels = JSON.parse(settings.ignore_channels || '[]');
    if (ignoreChannels.includes(message.channel.id)) return;

    const emojiMatch = reaction.emoji.name === settings.emoji ||
        reaction.emoji.toString() === settings.emoji;
    if (!emojiMatch) return;

    let count = reaction.count;
    if (!settings.self_star) {
        const users = await reaction.users.fetch();
        count = users.filter(u => u.id !== message.author.id).size;
    }

    const starboardChannel = bot.channels.cache.get(settings.channel_id);
    if (!starboardChannel) return;

    const existing = await dbGet("SELECT * FROM starboard_entries WHERE message_id = ?", [message.id]);

    if (count >= settings.threshold) {
        const content = message.content || '';
        const image = message.attachments.first()?.url || null;
        const embed = {
            color: 0xFFD700,
            author: {
                name: message.author.tag,
                icon_url: message.author.displayAvatarURL()
            },
            description: content.substring(0, 4000),
            fields: [
                { name: 'Source', value: `[Jump to message](${message.url})`, inline: true },
                { name: 'Channel', value: `<#${message.channel.id}>`, inline: true }
            ],
            timestamp: message.createdAt.toISOString(),
            footer: { text: `${settings.emoji} ${count}` }
        };
        if (image) embed.image = { url: image };

        if (existing) {
            try {
                const starMsg = await starboardChannel.messages.fetch(existing.starboard_message_id);
                await starMsg.edit({
                    content: `${settings.emoji} **${count}** | <#${message.channel.id}>`,
                    embeds: [embed]
                });
                await dbRun("UPDATE starboard_entries SET star_count = ? WHERE id = ?", [count, existing.id]);
            } catch (e) {
                await dbRun("DELETE FROM starboard_entries WHERE id = ?", [existing.id]);
            }
        } else {
            try {
                const starMsg = await starboardChannel.send({
                    content: `${settings.emoji} **${count}** | <#${message.channel.id}>`,
                    embeds: [embed]
                });
                await dbRun(
                    "INSERT INTO starboard_entries (message_id, starboard_message_id, channel_id, author_id, star_count) VALUES (?, ?, ?, ?, ?)",
                    [message.id, starMsg.id, message.channel.id, message.author.id, count]
                );
            } catch (e) {
                console.error('Failed to post to starboard:', e.message);
            }
        }
    } else if (existing) {
        try {
            const starMsg = await starboardChannel.messages.fetch(existing.starboard_message_id);
            await starMsg.delete();
        } catch (e) {}
        await dbRun("DELETE FROM starboard_entries WHERE id = ?", [existing.id]);
    }
}

export async function handleStarboardCommand(message, args) {
    if (!message.member.roles.cache.has(ROLES.STAFF)) {
        return message.reply('Only staff can manage starboard settings.');
    }

    const guildId = message.guild.id;
    const sub = args[0]?.toLowerCase();

    if (!sub || sub === 'settings') {
        const settings = await getSettings(guildId);
        const ignoreChannels = JSON.parse(settings.ignore_channels || '[]');
        return message.reply({
            embeds: [{
                color: 0xFFD700,
                title: '⭐ Starboard Settings',
                fields: [
                    { name: 'Channel', value: settings.channel_id ? `<#${settings.channel_id}>` : 'Not set', inline: true },
                    { name: 'Emoji', value: settings.emoji, inline: true },
                    { name: 'Threshold', value: `${settings.threshold} reactions`, inline: true },
                    { name: 'Self-Star', value: settings.self_star ? 'Allowed' : 'Not allowed', inline: true },
                    { name: 'Ignored Channels', value: ignoreChannels.length > 0 ? ignoreChannels.map(c => `<#${c}>`).join(', ') : 'None', inline: false }
                ],
                footer: { text: 'Use !starboard <setting> <value> to configure' }
            }]
        });
    }

    if (sub === 'channel') {
        const channel = message.mentions.channels.first();
        if (!channel) return message.reply('Usage: `!starboard channel <#channel>`');
        await dbRun("UPDATE starboard_settings SET channel_id = ? WHERE guild_id = ?", [channel.id, guildId]);
        return message.reply(`✅ Starboard channel set to ${channel}.`);
    }

    if (sub === 'threshold') {
        const num = parseInt(args[1]);
        if (isNaN(num) || num < 1) return message.reply('Usage: `!starboard threshold <number>` (min: 1)');
        await dbRun("UPDATE starboard_settings SET threshold = ? WHERE guild_id = ?", [num, guildId]);
        return message.reply(`✅ Starboard threshold set to **${num}** reactions.`);
    }

    if (sub === 'emoji') {
        const emoji = args[1];
        if (!emoji) return message.reply('Usage: `!starboard emoji <emoji>`');
        await dbRun("UPDATE starboard_settings SET emoji = ? WHERE guild_id = ?", [emoji, guildId]);
        return message.reply(`✅ Starboard emoji set to ${emoji}.`);
    }

    if (sub === 'selfstar') {
        const value = args[1]?.toLowerCase();
        if (!value || !['on', 'off'].includes(value)) return message.reply('Usage: `!starboard selfstar <on|off>`');
        const enabled = value === 'on' ? 1 : 0;
        await dbRun("UPDATE starboard_settings SET self_star = ? WHERE guild_id = ?", [enabled, guildId]);
        return message.reply(`✅ Self-starring is now **${value}**.`);
    }

    if (sub === 'ignore') {
        const channel = message.mentions.channels.first();
        if (!channel) return message.reply('Usage: `!starboard ignore <#channel>`');
        const settings = await getSettings(guildId);
        const ignoreChannels = JSON.parse(settings.ignore_channels || '[]');
        if (ignoreChannels.includes(channel.id)) {
            const updated = ignoreChannels.filter(c => c !== channel.id);
            await dbRun("UPDATE starboard_settings SET ignore_channels = ? WHERE guild_id = ?", [JSON.stringify(updated), guildId]);
            return message.reply(`✅ ${channel} is no longer ignored by starboard.`);
        } else {
            ignoreChannels.push(channel.id);
            await dbRun("UPDATE starboard_settings SET ignore_channels = ? WHERE guild_id = ?", [JSON.stringify(ignoreChannels), guildId]);
            return message.reply(`✅ ${channel} will now be ignored by starboard.`);
        }
    }

    return message.reply('Usage: `!starboard <settings|channel|threshold|emoji|selfstar|ignore>`');
}
