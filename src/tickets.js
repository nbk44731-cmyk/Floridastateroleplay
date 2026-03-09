import discordpkg from 'discord.js';
const { ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle, ChannelType, PermissionFlagsBits } = discordpkg;
import { dbRun, dbGet, dbAll } from './database.js';
import { DateTime } from 'luxon';
import { ROLES } from './config.js';
import { logAction } from './modlogs.js';

export async function handleTicketPanelCommand(message, args, bot) {
    if (!message.member.roles.cache.has(ROLES.STAFF)) {
        return message.reply('Only staff can create ticket panels.');
    }

    const title = args.join(' ') || 'Support Tickets';

    const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId('ticket_create')
            .setLabel('Create Ticket')
            .setEmoji('🎫')
            .setStyle(ButtonStyle.Primary)
    );

    await message.channel.send({
        embeds: [{
            color: 0x5865F2,
            title: `🎫 ${title}`,
            description: 'Click the button below to open a support ticket.\nA staff member will assist you shortly.',
            footer: { text: 'Florida State Roleplay | Ticket System' },
            timestamp: new Date().toISOString()
        }],
        components: [row]
    });

    try { await message.delete(); } catch (e) {}
}

export async function handleTicketButtonInteraction(interaction, bot) {
    const customId = interaction.customId;

    if (customId === 'ticket_create') {
        const modal = new ModalBuilder()
            .setCustomId('ticket_modal')
            .setTitle('Create a Ticket');

        const subjectInput = new TextInputBuilder()
            .setCustomId('ticket_subject')
            .setLabel('What do you need help with?')
            .setStyle(TextInputStyle.Paragraph)
            .setPlaceholder('Describe your issue or question...')
            .setRequired(true)
            .setMaxLength(500);

        modal.addComponents(new ActionRowBuilder().addComponents(subjectInput));
        return interaction.showModal(modal);
    }

    if (customId === 'ticket_claim') {
        if (!interaction.member.roles.cache.has(ROLES.STAFF)) {
            return interaction.reply({ content: 'Only staff can claim tickets.', ephemeral: true });
        }

        const ticket = await dbGet("SELECT * FROM tickets WHERE channel_id = ? AND status = 'open'", [interaction.channel.id]);
        if (!ticket) return interaction.reply({ content: 'This ticket is no longer open.', ephemeral: true });
        if (ticket.claimed_by) return interaction.reply({ content: `Already claimed by <@${ticket.claimed_by}>.`, ephemeral: true });

        await dbRun("UPDATE tickets SET claimed_by = ? WHERE id = ?", [interaction.user.id, ticket.id]);
        await interaction.channel.send({
            embeds: [{
                color: 0x00FF88,
                title: '✅ Ticket Claimed',
                description: `<@${interaction.user.id}> will be assisting you.`,
                timestamp: new Date().toISOString()
            }]
        });
        await interaction.reply({ content: 'You claimed this ticket.', ephemeral: true });
        await logAction(bot, 'TICKET_CLAIM', ticket.user_id, interaction.user.id, 'Ticket claimed', `Ticket #${ticket.id}`);
        return;
    }

    if (customId === 'ticket_close') {
        const ticket = await dbGet("SELECT * FROM tickets WHERE channel_id = ? AND status = 'open'", [interaction.channel.id]);
        if (!ticket) return interaction.reply({ content: 'This ticket is no longer open.', ephemeral: true });

        const isStaff = interaction.member.roles.cache.has(ROLES.STAFF);
        if (isStaff) {
            return closeTicket(interaction, ticket, bot);
        } else {
            return sendCloseRequest(interaction, ticket, bot);
        }
    }

    if (customId === 'ticket_closerequest') {
        const ticket = await dbGet("SELECT * FROM tickets WHERE channel_id = ? AND status = 'open'", [interaction.channel.id]);
        if (!ticket) return interaction.reply({ content: 'This ticket is no longer open.', ephemeral: true });
        return sendCloseRequest(interaction, ticket, bot);
    }

    if (customId === 'ticket_closerequest_confirm') {
        const ticket = await dbGet("SELECT * FROM tickets WHERE channel_id = ? AND status = 'open'", [interaction.channel.id]);
        if (!ticket) return interaction.reply({ content: 'This ticket is no longer open.', ephemeral: true });

        const isStaff = interaction.member.roles.cache.has(ROLES.STAFF);
        const isOwner = interaction.user.id === ticket.user_id;
        if (!isStaff && !isOwner) {
            return interaction.reply({ content: 'Only staff or the ticket creator can confirm closure.', ephemeral: true });
        }

        return closeTicket(interaction, ticket, bot);
    }

    if (customId === 'ticket_closerequest_cancel') {
        try {
            await interaction.message.delete();
        } catch (e) {}
        return interaction.reply({ content: 'Close request cancelled.', ephemeral: true });
    }

    if (customId === 'ticket_transcript') {
        const ticket = await dbGet("SELECT * FROM tickets WHERE channel_id = ?", [interaction.channel.id]);
        if (!ticket) return interaction.reply({ content: 'No ticket found for this channel.', ephemeral: true });

        const messages = await interaction.channel.messages.fetch({ limit: 100 });
        const transcript = messages
            .reverse()
            .filter(m => !m.author.bot || m.embeds.length === 0)
            .map(m => `[${m.createdAt.toISOString()}] ${m.author.tag}: ${m.content || '[embed/attachment]'}`)
            .join('\n');

        await interaction.reply({
            content: 'Here is the ticket transcript:',
            files: [{
                attachment: Buffer.from(transcript, 'utf-8'),
                name: `transcript-ticket-${ticket.id}.txt`
            }],
            ephemeral: true
        });
        return;
    }

    if (customId === 'ticket_delete') {
        if (!interaction.member.roles.cache.has(ROLES.STAFF)) {
            return interaction.reply({ content: 'Only staff can delete ticket channels.', ephemeral: true });
        }
        await interaction.reply({ content: 'Deleting ticket channel in 3 seconds...' });
        setTimeout(async () => {
            try { await interaction.channel.delete(); } catch (e) {}
        }, 3000);
        return;
    }
}

