import discordpkg from 'discord.js';
const { EmbedBuilder, PermissionsBitField, ChannelType } = discordpkg;
import { ROLES } from './config.js';

const deletedMessages = new Map();
const editedMessages = new Map();

const startTime = Date.now();

function isStaff(member) {
    return member.roles.cache.has(ROLES.STAFF) || member.permissions.has(PermissionsBitField.Flags.Administrator);
}

function formatDuration(ms) {
    const seconds = Math.floor(ms / 1000) % 60;
    const minutes = Math.floor(ms / 60000) % 60;
    const hours = Math.floor(ms / 3600000) % 24;
    const days = Math.floor(ms / 86400000);
    const parts = [];
    if (days > 0) parts.push(`${days}d`);
    if (hours > 0) parts.push(`${hours}h`);
    if (minutes > 0) parts.push(`${minutes}m`);
    if (seconds > 0) parts.push(`${seconds}s`);
    return parts.join(' ') || '0s';
}

function formatDate(date) {
    return `<t:${Math.floor(date.getTime() / 1000)}:F> (<t:${Math.floor(date.getTime() / 1000)}:R>)`;
}

export function setupSnipeListeners(client) {
    client.on('messageDelete', (message) => {
        if (message.partial || message.author?.bot) return;
        deletedMessages.set(message.channel.id, {
            content: message.content,
            author: message.author,
            attachments: message.attachments.first()?.url || null,
            timestamp: Date.now()
        });
        setTimeout(() => {
            const entry = deletedMessages.get(message.channel.id);
            if (entry && entry.timestamp <= Date.now() - 60000) {
                deletedMessages.delete(message.channel.id);
            }
        }, 60000);
    });

    client.on('messageUpdate', (oldMessage, newMessage) => {
        if (oldMessage.partial || oldMessage.author?.bot) return;
        editedMessages.set(oldMessage.channel.id, {
            oldContent: oldMessage.content,
            newContent: newMessage.content,
            author: oldMessage.author,
            timestamp: Date.now()
        });
        setTimeout(() => {
            const entry = editedMessages.get(oldMessage.channel.id);
            if (entry && entry.timestamp <= Date.now() - 60000) {
                editedMessages.delete(oldMessage.channel.id);
            }
        }, 60000);
    });
}

async function handleUserInfo(message, args) {
    const user = message.mentions.users.first() || message.author;
    const member = await message.guild.members.fetch(user.id).catch(() => null);

    const embed = new EmbedBuilder()
        .setTitle(`User Info — ${user.tag}`)
        .setThumbnail(user.displayAvatarURL({ dynamic: true, size: 256 }))
        .setColor(member?.displayHexColor || '#5865F2')
        .addFields(
            { name: '🆔 User ID', value: user.id, inline: true },
            { name: '🏷️ Username', value: user.tag, inline: true },
            { name: '📅 Account Created', value: formatDate(user.createdAt), inline: false },
        );

    if (member) {
        embed.addFields(
            { name: '📥 Joined Server', value: formatDate(member.joinedAt), inline: false },
            { name: `🎭 Roles [${member.roles.cache.size - 1}]`, value: member.roles.cache.filter(r => r.id !== message.guild.id).map(r => `${r}`).join(', ') || 'None', inline: false },
        );
        if (member.nickname) {
            embed.addFields({ name: '📝 Nickname', value: member.nickname, inline: true });
        }
        if (member.premiumSince) {
            embed.addFields({ name: '🚀 Boosting Since', value: formatDate(member.premiumSince), inline: true });
        }
    }

    embed.setFooter({ text: `Requested by ${message.author.tag}` }).setTimestamp();
    return message.channel.send({ embeds: [embed] });
}

