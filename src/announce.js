import discordpkg from 'discord.js';
const { EmbedBuilder } = discordpkg;
import { ROLES } from './config.js';

function isStaff(member) {
    return member.roles.cache.has(ROLES.STAFF) || member.permissions.has('Administrator');
}

export async function handleAnnounceCommand(message, args) {
    if (!isStaff(message.member)) {
        return message.reply('❌ You need staff permissions to use this command.');
    }

    const channelMention = args[0];
    if (!channelMention) {
        return message.reply('❌ Usage: `!announce <#channel> <message>`');
    }

    const channel = message.mentions.channels.first();
    if (!channel) {
        return message.reply('❌ Please mention a valid channel.');
    }

    const text = args.slice(1).join(' ');
    if (!text) {
        return message.reply('❌ Please provide a message to announce.');
    }

    const embed = new EmbedBuilder()
        .setTitle('📢 Announcement')
        .setDescription(text)
        .setColor(0x5865F2)
        .setFooter({ text: `Announced by ${message.author.tag}`, iconURL: message.author.displayAvatarURL() })
        .setTimestamp();

    if (message.guild.iconURL()) {
        embed.setThumbnail(message.guild.iconURL({ dynamic: true }));
    }

    try {
        await channel.send({ embeds: [embed] });
        await message.reply(`✅ Announcement sent to ${channel}.`);
    } catch (err) {
        await message.reply('❌ Failed to send announcement. Check bot permissions in that channel.');
    }
}

export async function handleAnnounceDMCommand(message, args) {
    if (!isStaff(message.member)) {
        return message.reply('❌ You need staff permissions to use this command.');
    }

    const roleMention = args[0];
    if (!roleMention) {
        return message.reply('❌ Usage: `!announcedm <@role> <message>`');
    }

    const role = message.mentions.roles.first();
    if (!role) {
        return message.reply('❌ Please mention a valid role.');
    }

    const text = args.slice(1).join(' ');
    if (!text) {
        return message.reply('❌ Please provide a message to send.');
    }

    const embed = new EmbedBuilder()
        .setTitle(`📢 Message from ${message.guild.name}`)
        .setDescription(text)
        .setColor(0x5865F2)
        .setFooter({ text: `Sent by ${message.author.tag}` })
        .setTimestamp();

    if (message.guild.iconURL()) {
        embed.setThumbnail(message.guild.iconURL({ dynamic: true }));
    }

    const members = role.members;
    let sent = 0;
    let failed = 0;

    const status = await message.reply(`📨 Sending DMs to ${members.size} members with the **${role.name}** role...`);

    for (const [, member] of members) {
        try {
            await member.send({ embeds: [embed] });
            sent++;
        } catch {
            failed++;
        }
    }

    await status.edit(`✅ DM announcement complete. Sent: **${sent}** | Failed: **${failed}**`);
}