export async function handleTicketModalSubmit(interaction, bot) {
    if (interaction.customId !== 'ticket_modal') return;

    const subject = interaction.fields.getTextInputValue('ticket_subject');
    const guild = interaction.guild;

    const existingTicket = await dbGet("SELECT * FROM tickets WHERE user_id = ? AND status = 'open'", [interaction.user.id]);
    if (existingTicket) {
        return interaction.reply({ content: `You already have an open ticket: <#${existingTicket.channel_id}>`, ephemeral: true });
    }

    let category = guild.channels.cache.find(c => c.name === 'Tickets' && c.type === ChannelType.GuildCategory);
    if (!category) {
        try {
            category = await guild.channels.create({ name: 'Tickets', type: ChannelType.GuildCategory });
        } catch (e) {
            return interaction.reply({ content: 'Failed to create ticket category. Check bot permissions.', ephemeral: true });
        }
    }

    const ticketNum = Math.floor(Math.random() * 9000) + 1000;
    const channelName = `ticket-${interaction.user.username.toLowerCase().replace(/[^a-z0-9]/g, '')}-${ticketNum}`;

    try {
        await interaction.deferReply({ ephemeral: true });

        const ticketChannel = await guild.channels.create({
            name: channelName,
            type: ChannelType.GuildText,
            parent: category.id,
            permissionOverwrites: [
                { id: guild.id, deny: [PermissionFlagsBits.ViewChannel] },
                { id: interaction.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] },
                { id: ROLES.STAFF, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] }
            ]
        });

        const timestamp = DateTime.utc().toISO();
        await dbRun(
            "INSERT INTO tickets (user_id, channel_id, subject, status, created_at) VALUES (?, ?, ?, 'open', ?)",
            [interaction.user.id, ticketChannel.id, subject, timestamp]
        );

        const actionRow = new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId('ticket_claim').setLabel('Claim').setEmoji('🙋').setStyle(ButtonStyle.Success),
            new ButtonBuilder().setCustomId('ticket_close').setLabel('Close').setEmoji('🔒').setStyle(ButtonStyle.Danger),
            new ButtonBuilder().setCustomId('ticket_closerequest').setLabel('Request Close').setEmoji('📩').setStyle(ButtonStyle.Secondary),
            new ButtonBuilder().setCustomId('ticket_transcript').setLabel('Transcript').setEmoji('📄').setStyle(ButtonStyle.Secondary)
        );

        await ticketChannel.send({
            content: `<@&${ROLES.STAFF}> — <@${interaction.user.id}>`,
            embeds: [{
                color: 0x5865F2,
                title: '🎫 Ticket Opened',
                description: `Welcome <@${interaction.user.id}>!\nA staff member will be with you shortly.\n\nPlease describe your issue below while you wait.`,
                fields: [
                    { name: 'Subject', value: subject, inline: false },
                    { name: 'Opened By', value: `<@${interaction.user.id}>`, inline: true },
                    { name: 'Status', value: '🟢 Open', inline: true },
                    { name: 'Claimed By', value: 'Unclaimed', inline: true }
                ],
                footer: { text: `Ticket #${ticketNum} | Florida State Roleplay` },
                timestamp: new Date().toISOString()
            }],
            components: [actionRow]
        });

        await logAction(bot, 'TICKET_OPEN', interaction.user.id, interaction.user.id, 'Ticket opened', `Subject: ${subject}\nChannel: ${channelName}`);
        await interaction.editReply({ content: `Your ticket has been created: ${ticketChannel}` });
    } catch (e) {
        console.error('Failed to create ticket:', e);
        if (interaction.deferred) {
            await interaction.editReply({ content: 'Failed to create ticket. Check bot permissions.' });
        } else {
            await interaction.reply({ content: 'Failed to create ticket. Check bot permissions.', ephemeral: true });
        }
    }
}

