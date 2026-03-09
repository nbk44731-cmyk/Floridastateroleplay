import { dbRun, dbGet, dbAll } from './database.js';
import { ROLES } from './config.js';
import discordpkg from 'discord.js';
const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } = discordpkg;

function parseTime(str) {
    const match = str.match(/^(\d+)(s|m|h|d)$/i);
    if (!match) return null;
    const num = parseInt(match[1]);
    const unit = match[2].toLowerCase();
    const multipliers = { s: 1000, m: 60000, h: 3600000, d: 86400000 };
    return num * multipliers[unit];
}

function formatTimeLeft(ms) {
    if (ms <= 0) return 'Ended';
    const seconds = Math.floor(ms / 1000);
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    const parts = [];
    if (days > 0) parts.push(`${days}d`);
    if (hours > 0) parts.push(`${hours}h`);
    if (minutes > 0) parts.push(`${minutes}m`);
    if (secs > 0 && days === 0) parts.push(`${secs}s`);
    return parts.join(' ') || '< 1s';
}

function buildGiveawayEmbed(prize, hostId, winnersCount, endTime, participants, ended, winners) {
    const timeLeft = endTime - Date.now();
    const embed = {
        title: '🎉 GIVEAWAY 🎉',
        color: ended ? 0x808080 : 0xFF69B4,
        fields: [
            { name: '🎁 Prize', value: prize, inline: true },
            { name: '🏆 Winners', value: `${winnersCount}`, inline: true },
            { name: '👤 Hosted by', value: `<@${hostId}>`, inline: true },
            { name: '👥 Entries', value: `${participants.length}`, inline: true }
        ],
        footer: { text: ended ? 'Giveaway ended' : 'Ends' },
        timestamp: ended ? undefined : new Date(endTime).toISOString()
    };

    if (!ended) {
        embed.description = `React with the button below to enter!\n\n⏰ Time remaining: **${formatTimeLeft(timeLeft)}**`;
    } else if (winners && winners.length > 0) {
        embed.description = `**Winners:** ${winners.map(w => `<@${w}>`).join(', ')}`;
    } else {
        embed.description = 'No valid entries — could not determine a winner.';
    }

    return embed;
}

function buildGiveawayButtons(ended) {
    const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId('giveaway_enter')
            .setLabel('🎉 Enter Giveaway')
            .setStyle(ended ? ButtonStyle.Secondary : ButtonStyle.Success)
            .setDisabled(ended)
    );
    return row;
}

function pickWinners(participants, count) {
    const shuffled = [...participants].sort(() => Math.random() - 0.5);
    return shuffled.slice(0, Math.min(count, shuffled.length));
}

async function endGiveaway(bot, giveaway) {
    const participants = JSON.parse(giveaway.participants || '[]');
    const winners = pickWinners(participants, giveaway.winners_count);

    await dbRun("UPDATE giveaways SET ended = 1 WHERE id = ?", [giveaway.id]);

    try {
        const channel = await bot.channels.fetch(giveaway.channel_id);
        if (!channel) return;
        const msg = await channel.messages.fetch(giveaway.message_id);
        if (!msg) return;

        const embed = buildGiveawayEmbed(giveaway.prize, giveaway.host_id, giveaway.winners_count, giveaway.end_time, participants, true, winners);
        await msg.edit({ embeds: [embed], components: [buildGiveawayButtons(true)] });

        if (winners.length > 0) {
            await channel.send(`🎉 Congratulations ${winners.map(w => `<@${w}>`).join(', ')}! You won **${giveaway.prize}**!`);
        } else {
            await channel.send(`No one entered the giveaway for **${giveaway.prize}**. 😢`);
        }
    } catch (e) {
        console.error('Error ending giveaway:', e);
    }
}

export function setupGiveawayInterval(bot) {
    setInterval(async () => {
        try {
            const active = await dbAll("SELECT * FROM giveaways WHERE ended = 0 AND end_time <= ?", [Date.now()]);
            for (const giveaway of active) {
                await endGiveaway(bot, giveaway);
            }
        } catch (e) {
            console.error('Giveaway interval error:', e);
        }
    }, 10000);
}

export async function handleGiveawayButton(interaction, bot) {
    if (interaction.customId !== 'giveaway_enter') return;

    const giveaway = await dbGet("SELECT * FROM giveaways WHERE message_id = ? AND ended = 0", [interaction.message.id]);
    if (!giveaway) {
        return interaction.reply({ content: '❌ This giveaway has ended.', ephemeral: true });
    }

    const participants = JSON.parse(giveaway.participants || '[]');
    const userId = interaction.user.id;

    if (participants.includes(userId)) {
        const idx = participants.indexOf(userId);
        participants.splice(idx, 1);
        await dbRun("UPDATE giveaways SET participants = ? WHERE id = ?", [JSON.stringify(participants), giveaway.id]);

        const embed = buildGiveawayEmbed(giveaway.prize, giveaway.host_id, giveaway.winners_count, giveaway.end_time, participants, false, null);
        await interaction.message.edit({ embeds: [embed], components: [buildGiveawayButtons(false)] });
        return interaction.reply({ content: '❌ You have left the giveaway.', ephemeral: true });
    }

    participants.push(userId);
    await dbRun("UPDATE giveaways SET participants = ? WHERE id = ?", [JSON.stringify(participants), giveaway.id]);

    const embed = buildGiveawayEmbed(giveaway.prize, giveaway.host_id, giveaway.winners_count, giveaway.end_time, participants, false, null);
    await interaction.message.edit({ embeds: [embed], components: [buildGiveawayButtons(false)] });
    return interaction.reply({ content: '✅ You have entered the giveaway! Good luck! 🎉', ephemeral: true });
}

