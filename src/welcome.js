import { dbRun, dbGet } from './database.js';
import { ROLES } from './config.js';

export async function handleWelcomeCommand(message, args) {
    if (!message.member.roles.cache.has(ROLES.STAFF)) {
        return message.reply('Only staff can configure welcome settings.');
    }

    const sub = args[0]?.toLowerCase();

    if (!sub) {
        return message.reply('Usage: `!welcome channel <#channel>` | `!welcome message <text>` | `!welcome autorole <@role>` | `!welcome toggle`');
    }

    const guildId = message.guild.id;

    await ensureSettings(guildId);

    if (sub === 'channel') {
        const channel = message.mentions.channels.first();
        if (!channel) return message.reply('Please mention a channel. Usage: `!welcome channel <#channel>`');
        await dbRun("UPDATE welcome_settings SET welcome_channel = ? WHERE guild_id = ?", [channel.id, guildId]);
        return message.reply({ embeds: [{ color: 0x00FF88, title: '✅ Welcome Channel Set', description: `Welcome messages will be sent to ${channel}.` }] });
    }

    if (sub === 'message') {
        const text = args.slice(1).join(' ');
        if (!text) return message.reply('Please provide a message. Supports `{user}`, `{server}`, `{count}` placeholders.\nUsage: `!welcome message <text>`');
        await dbRun("UPDATE welcome_settings SET welcome_msg = ? WHERE guild_id = ?", [text, guildId]);
        return message.reply({ embeds: [{ color: 0x00FF88, title: '✅ Welcome Message Set', description: `Message: ${text}` }] });
    }

    if (sub === 'autorole') {
        const role = message.mentions.roles.first();
        if (!role) return message.reply('Please mention a role. Usage: `!welcome autorole <@role>`');
        await dbRun("UPDATE welcome_settings SET autorole = ? WHERE guild_id = ?", [role.id, guildId]);
        return message.reply({ embeds: [{ color: 0x00FF88, title: '✅ Auto-Role Set', description: `New members will receive ${role}.` }] });
    }

    if (sub === 'toggle') {
        const settings = await dbGet("SELECT enabled FROM welcome_settings WHERE guild_id = ?", [guildId]);
        const newState = settings.enabled ? 0 : 1;
        await dbRun("UPDATE welcome_settings SET enabled = ? WHERE guild_id = ?", [newState, guildId]);
        return message.reply({ embeds: [{ color: newState ? 0x00FF88 : 0xFF4444, title: newState ? '✅ Welcome System Enabled' : '❌ Welcome System Disabled' }] });
    }

    return message.reply('Unknown subcommand. Use: `channel`, `message`, `autorole`, `toggle`');
}

export async function handleLeaveCommand(message, args) {
    if (!message.member.roles.cache.has(ROLES.STAFF)) {
        return message.reply('Only staff can configure leave settings.');
    }

    const sub = args[0]?.toLowerCase();

    if (!sub) {
        return message.reply('Usage: `!leave channel <#channel>` | `!leave message <text>`');
    }

    const guildId = message.guild.id;

    await ensureSettings(guildId);

    if (sub === 'channel') {
        const channel = message.mentions.channels.first();
        if (!channel) return message.reply('Please mention a channel. Usage: `!leave channel <#channel>`');
        await dbRun("UPDATE welcome_settings SET leave_channel = ? WHERE guild_id = ?", [channel.id, guildId]);
        return message.reply({ embeds: [{ color: 0x00FF88, title: '✅ Leave Channel Set', description: `Leave messages will be sent to ${channel}.` }] });
    }

    if (sub === 'message') {
        const text = args.slice(1).join(' ');
        if (!text) return message.reply('Please provide a message. Supports `{user}`, `{server}`, `{count}` placeholders.\nUsage: `!leave message <text>`');
        await dbRun("UPDATE welcome_settings SET leave_msg = ? WHERE guild_id = ?", [text, guildId]);
        return message.reply({ embeds: [{ color: 0x00FF88, title: '✅ Leave Message Set', description: `Message: ${text}` }] });
    }

    return message.reply('Unknown subcommand. Use: `channel`, `message`');
}