export async function handleEmbedBuilderCommand(message) {
    if (!isStaff(message.member)) {
        return message.reply('❌ You need staff permissions to use this command.');
    }

    const filter = m => m.author.id === message.author.id;
    const timeout = 60000;

    const ask = async (question) => {
        await message.channel.send(question);
        try {
            const collected = await message.channel.awaitMessages({ filter, max: 1, time: timeout, errors: ['time'] });
            const response = collected.first().content;
            if (response.toLowerCase() === 'skip') return null;
            if (response.toLowerCase() === 'cancel') return 'CANCEL';
            return response;
        } catch {
            return 'TIMEOUT';
        }
    };

    await message.reply('🔨 **Interactive Embed Builder** — Answer each prompt below. Type `skip` to skip a field or `cancel` to abort. You have 60s per step.');

    const title = await ask('📝 **What should the embed title be?**');
    if (title === 'CANCEL') return message.channel.send('❌ Embed builder cancelled.');
    if (title === 'TIMEOUT') return message.channel.send('⏰ Timed out. Embed builder cancelled.');

    const description = await ask('📄 **What should the embed description be?**');
    if (description === 'CANCEL') return message.channel.send('❌ Embed builder cancelled.');
    if (description === 'TIMEOUT') return message.channel.send('⏰ Timed out. Embed builder cancelled.');

    if (!title && !description) {
        return message.channel.send('❌ You must provide at least a title or description.');
    }

    const colorInput = await ask('🎨 **What color? (hex like #FF0000, or name like red/blue/green, or skip)**');
    if (colorInput === 'CANCEL') return message.channel.send('❌ Embed builder cancelled.');
    if (colorInput === 'TIMEOUT') return message.channel.send('⏰ Timed out. Embed builder cancelled.');

    const footer = await ask('🦶 **Footer text? (or skip)**');
    if (footer === 'CANCEL') return message.channel.send('❌ Embed builder cancelled.');
    if (footer === 'TIMEOUT') return message.channel.send('⏰ Timed out. Embed builder cancelled.');

    const thumbnail = await ask('🖼️ **Thumbnail URL? (or skip)**');
    if (thumbnail === 'CANCEL') return message.channel.send('❌ Embed builder cancelled.');
    if (thumbnail === 'TIMEOUT') return message.channel.send('⏰ Timed out. Embed builder cancelled.');

    const image = await ask('📷 **Image URL? (or skip)**');
    if (image === 'CANCEL') return message.channel.send('❌ Embed builder cancelled.');
    if (image === 'TIMEOUT') return message.channel.send('⏰ Timed out. Embed builder cancelled.');

    const fieldsInput = await ask('📋 **Fields? Format: `name1 | value1 | inline ;; name2 | value2 | inline` (or skip)**');
    if (fieldsInput === 'CANCEL') return message.channel.send('❌ Embed builder cancelled.');
    if (fieldsInput === 'TIMEOUT') return message.channel.send('⏰ Timed out. Embed builder cancelled.');

    const channelInput = await ask('📤 **Which channel to send to? (mention a channel like #general, or skip to send here)**');
    if (channelInput === 'CANCEL') return message.channel.send('❌ Embed builder cancelled.');
    if (channelInput === 'TIMEOUT') return message.channel.send('⏰ Timed out. Embed builder cancelled.');

    const embed = new EmbedBuilder().setTimestamp();

    if (title) embed.setTitle(title);
    if (description) embed.setDescription(description);

    if (colorInput) {
        const colorMap = { red: 0xFF0000, blue: 0x0000FF, green: 0x00FF00, yellow: 0xFFFF00, orange: 0xFF8C00, purple: 0x800080, pink: 0xFF69B4, white: 0xFFFFFF, black: 0x000000 };
        const mapped = colorMap[colorInput.toLowerCase()];
        if (mapped !== undefined) {
            embed.setColor(mapped);
        } else if (colorInput.startsWith('#')) {
            try { embed.setColor(parseInt(colorInput.replace('#', ''), 16)); } catch { embed.setColor(0x5865F2); }
        } else {
            embed.setColor(0x5865F2);
        }
    } else {
        embed.setColor(0x5865F2);
    }

    if (footer) embed.setFooter({ text: footer });
    if (thumbnail) { try { embed.setThumbnail(thumbnail); } catch {} }
    if (image) { try { embed.setImage(image); } catch {} }

    if (fieldsInput) {
        const fieldParts = fieldsInput.split(';;').map(f => f.trim());
        for (const part of fieldParts) {
            const segments = part.split('|').map(s => s.trim());
            if (segments.length >= 2) {
                const fieldName = segments[0] || 'Field';
                const fieldValue = segments[1] || 'Value';
                const inline = segments[2] ? segments[2].toLowerCase() === 'true' : false;
                embed.addFields({ name: fieldName, value: fieldValue, inline });
            }
        }
    }

    let targetChannel = message.channel;
    if (channelInput) {
        const mentioned = channelInput.match(/<#(\d+)>/);
        if (mentioned) {
            const ch = message.guild.channels.cache.get(mentioned[1]);
            if (ch) targetChannel = ch;
        }
    }

    try {
        await targetChannel.send({ embeds: [embed] });
        if (targetChannel.id !== message.channel.id) {
            await message.channel.send(`✅ Embed sent to ${targetChannel}.`);
        }
    } catch (err) {
        await message.channel.send('❌ Failed to send embed. Check bot permissions.');
    }
}

export async function handleEditMsgCommand(message, args) {
    if (!isStaff(message.member)) {
        return message.reply('❌ You need staff permissions to use this command.');
    }

    if (args.length < 3) {
        return message.reply('❌ Usage: `!editmsg <channel_id> <message_id> <new text>`');
    }

    const channelId = args[0];
    const messageId = args[1];
    const newText = args.slice(2).join(' ');

    try {
        const channel = await message.guild.channels.fetch(channelId);
        if (!channel) return message.reply('❌ Channel not found.');

        const msg = await channel.messages.fetch(messageId);
        if (!msg) return message.reply('❌ Message not found.');

        if (msg.author.id !== message.client.user.id) {
            return message.reply('❌ I can only edit my own messages.');
        }

        if (msg.embeds.length > 0) {
            const existingEmbed = EmbedBuilder.from(msg.embeds[0]);
            existingEmbed.setDescription(newText);
            await msg.edit({ embeds: [existingEmbed] });
        } else {
            await msg.edit(newText);
        }

        await message.reply('✅ Message edited successfully.');
    } catch (err) {
        await message.reply('❌ Failed to edit message. Check the channel and message IDs.');
    }
}

export async function handleRulesCommand(message, args) {
    if (!isStaff(message.member)) {
        return message.reply('❌ You need staff permissions to use this command.');
    }

    const rulesEmbed = new EmbedBuilder()
        .setTitle('📜 Server Rules')
        .setDescription('Please read and follow all rules to keep this community safe and enjoyable.')
        .setColor(0x5865F2)
        .addFields(
            { name: '1️⃣ Be Respectful', value: 'Treat all members with respect. No harassment, hate speech, or discrimination.', inline: false },
            { name: '2️⃣ No Spamming', value: 'Do not spam messages, emojis, or mentions in any channel.', inline: false },
            { name: '3️⃣ No NSFW Content', value: 'Keep all content appropriate. No NSFW or explicit material.', inline: false },
            { name: '4️⃣ Follow Discord TOS', value: 'All members must follow the Discord Terms of Service.', inline: false },
            { name: '5️⃣ Listen to Staff', value: 'Staff decisions are final. If you have concerns, open a ticket.', inline: false },
            { name: '6️⃣ No Advertising', value: 'Do not advertise other servers, social media, or services without permission.', inline: false },
            { name: '7️⃣ Use Channels Properly', value: 'Keep discussions in the appropriate channels.', inline: false },
            { name: '8️⃣ No Alt Accounts', value: 'Using alternate accounts to evade bans or punishments is not allowed.', inline: false }
        )
        .setFooter({ text: message.guild.name, iconURL: message.guild.iconURL({ dynamic: true }) || undefined })
        .setTimestamp();

    const channel = message.mentions.channels.first() || message.channel;

    try {
        await channel.send({ embeds: [rulesEmbed] });
        if (channel.id !== message.channel.id) {
            await message.reply(`✅ Rules posted in ${channel}.`);
        }
    } catch (err) {
        await message.reply('❌ Failed to post rules. Check bot permissions.');
    }
}