async function handleServerInfo(message) {
    const guild = message.guild;
    await guild.members.fetch();

    const textChannels = guild.channels.cache.filter(c => c.type === ChannelType.GuildText).size;
    const voiceChannels = guild.channels.cache.filter(c => c.type === ChannelType.GuildVoice).size;
    const categories = guild.channels.cache.filter(c => c.type === ChannelType.GuildCategory).size;
    const totalMembers = guild.memberCount;
    const humans = guild.members.cache.filter(m => !m.user.bot).size;
    const bots = guild.members.cache.filter(m => m.user.bot).size;
    const online = guild.members.cache.filter(m => m.presence?.status === 'online').size;
    const roles = guild.roles.cache.size - 1;

    const boostLevel = guild.premiumTier;
    const boostCount = guild.premiumSubscriptionCount || 0;

    const embed = new EmbedBuilder()
        .setTitle(`${guild.name} — Server Info`)
        .setThumbnail(guild.iconURL({ dynamic: true, size: 256 }))
        .setColor('#5865F2')
        .addFields(
            { name: '🆔 Server ID', value: guild.id, inline: true },
            { name: '👑 Owner', value: `<@${guild.ownerId}>`, inline: true },
            { name: '📅 Created', value: formatDate(guild.createdAt), inline: false },
            { name: `👥 Members [${totalMembers}]`, value: `Humans: ${humans}\nBots: ${bots}\nOnline: ${online}`, inline: true },
            { name: `💬 Channels [${textChannels + voiceChannels}]`, value: `Text: ${textChannels}\nVoice: ${voiceChannels}\nCategories: ${categories}`, inline: true },
            { name: `🎭 Roles`, value: `${roles}`, inline: true },
            { name: '🚀 Boost Status', value: `Level: ${boostLevel}\nBoosts: ${boostCount}`, inline: true },
        );

    if (guild.description) {
        embed.setDescription(guild.description);
    }

    embed.setFooter({ text: `Requested by ${message.author.tag}` }).setTimestamp();
    return message.channel.send({ embeds: [embed] });
}

async function handleAvatar(message, args) {
    const user = message.mentions.users.first() || message.author;
    const embed = new EmbedBuilder()
        .setTitle(`${user.tag}'s Avatar`)
        .setImage(user.displayAvatarURL({ dynamic: true, size: 4096 }))
        .setColor('#5865F2')
        .setFooter({ text: `Requested by ${message.author.tag}` })
        .setTimestamp();
    return message.channel.send({ embeds: [embed] });
}

async function handleBanner(message, args) {
    const user = message.mentions.users.first() || message.author;
    const fetched = await user.fetch(true);
    const bannerURL = fetched.bannerURL({ dynamic: true, size: 4096 });

    if (!bannerURL) {
        return message.reply('That user does not have a banner.');
    }

    const embed = new EmbedBuilder()
        .setTitle(`${user.tag}'s Banner`)
        .setImage(bannerURL)
        .setColor('#5865F2')
        .setFooter({ text: `Requested by ${message.author.tag}` })
        .setTimestamp();
    return message.channel.send({ embeds: [embed] });
}

async function handleRoleInfo(message, args) {
    const role = message.mentions.roles.first();
    if (!role) return message.reply('Please mention a role. Usage: `!roleinfo <@role>`');

    const embed = new EmbedBuilder()
        .setTitle(`Role Info — ${role.name}`)
        .setColor(role.hexColor || '#5865F2')
        .addFields(
            { name: '🆔 Role ID', value: role.id, inline: true },
            { name: '🎨 Color', value: role.hexColor, inline: true },
            { name: '📊 Position', value: `${role.position}`, inline: true },
            { name: '👥 Members', value: `${role.members.size}`, inline: true },
            { name: '📌 Mentionable', value: role.mentionable ? 'Yes' : 'No', inline: true },
            { name: '🔝 Hoisted', value: role.hoist ? 'Yes' : 'No', inline: true },
            { name: '📅 Created', value: formatDate(role.createdAt), inline: false },
        )
        .setFooter({ text: `Requested by ${message.author.tag}` })
        .setTimestamp();
    return message.channel.send({ embeds: [embed] });
}

