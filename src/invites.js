import discordpkg from 'discord.js';
const { EmbedBuilder, Collection } = discordpkg;
import { dbRun, dbGet, dbAll } from './database.js';

const inviteCache = new Collection();

export async function initInviteTable() {
    await dbRun(`CREATE TABLE IF NOT EXISTS invite_tracking (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        guild_id TEXT,
        user_id TEXT,
        inviter_id TEXT,
        invite_code TEXT,
        timestamp TEXT
    )`);
}

async function cacheGuildInvites(guild) {
    try {
        const invites = await guild.invites.fetch();
        const cacheMap = new Collection();
        invites.forEach(invite => {
            cacheMap.set(invite.code, { uses: invite.uses, inviterId: invite.inviter?.id || null });
        });
        inviteCache.set(guild.id, cacheMap);
    } catch (err) {
    }
}

export function setupInviteTracking(bot) {
    for (const [, guild] of bot.guilds.cache) {
        cacheGuildInvites(guild).catch(() => {});
    }

    bot.on('guildMemberAdd', async (member) => {
        try {
            const oldInvites = inviteCache.get(member.guild.id) || new Collection();
            const newInvites = await member.guild.invites.fetch();
            const newCache = new Collection();

            let usedInvite = null;
            newInvites.forEach(invite => {
                newCache.set(invite.code, { uses: invite.uses, inviterId: invite.inviter?.id || null });
                const oldInvite = oldInvites.get(invite.code);
                if (oldInvite && invite.uses > oldInvite.uses) {
                    usedInvite = invite;
                }
                if (!oldInvite && invite.uses > 0) {
                    usedInvite = invite;
                }
            });

            inviteCache.set(member.guild.id, newCache);

            if (usedInvite && usedInvite.inviter) {
                await dbRun(
                    `INSERT INTO invite_tracking (guild_id, user_id, inviter_id, invite_code, timestamp) VALUES (?, ?, ?, ?, ?)`,
                    [member.guild.id, member.id, usedInvite.inviter.id, usedInvite.code, new Date().toISOString()]
                );
            }
        } catch (err) {
        }
    });

    bot.on('guildMemberRemove', async (member) => {
        await cacheGuildInvites(member.guild);
    });

    bot.on('inviteCreate', async (invite) => {
        if (invite.guild) await cacheGuildInvites(invite.guild);
    });

    bot.on('inviteDelete', async (invite) => {
        if (invite.guild) await cacheGuildInvites(invite.guild);
    });
}

export async function handleInvitesCommand(message, args) {
    const target = message.mentions.users.first() || message.author;

    const totalInvited = await dbAll(
        `SELECT user_id, inviter_id FROM invite_tracking WHERE guild_id = ? AND inviter_id = ?`,
        [message.guild.id, target.id]
    );

    const currentMembers = message.guild.members.cache;
    let total = totalInvited.length;
    let leaves = 0;
    let stayed = 0;

    for (const record of totalInvited) {
        if (currentMembers.has(record.user_id)) {
            stayed++;
        } else {
            leaves++;
        }
    }

    const fake = await dbAll(
        `SELECT user_id, COUNT(*) as cnt FROM invite_tracking WHERE guild_id = ? AND inviter_id = ? GROUP BY user_id HAVING cnt > 1`,
        [message.guild.id, target.id]
    );
    const fakeCount = fake.length;

    const embed = new EmbedBuilder()
        .setTitle(`📨 Invites for ${target.username}`)
        .setColor(0x5865F2)
        .setThumbnail(target.displayAvatarURL({ dynamic: true }))
        .addFields(
            { name: 'Total Invites', value: `${total}`, inline: true },
            { name: 'Stayed', value: `${stayed}`, inline: true },
            { name: 'Left', value: `${leaves}`, inline: true },
            { name: 'Fake (rejoins)', value: `${fakeCount}`, inline: true }
        )
        .setFooter({ text: `Requested by ${message.author.username}` })
        .setTimestamp();

    await message.reply({ embeds: [embed] });
}

export async function handleInviteTopCommand(message) {
    const rows = await dbAll(
        `SELECT inviter_id, COUNT(*) as invite_count FROM invite_tracking WHERE guild_id = ? AND inviter_id IS NOT NULL GROUP BY inviter_id ORDER BY invite_count DESC LIMIT 10`,
        [message.guild.id]
    );

    if (!rows || rows.length === 0) {
        return message.reply('No invite data tracked yet.');
    }

    let description = '';
    for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `**${i + 1}.**`;
        description += `${medal} <@${row.inviter_id}> — **${row.invite_count}** invite${row.invite_count !== 1 ? 's' : ''}\n`;
    }

    const embed = new EmbedBuilder()
        .setTitle('📊 Top Inviters')
        .setColor(0x5865F2)
        .setDescription(description)
        .setFooter({ text: `Requested by ${message.author.username}` })
        .setTimestamp();

    await message.reply({ embeds: [embed] });
}