async function sendCloseRequest(interaction, ticket, bot) {
    const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('ticket_closerequest_confirm').setLabel('Confirm Close').setStyle(ButtonStyle.Danger),
        new ButtonBuilder().setCustomId('ticket_closerequest_cancel').setLabel('Cancel').setStyle(ButtonStyle.Secondary)
    );

    await interaction.reply({
        embeds: [{
            color: 0xFFAA00,
            title: '📩 Close Request',
            description: `<@${interaction.user.id}> has requested to close this ticket.\nA staff member or the ticket creator can confirm or cancel.`,
            timestamp: new Date().toISOString()
        }],
        components: [row]
    });
}

async function closeTicket(interaction, ticket, bot) {
    const timestamp = DateTime.utc().toISO();
    await dbRun("UPDATE tickets SET status = 'closed', closed_at = ? WHERE id = ?", [timestamp, ticket.id]);

    const closeRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('ticket_transcript').setLabel('Save Transcript').setEmoji('📄').setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId('ticket_delete').setLabel('Delete Channel').setEmoji('🗑️').setStyle(ButtonStyle.Danger)
    );

    await interaction.reply({
        embeds: [{
            color: 0xFF4444,
            title: '🔒 Ticket Closed',
            description: `Closed by <@${interaction.user.id}>`,
            fields: [
                { name: 'Ticket ID', value: `#${ticket.id}`, inline: true },
                { name: 'Opened By', value: `<@${ticket.user_id}>`, inline: true },
                { name: 'Subject', value: ticket.subject, inline: true }
            ],
            footer: { text: 'Save the transcript before deleting the channel' },
            timestamp: new Date().toISOString()
        }],
        components: [closeRow]
    });

    try {
        await interaction.channel.permissionOverwrites.edit(ticket.user_id, {
            SendMessages: false
        });
    } catch (e) {}

    await logAction(bot, 'TICKET_CLOSE', ticket.user_id, interaction.user.id, 'Ticket closed', `Ticket #${ticket.id} — ${ticket.subject}`);
}