async function handlePurge(message, args) {
    if (!isStaff(message.member)) return message.reply('You do not have permission to use this command.');
    const amount = parseInt(args[0]);
    if (!amount || amount < 1 || amount > 100) return message.reply('Please specify a number between 1 and 100.');

    const deleted = await message.channel.bulkDelete(amount + 1, true);
    const msg = await message.channel.send(`🗑️ Deleted **${deleted.size - 1}** messages.`);
    setTimeout(() => msg.delete().catch(() => {}), 3000);
}

async function handleLock(message, args) {
    if (!isStaff(message.member)) return message.reply('You do not have permission to use this command.');
    const channel = message.mentions.channels.first() || message.channel;

    await channel.permissionOverwrites.edit(message.guild.id, {
        SendMessages: false
    });

    const embed = new EmbedBuilder()
        .setTitle('🔒 Channel Locked')
        .setDescription(`${channel} has been locked by ${message.author}.`)
        .setColor('#ED4245')
        .setTimestamp();
    return channel.send({ embeds: [embed] });
}

async function handleUnlock(message, args) {
    if (!isStaff(message.member)) return message.reply('You do not have permission to use this command.');
    const channel = message.mentions.channels.first() || message.channel;

    await channel.permissionOverwrites.edit(message.guild.id, {
        SendMessages: null
    });

    const embed = new EmbedBuilder()
        .setTitle('🔓 Channel Unlocked')
        .setDescription(`${channel} has been unlocked by ${message.author}.`)
        .setColor('#57F287')
        .setTimestamp();
    return channel.send({ embeds: [embed] });
}

async function handleSlowmode(message, args) {
    if (!isStaff(message.member)) return message.reply('You do not have permission to use this command.');
    const seconds = parseInt(args[0]);
    if (isNaN(seconds) || seconds < 0 || seconds > 21600) return message.reply('Please specify seconds between 0 and 21600.');

    await message.channel.setRateLimitPerUser(seconds);
    return message.reply(`⏱️ Slowmode set to **${seconds}** seconds.`);
}

async function handleNick(message, args) {
    if (!isStaff(message.member)) return message.reply('You do not have permission to use this command.');
    const member = message.mentions.members.first();
    if (!member) return message.reply('Please mention a user. Usage: `!nick <@user> <nickname>` or `!nick <@user> reset`');

    const name = args.slice(1).join(' ');
    if (!name) return message.reply('Please provide a nickname or "reset".');

    if (name.toLowerCase() === 'reset') {
        await member.setNickname(null).catch(() => {
            return message.reply('I cannot change that user\'s nickname.');
        });
        return message.reply(`✅ Reset **${member.user.tag}**'s nickname.`);
    }

    await member.setNickname(name).catch(() => {
        return message.reply('I cannot change that user\'s nickname.');
    });
    return message.reply(`✅ Changed **${member.user.tag}**'s nickname to **${name}**.`);
}

async function handleRoleCommand(message, args) {
    if (!isStaff(message.member)) return message.reply('You do not have permission to use this command.');
    const action = args[0]?.toLowerCase();
    if (!action || !['give', 'take'].includes(action)) {
        return message.reply('Usage: `!role give <@user> <@role>` or `!role take <@user> <@role>`');
    }

    const member = message.mentions.members.first();
    if (!member) return message.reply('Please mention a user.');

    const role = message.mentions.roles.first();
    if (!role) return message.reply('Please mention a role.');

    if (role.position >= message.guild.members.me.roles.highest.position) {
        return message.reply('I cannot manage that role as it is higher than or equal to my highest role.');
    }

    if (role.position >= message.member.roles.highest.position) {
        return message.reply('You cannot manage a role higher than or equal to your highest role.');
    }

    try {
        if (action === 'give') {
            await member.roles.add(role);
            const embed = new EmbedBuilder()
                .setTitle('✅ Role Added')
                .setDescription(`Added ${role} to ${member}.`)
                .setColor('#57F287')
                .setFooter({ text: `By ${message.author.tag}` })
                .setTimestamp();
            return message.channel.send({ embeds: [embed] });
        } else {
            await member.roles.remove(role);
            const embed = new EmbedBuilder()
                .setTitle('✅ Role Removed')
                .setDescription(`Removed ${role} from ${member}.`)
                .setColor('#ED4245')
                .setFooter({ text: `By ${message.author.tag}` })
                .setTimestamp();
            return message.channel.send({ embeds: [embed] });
        }
    } catch (err) {
        return message.reply('Failed to modify the role. Check my permissions.');
    }
}

