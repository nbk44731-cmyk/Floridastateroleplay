import { dbRun, dbGet, dbAll } from './database.js';
import { DateTime } from 'luxon';
import { ROLES } from './config.js';
import { logAction } from './modlogs.js';

export async function handleTicketCommand(message, args, bot) {
    const subject = args.join(' ') || 'No subject provided';
    const guild = message.guild;

    const existingTicket = await dbGet(
        "SELECT * FROM tickets WHERE user_id = ? AND status = 'open'",
        [message.author.id]
    );

    if (existingTicket) {
        return message.reply(`You already have an open ticket: <#${existingTicket.channel_id}>`);
    }

    let category = guild.channels.cache.find(c => c.name === 'Tickets' && c.type === 4);
    if (!category) {
        try {
            category = await guild.channels.create({
                name: 'Tickets',
                type: 4
            });
        } catch (e) {
            return message.reply('Failed to create ticket category. Check bot permissions.');
        }
    }

    const ticketNum = Math.floor(Math.random() * 9000) + 1000;
    const channelName = `ticket-${message.author.username.toLowerCase().replace(/[^a-z0-9]/g, '')}-${ticketNum}`;

    try {
        const ticketChannel = await guild.channels.create({
            name: channelName,
            type: 0,
            parent: category.id,
            permissionOverwrites: [
                {
                    id: guild.id,
                    deny: ['ViewChannel']
                },
                {
                    id: message.author.id,
                    allow: ['ViewChannel', 'SendMessages', 'ReadMessageHistory']
                },
                {
                    id: ROLES.STAFF,
                    allow: ['ViewChannel', 'SendMessages', 'ReadMessageHistory']
                }
            ]
        });

        const timestamp = DateTime.utc().toISO();
        await dbRun(
            "INSERT INTO tickets (user_id, channel_id, subject, status, created_at) VALUES (?, ?, ?, 'open', ?)",
            [message.author.id, ticketChannel.id, subject, timestamp]
        );

        await ticketChannel.send({
            content: `<@&${ROLES.STAFF}>`,
            embeds: [{
                color: 0x5555FF,
                title: '🎫 New Ticket',
                fields: [
                    { name: 'Opened By', value: `<@${message.author.id}>`, inline: true },
                    { name: 'Subject', value: subject, inline: true },
                    { name: 'Status', value: 'Open', inline: true }
                ],
                footer: { text: 'Use !claim to claim this ticket | Use !close to close it' },
                timestamp: new Date().toISOString()
            }]
        });

        await logAction(bot, 'TICKET_OPEN', message.author.id, message.author.id, 'Ticket opened', `Subject: ${subject}\nChannel: ${channelName}`);
        await message.reply(`Ticket created: ${ticketChannel}`);
    } catch (e) {
        console.error('Failed to create ticket:', e);
        await message.reply('Failed to create ticket. Check bot permissions.');
    }
}

export async function handleClaimCommand(message, bot) {
    const member = message.member;
    if (!member.roles.cache.has(ROLES.STAFF)) {
        return message.reply('Only staff can claim tickets.');
    }

    const ticket = await dbGet(
        "SELECT * FROM tickets WHERE channel_id = ? AND status = 'open'",
        [message.channel.id]
    );

    if (!ticket) {
        return message.reply('This is not an open ticket channel.');
    }

    if (ticket.claimed_by) {
        return message.reply(`This ticket is already claimed by <@${ticket.claimed_by}>.`);
    }

    await dbRun("UPDATE tickets SET claimed_by = ? WHERE id = ?", [message.author.id, ticket.id]);
    await message.channel.send({
        embeds: [{
            color: 0x00FF88,
            title: '✅ Ticket Claimed',
            description: `This ticket has been claimed by <@${message.author.id}>.`,
            timestamp: new Date().toISOString()
        }]
    });

    await logAction(bot, 'TICKET_CLOSE', ticket.user_id, message.author.id, 'Ticket claimed', `Ticket #${ticket.id}`);
}

export async function handleCloseCommand(message, bot) {
    const ticket = await dbGet(
        "SELECT * FROM tickets WHERE channel_id = ? AND status = 'open'",
        [message.channel.id]
    );

    if (!ticket) {
        return message.reply('This is not an open ticket channel.');
    }

    const isStaff = message.member.roles.cache.has(ROLES.STAFF);
    const isTicketOwner = message.author.id === ticket.user_id;
    if (!isStaff && !isTicketOwner) {
        return message.reply('Only staff or the ticket creator can close this ticket.');
    }

    const timestamp = DateTime.utc().toISO();
    await dbRun("UPDATE tickets SET status = 'closed', closed_at = ? WHERE id = ?", [timestamp, ticket.id]);

    const messages = await message.channel.messages.fetch({ limit: 100 });
    const transcript = messages
        .reverse()
        .map(m => `[${m.createdAt.toISOString()}] ${m.author.tag}: ${m.content || '[embed/attachment]'}`)
        .join('\n');

    await message.channel.send({
        embeds: [{
            color: 0xFF4444,
            title: '🔒 Ticket Closed',
            description: `Closed by <@${message.author.id}>.\nThis channel will be deleted in 10 seconds.`,
            fields: [
                { name: 'Ticket ID', value: `#${ticket.id}`, inline: true },
                { name: 'Opened By', value: `<@${ticket.user_id}>`, inline: true },
                { name: 'Subject', value: ticket.subject, inline: true }
            ],
            timestamp: new Date().toISOString()
        }]
    });

    await logAction(bot, 'TICKET_CLOSE', ticket.user_id, message.author.id, 'Ticket closed', `Ticket #${ticket.id} — ${ticket.subject}`);

    setTimeout(async () => {
        try {
            await message.channel.delete();
        } catch (e) {
            console.error('Failed to delete ticket channel:', e.message);
        }
    }, 10000);
}