export async function handleTicketCommand(message, args, bot) {
    return handleTicketPanelCommand(message, args, bot);
}

export async function handleClaimCommand(message, bot) {
    const ticket = await dbGet("SELECT * FROM tickets WHERE channel_id = ? AND status = 'open'", [message.channel.id]);
    if (!ticket) return message.reply('This is not an open ticket channel.');
    if (!message.member.roles.cache.has(ROLES.STAFF)) return message.reply('Only staff can claim tickets.');
    if (ticket.claimed_by) return message.reply(`Already claimed by <@${ticket.claimed_by}>.`);

    await dbRun("UPDATE tickets SET claimed_by = ? WHERE id = ?", [message.author.id, ticket.id]);
    await message.channel.send({
        embeds: [{
            color: 0x00FF88,
            title: '✅ Ticket Claimed',
            description: `<@${message.author.id}> will be assisting you.`,
            timestamp: new Date().toISOString()
        }]
    });
    await logAction(bot, 'TICKET_CLAIM', ticket.user_id, message.author.id, 'Ticket claimed', `Ticket #${ticket.id}`);
}

export async function handleCloseCommand(message, bot) {
    const ticket = await dbGet("SELECT * FROM tickets WHERE channel_id = ? AND status = 'open'", [message.channel.id]);
    if (!ticket) return message.reply('This is not an open ticket channel.');

    const isStaff = message.member.roles.cache.has(ROLES.STAFF);
    const isOwner = message.author.id === ticket.user_id;
    if (!isStaff && !isOwner) return message.reply('Only staff or the ticket creator can close this ticket.');

    const timestamp = DateTime.utc().toISO();
    await dbRun("UPDATE tickets SET status = 'closed', closed_at = ? WHERE id = ?", [timestamp, ticket.id]);

    const closeRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('ticket_transcript').setLabel('Save Transcript').setEmoji('📄').setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId('ticket_delete').setLabel('Delete Channel').setEmoji('🗑️').setStyle(ButtonStyle.Danger)
    );

    await message.channel.send({
        embeds: [{
            color: 0xFF4444,
            title: '🔒 Ticket Closed',
            description: `Closed by <@${message.author.id}>`,
            fields: [
                { name: 'Ticket ID', value: `#${ticket.id}`, inline: true },
                { name: 'Opened By', value: `<@${ticket.user_id}>`, inline: true },
                { name: 'Subject', value: ticket.subject, inline: true }
            ],
            footer: { text: 'Save the transcript before deleting the channel' },
            timestamp: new Date().toISOString()
        }],
        components: [closeRow]
    });

    try {
        await message.channel.permissionOverwrites.edit(ticket.user_id, { SendMessages: false });
    } catch (e) {}

    await logAction(bot, 'TICKET_CLOSE', ticket.user_id, message.author.id, 'Ticket closed', `Ticket #${ticket.id} — ${ticket.subject}`);
}

export async function handleCloseRequestCommand(message, bot) {
    const ticket = await dbGet("SELECT * FROM tickets WHERE channel_id = ? AND status = 'open'", [message.channel.id]);
    if (!ticket) return message.reply('This is not an open ticket channel.');

    const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('ticket_closerequest_confirm').setLabel('Confirm Close').setStyle(ButtonStyle.Danger),
        new ButtonBuilder().setCustomId('ticket_closerequest_cancel').setLabel('Cancel').setStyle(ButtonStyle.Secondary)
    );

    await message.channel.send({
        embeds: [{
            color: 0xFFAA00,
            title: '📩 Close Request',
            description: `<@${message.author.id}> has requested to close this ticket.\nA staff member or the ticket creator can confirm or cancel.`,
            timestamp: new Date().toISOString()
        }],
        components: [row]
    });
}