async function handleLockdownCommand(message, args) {
    if (!isStaff(message.member)) return message.reply('You do not have permission to use this command.');
    const action = args[0]?.toLowerCase();
    if (!action || !['start', 'end'].includes(action)) {
        return message.reply('Usage: `!lockdown start [reason]` or `!lockdown end`');
    }

    const reason = args.slice(1).join(' ') || 'No reason provided';
    const textChannels = message.guild.channels.cache.filter(c => c.type === ChannelType.GuildText);

    if (action === 'start') {
        const embed = new EmbedBuilder()
            .setTitle('🔒 Server Lockdown Started')
            .setDescription(`All text channels are being locked.\n**Reason:** ${reason}`)
            .setColor('#ED4245')
            .setFooter({ text: `By ${message.author.tag}` })
            .setTimestamp();
        await message.channel.send({ embeds: [embed] });

        let locked = 0;
        for (const [, channel] of textChannels) {
            try {
                await channel.permissionOverwrites.edit(message.guild.id, { SendMessages: false });
                locked++;
            } catch (err) {}
        }

        return message.channel.send(`🔒 Lockdown complete. Locked **${locked}** channels.`);
    } else {
        const embed = new EmbedBuilder()
            .setTitle('🔓 Server Lockdown Ended')
            .setDescription('All text channels are being unlocked.')
            .setColor('#57F287')
            .setFooter({ text: `By ${message.author.tag}` })
            .setTimestamp();
        await message.channel.send({ embeds: [embed] });

        let unlocked = 0;
        for (const [, channel] of textChannels) {
            try {
                await channel.permissionOverwrites.edit(message.guild.id, { SendMessages: null });
                unlocked++;
            } catch (err) {}
        }

        return message.channel.send(`🔓 Lockdown ended. Unlocked **${unlocked}** channels.`);
    }
}

async function handleSnipe(message) {
    const entry = deletedMessages.get(message.channel.id);
    if (!entry) return message.reply('There is nothing to snipe!');

    const embed = new EmbedBuilder()
        .setAuthor({ name: entry.author.tag, iconURL: entry.author.displayAvatarURL({ dynamic: true }) })
        .setDescription(entry.content || '*No text content*')
        .setColor('#FEE75C')
        .setFooter({ text: 'Deleted' })
        .setTimestamp(entry.timestamp);

    if (entry.attachments) {
        embed.setImage(entry.attachments);
    }

    return message.channel.send({ embeds: [embed] });
}

async function handleEditSnipe(message) {
    const entry = editedMessages.get(message.channel.id);
    if (!entry) return message.reply('There is nothing to editsnipe!');

    const embed = new EmbedBuilder()
        .setAuthor({ name: entry.author.tag, iconURL: entry.author.displayAvatarURL({ dynamic: true }) })
        .addFields(
            { name: 'Before', value: entry.oldContent || '*No content*' },
            { name: 'After', value: entry.newContent || '*No content*' }
        )
        .setColor('#FEE75C')
        .setFooter({ text: 'Edited' })
        .setTimestamp(entry.timestamp);

    return message.channel.send({ embeds: [embed] });
}