async function ensureSettings(guildId) {
    const existing = await dbGet("SELECT id FROM welcome_settings WHERE guild_id = ?", [guildId]);
    if (!existing) {
        await dbRun(
            "INSERT INTO welcome_settings (guild_id, welcome_channel, leave_channel, welcome_msg, leave_msg, autorole, enabled) VALUES (?, NULL, NULL, ?, ?, NULL, 1)",
            [guildId, 'Welcome to {server}, {user}! You are member #{count}!', 'Goodbye {user}. We now have {count} members.']
        );
    }
}

function formatMessage(template, member) {
    return template
        .replace(/\{user\}/g, `<@${member.user.id}>`)
        .replace(/\{server\}/g, member.guild.name)
        .replace(/\{count\}/g, member.guild.memberCount.toString());
}

export function setupWelcomeEvents(bot) {
    bot.on('guildMemberAdd', async (member) => {
        try {
            const settings = await dbGet("SELECT * FROM welcome_settings WHERE guild_id = ?", [member.guild.id]);
            if (!settings || !settings.enabled) return;

            if (settings.autorole) {
                try {
                    const role = member.guild.roles.cache.get(settings.autorole);
                    if (role) {
                        await member.roles.add(role);
                    }
                } catch (e) {
                    console.error('Failed to add autorole:', e.message);
                }
            }

            if (settings.welcome_channel && settings.welcome_msg) {
                const channel = member.guild.channels.cache.get(settings.welcome_channel);
                if (!channel) return;

                const description = formatMessage(settings.welcome_msg, member);
                const accountAge = Math.floor((Date.now() - member.user.createdTimestamp) / 86400000);

                const embed = {
                    color: 0x00FF88,
                    title: '👋 Welcome!',
                    description,
                    thumbnail: { url: member.user.displayAvatarURL({ dynamic: true, size: 256 }) },
                    fields: [
                        { name: 'Account Created', value: `<t:${Math.floor(member.user.createdTimestamp / 1000)}:R>`, inline: true },
                        { name: 'Member Count', value: `${member.guild.memberCount}`, inline: true }
                    ],
                    footer: { text: `ID: ${member.user.id}` },
                    timestamp: new Date().toISOString()
                };

                if (accountAge < 7) {
                    embed.fields.push({ name: '⚠️ New Account', value: `Account is only ${accountAge} day(s) old`, inline: false });
                }

                try {
                    await channel.send({ embeds: [embed] });
                } catch (e) {
                    console.error('Failed to send welcome message:', e.message);
                }
            }
        } catch (e) {
            console.error('Welcome event error:', e.message);
        }
    });

    bot.on('guildMemberRemove', async (member) => {
        try {
            const settings = await dbGet("SELECT * FROM welcome_settings WHERE guild_id = ?", [member.guild.id]);
            if (!settings || !settings.enabled) return;

            if (settings.leave_channel && settings.leave_msg) {
                const channel = member.guild.channels.cache.get(settings.leave_channel);
                if (!channel) return;

                const description = formatMessage(settings.leave_msg, member);
                const roles = member.roles.cache.filter(r => r.name !== '@everyone').map(r => r.name).join(', ') || 'None';

                const embed = {
                    color: 0xFF4444,
                    title: '👋 Goodbye!',
                    description,
                    thumbnail: { url: member.user.displayAvatarURL({ dynamic: true, size: 256 }) },
                    fields: [
                        { name: 'Roles', value: roles.substring(0, 1024), inline: false },
                        { name: 'Member Count', value: `${member.guild.memberCount}`, inline: true },
                        { name: 'Joined', value: member.joinedAt ? `<t:${Math.floor(member.joinedTimestamp / 1000)}:R>` : 'Unknown', inline: true }
                    ],
                    footer: { text: `ID: ${member.user.id}` },
                    timestamp: new Date().toISOString()
                };

                try {
                    await channel.send({ embeds: [embed] });
                } catch (e) {
                    console.error('Failed to send leave message:', e.message);
                }
            }
        } catch (e) {
            console.error('Leave event error:', e.message);
        }
    });
}
