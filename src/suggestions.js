import { dbRun, dbGet, dbAll } from './database.js';
import { ROLES, CHANNELS } from './config.js';
import { DateTime } from 'luxon';

const STATUS_COLORS = {
    'pending': 0xFFAA00,
    'approved': 0x00FF00,
    'denied': 0xFF0000
};

export async function handleSuggestCommand(message, args) {
    const suggestion = args.join(' ');
    if (!suggestion) {
        return message.reply('Usage: `!suggest <suggestion>`');
    }

    const timestamp = DateTime.utc().toISO();
    const result = await dbRun(
        "INSERT INTO suggestions (user_id, suggestion, status, timestamp) VALUES (?, ?, 'pending', ?)",
        [message.author.id, suggestion, timestamp]
    );

    const suggestionId = result.lastID;
    const channel = message.guild.channels.cache.get(CHANNELS.SUGGESTIONS);
    if (!channel) {
        return message.reply(`✅ Suggestion #${suggestionId} submitted! (No suggestions channel configured)`);
    }

    const embed = {
        color: STATUS_COLORS['pending'],
        title: `Suggestion #${suggestionId}`,
        description: suggestion,
        fields: [
            { name: 'Status', value: '⏳ Pending', inline: true },
            { name: 'Submitted By', value: `<@${message.author.id}>`, inline: true }
        ],
        timestamp: new Date().toISOString(),
        footer: { text: `Suggestion ID: ${suggestionId}` }
    };

    try {
        const sent = await channel.send({ embeds: [embed] });
        await sent.react('👍');
        await sent.react('👎');
        await dbRun(
            "UPDATE suggestions SET message_id = ? WHERE id = ?",
            [sent.id, suggestionId]
        );
        await message.reply(`✅ Suggestion #${suggestionId} has been submitted to <#${CHANNELS.SUGGESTIONS}>!`);
    } catch (e) {
        console.error('Failed to post suggestion:', e.message);
        await message.reply(`✅ Suggestion #${suggestionId} submitted, but failed to post in channel.`);
    }
}

export async function handleApproveCommand(message, args) {
    if (!message.member.roles.cache.has(ROLES.STAFF)) {
        return message.reply('Only staff can approve suggestions.');
    }

    const id = parseInt(args[0]);
    if (isNaN(id)) {
        return message.reply('Usage: `!approve <id> [reason]`');
    }

    const reason = args.slice(1).join(' ') || 'No reason provided';
    const suggestion = await dbGet("SELECT * FROM suggestions WHERE id = ?", [id]);

    if (!suggestion) {
        return message.reply(`Suggestion #${id} not found.`);
    }
    if (suggestion.status !== 'pending') {
        return message.reply(`Suggestion #${id} has already been ${suggestion.status}.`);
    }

    await dbRun("UPDATE suggestions SET status = 'approved' WHERE id = ?", [id]);

    await updateSuggestionEmbed(message, suggestion, 'approved', reason, message.author.id);
    await message.reply(`✅ Suggestion #${id} has been **approved**.`);
}

export async function handleDenyCommand(message, args) {
    if (!message.member.roles.cache.has(ROLES.STAFF)) {
        return message.reply('Only staff can deny suggestions.');
    }

    const id = parseInt(args[0]);
    if (isNaN(id)) {
        return message.reply('Usage: `!deny <id> [reason]`');
    }

    const reason = args.slice(1).join(' ') || 'No reason provided';
    const suggestion = await dbGet("SELECT * FROM suggestions WHERE id = ?", [id]);

    if (!suggestion) {
        return message.reply(`Suggestion #${id} not found.`);
    }
    if (suggestion.status !== 'pending') {
        return message.reply(`Suggestion #${id} has already been ${suggestion.status}.`);
    }

    await dbRun("UPDATE suggestions SET status = 'denied' WHERE id = ?", [id]);

    await updateSuggestionEmbed(message, suggestion, 'denied', reason, message.author.id);
    await message.reply(`❌ Suggestion #${id} has been **denied**.`);
}

async function updateSuggestionEmbed(message, suggestion, status, reason, reviewerId) {
    if (!suggestion.message_id) return;

    const channel = message.guild.channels.cache.get(CHANNELS.SUGGESTIONS);
    if (!channel) return;

    try {
        const msg = await channel.messages.fetch(suggestion.message_id);
        const statusEmoji = status === 'approved' ? '✅' : '❌';
        const statusText = status === 'approved' ? 'Approved' : 'Denied';

        const embed = {
            color: STATUS_COLORS[status],
            title: `Suggestion #${suggestion.id}`,
            description: suggestion.suggestion,
            fields: [
                { name: 'Status', value: `${statusEmoji} ${statusText}`, inline: true },
                { name: 'Submitted By', value: `<@${suggestion.user_id}>`, inline: true },
                { name: 'Reviewed By', value: `<@${reviewerId}>`, inline: true },
                { name: 'Reason', value: reason, inline: false }
            ],
            timestamp: new Date().toISOString(),
            footer: { text: `Suggestion ID: ${suggestion.id}` }
        };

        await msg.edit({ embeds: [embed] });
    } catch (e) {
        console.error('Failed to update suggestion embed:', e.message);
    }
}

export async function handleSuggestionsCommand(message, args) {
    const suggestions = await dbAll(
        "SELECT * FROM suggestions WHERE user_id = ? AND status = 'pending' ORDER BY id DESC LIMIT 10",
        [message.author.id]
    );

    if (suggestions.length === 0) {
        return message.reply('You have no pending suggestions.');
    }

    const fields = suggestions.map(s => ({
        name: `#${s.id} — ${s.timestamp}`,
        value: s.suggestion.length > 100 ? s.suggestion.substring(0, 100) + '...' : s.suggestion,
        inline: false
    }));

    await message.reply({
        embeds: [{
            color: 0xFFAA00,
            title: '📝 Your Pending Suggestions',
            fields,
            footer: { text: `Showing ${suggestions.length} pending suggestion(s)` }
        }]
    });
}

export async function ensureSuggestionsColumns() {
    try {
        await dbRun("ALTER TABLE suggestions ADD COLUMN message_id TEXT");
    } catch (e) {
    }
}