async function handleWhois(message, args) {
    return handleUserInfo(message, args);
}

async function handleMemberCount(message) {
    const guild = message.guild;
    const totalMembers = guild.memberCount;
    const humans = guild.members.cache.filter(m => !m.user.bot).size;
    const bots = guild.members.cache.filter(m => m.user.bot).size;

    const embed = new EmbedBuilder()
        .setTitle(`${guild.name} — Member Count`)
        .setColor('#5865F2')
        .addFields(
            { name: '👥 Total', value: `${totalMembers}`, inline: true },
            { name: '🧑 Humans', value: `${humans}`, inline: true },
            { name: '🤖 Bots', value: `${bots}`, inline: true },
        )
        .setTimestamp();
    return message.channel.send({ embeds: [embed] });
}

async function handlePing(message, client) {
    const sent = await message.reply('🏓 Pinging...');
    const latency = sent.createdTimestamp - message.createdTimestamp;
    const apiLatency = Math.round(client.ws.ping);

    const embed = new EmbedBuilder()
        .setTitle('🏓 Pong!')
        .setColor('#5865F2')
        .addFields(
            { name: 'Bot Latency', value: `${latency}ms`, inline: true },
            { name: 'API Latency', value: `${apiLatency}ms`, inline: true },
        )
        .setTimestamp();
    return sent.edit({ content: null, embeds: [embed] });
}

async function handleUptime(message) {
    const uptime = Date.now() - startTime;
    const embed = new EmbedBuilder()
        .setTitle('⏱️ Bot Uptime')
        .setDescription(`**${formatDuration(uptime)}**`)
        .setColor('#5865F2')
        .setTimestamp();
    return message.channel.send({ embeds: [embed] });
}

async function handleSay(message, args) {
    if (!isStaff(message.member)) return message.reply('You do not have permission to use this command.');
    const text = args.join(' ');
    if (!text) return message.reply('Please provide a message. Usage: `!say <text>`');
    await message.delete().catch(() => {});
    return message.channel.send(text);
}

async function handleEmbed(message, args) {
    if (!isStaff(message.member)) return message.reply('You do not have permission to use this command.');
    const json = args.join(' ');
    if (!json) return message.reply('Please provide embed JSON. Usage: `!embed <json>`');

    try {
        const data = JSON.parse(json);
        const embed = new EmbedBuilder(data);
        await message.delete().catch(() => {});
        return message.channel.send({ embeds: [embed] });
    } catch (err) {
        return message.reply('Invalid JSON. Please provide valid embed JSON.');
    }
}

export { handleRoleCommand, handleLockdownCommand };
export const handleNickCommand = handleNick;

export async function handleUtilityCommand(command, message, args, client) {
    switch (command) {
        case 'userinfo':
            return handleUserInfo(message, args);
        case 'serverinfo':
            return handleServerInfo(message);
        case 'avatar':
            return handleAvatar(message, args);
        case 'banner':
            return handleBanner(message, args);
        case 'roleinfo':
            return handleRoleInfo(message, args);
        case 'purge':
            return handlePurge(message, args);
        case 'lock':
            return handleLock(message, args);
        case 'unlock':
            return handleUnlock(message, args);
        case 'slowmode':
            return handleSlowmode(message, args);
        case 'nick':
            return handleNick(message, args);
        case 'role':
            return handleRoleCommand(message, args);
        case 'lockdown':
            return handleLockdownCommand(message, args);
        case 'snipe':
            return handleSnipe(message);
        case 'editsnipe':
            return handleEditSnipe(message);
        case 'whois':
            return handleWhois(message, args);
        case 'membercount':
            return handleMemberCount(message);
        case 'ping':
            return handlePing(message, client);
        case 'uptime':
            return handleUptime(message);
        case 'say':
            return handleSay(message, args);
        case 'embed':
            return handleEmbed(message, args);
        default:
            return null;
    }
}