export async function handleGiveawayCommand(message, args, bot) {
    if (!args[0]) {
        return message.reply('Usage: `!giveaway start <time> <winners> <prize>` | `!giveaway end [message_id]` | `!giveaway reroll [message_id]` | `!giveaway list`');
    }

    const sub = args[0].toLowerCase();

    if (sub === 'start') {
        if (!message.member.roles.cache.has(ROLES.STAFF)) {
            return message.reply('❌ Only staff can start giveaways.');
        }

        if (args.length < 4) {
            return message.reply('Usage: `!giveaway start <time> <winners> <prize>`\nExample: `!giveaway start 1h 1 Nitro`');
        }

        const duration = parseTime(args[1]);
        if (!duration) {
            return message.reply('❌ Invalid time format. Use: `30s`, `5m`, `1h`, `2d`');
        }

        const winnersCount = parseInt(args[2]);
        if (isNaN(winnersCount) || winnersCount < 1) {
            return message.reply('❌ Winners count must be at least 1.');
        }

        const prize = args.slice(3).join(' ');
        const endTime = Date.now() + duration;
        const participants = [];

        const embed = buildGiveawayEmbed(prize, message.author.id, winnersCount, endTime, participants, false, null);
        const row = buildGiveawayButtons(false);

        const giveawayMsg = await message.channel.send({ embeds: [embed], components: [row] });

        await dbRun(
            "INSERT INTO giveaways (guild_id, channel_id, message_id, prize, host_id, winners_count, end_time, ended, participants) VALUES (?, ?, ?, ?, ?, ?, ?, 0, '[]')",
            [message.guild.id, message.channel.id, giveawayMsg.id, prize, message.author.id, winnersCount, endTime]
        );

        await message.reply(`✅ Giveaway for **${prize}** started! Ends in **${formatTimeLeft(duration)}**.`);
    }

    else if (sub === 'end') {
        if (!message.member.roles.cache.has(ROLES.STAFF)) {
            return message.reply('❌ Only staff can end giveaways.');
        }

        let giveaway;
        if (args[1]) {
            giveaway = await dbGet("SELECT * FROM giveaways WHERE message_id = ? AND ended = 0", [args[1]]);
        } else {
            giveaway = await dbGet("SELECT * FROM giveaways WHERE guild_id = ? AND ended = 0 ORDER BY end_time ASC LIMIT 1", [message.guild.id]);
        }

        if (!giveaway) {
            return message.reply('❌ No active giveaway found.');
        }

        await endGiveaway(bot, giveaway);
        await message.reply('✅ Giveaway ended!');
    }

    else if (sub === 'reroll') {
        if (!message.member.roles.cache.has(ROLES.STAFF)) {
            return message.reply('❌ Only staff can reroll giveaways.');
        }

        let giveaway;
        if (args[1]) {
            giveaway = await dbGet("SELECT * FROM giveaways WHERE message_id = ? AND ended = 1", [args[1]]);
        } else {
            giveaway = await dbGet("SELECT * FROM giveaways WHERE guild_id = ? AND ended = 1 ORDER BY end_time DESC LIMIT 1", [message.guild.id]);
        }

        if (!giveaway) {
            return message.reply('❌ No ended giveaway found to reroll.');
        }

        const participants = JSON.parse(giveaway.participants || '[]');
        if (participants.length === 0) {
            return message.reply('❌ No participants to reroll from.');
        }

        const winners = pickWinners(participants, giveaway.winners_count);

        try {
            const channel = await bot.channels.fetch(giveaway.channel_id);
            const msg = await channel.messages.fetch(giveaway.message_id);
            const embed = buildGiveawayEmbed(giveaway.prize, giveaway.host_id, giveaway.winners_count, giveaway.end_time, participants, true, winners);
            await msg.edit({ embeds: [embed], components: [buildGiveawayButtons(true)] });
        } catch (e) {}

        await message.reply(`🎉 New winner(s): ${winners.map(w => `<@${w}>`).join(', ')}! Congratulations!`);
    }

    else if (sub === 'list') {
        const active = await dbAll("SELECT * FROM giveaways WHERE guild_id = ? AND ended = 0", [message.guild.id]);

        if (active.length === 0) {
            return message.reply('📭 No active giveaways.');
        }

        const lines = active.map((g, i) => {
            const timeLeft = g.end_time - Date.now();
            const participants = JSON.parse(g.participants || '[]');
            return `**${i + 1}.** ${g.prize} — ${participants.length} entries — Ends in ${formatTimeLeft(timeLeft)} — [Jump](https://discord.com/channels/${g.guild_id}/${g.channel_id}/${g.message_id})`;
        });

        await message.reply({
            embeds: [{
                color: 0xFF69B4,
                title: '🎉 Active Giveaways',
                description: lines.join('\n'),
                footer: { text: `${active.length} active giveaway(s)` }
            }]
        });
    }

    else {
        return message.reply('Usage: `!giveaway start <time> <winners> <prize>` | `!giveaway end [message_id]` | `!giveaway reroll [message_id]` | `!giveaway list`');
    }
}
