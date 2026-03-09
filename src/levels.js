import { dbRun, dbGet, dbAll } from './database.js';
import { ROLES } from './config.js';

const XP_COOLDOWN = 60000;
const XP_MIN = 15;
const XP_MAX = 25;

function calculateLevel(xp) {
    return Math.floor(0.1 * Math.sqrt(xp));
}

function xpForLevel(level) {
    return Math.ceil((level / 0.1) ** 2);
}

function generateProgressBar(current, max, length = 10) {
    const progress = Math.round((current / max) * length);
    const filled = '▓'.repeat(Math.min(progress, length));
    const empty = '░'.repeat(length - filled.length);
    return filled + empty;
}

export async function initLevelTables() {
    await dbRun(`CREATE TABLE IF NOT EXISTS levels (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT,
        guild_id TEXT,
        xp INTEGER DEFAULT 0,
        level INTEGER DEFAULT 0,
        total_messages INTEGER DEFAULT 0,
        last_xp_time INTEGER DEFAULT 0
    )`);
    await dbRun(`CREATE TABLE IF NOT EXISTS level_roles (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        guild_id TEXT,
        level INTEGER,
        role_id TEXT
    )`);
}

export async function handleXpGain(message) {
    if (message.author.bot || !message.guild) return;

    const userId = message.author.id;
    const guildId = message.guild.id;
    const now = Date.now();

    let userData = await dbGet(
        'SELECT * FROM levels WHERE user_id = ? AND guild_id = ?',
        [userId, guildId]
    );

    if (!userData) {
        await dbRun(
            'INSERT INTO levels (user_id, guild_id, xp, level, total_messages, last_xp_time) VALUES (?, ?, 0, 0, 0, 0)',
            [userId, guildId]
        );
        userData = { xp: 0, level: 0, total_messages: 0, last_xp_time: 0 };
    }

    await dbRun(
        'UPDATE levels SET total_messages = total_messages + 1 WHERE user_id = ? AND guild_id = ?',
        [userId, guildId]
    );

    if (now - userData.last_xp_time < XP_COOLDOWN) return;

    const xpGain = Math.floor(Math.random() * (XP_MAX - XP_MIN + 1)) + XP_MIN;
    const newXp = userData.xp + xpGain;
    const oldLevel = userData.level;
    const newLevel = calculateLevel(newXp);

    await dbRun(
        'UPDATE levels SET xp = ?, level = ?, last_xp_time = ? WHERE user_id = ? AND guild_id = ?',
        [newXp, newLevel, now, userId, guildId]
    );

    if (newLevel > oldLevel) {
        try {
            await message.channel.send({
                embeds: [{
                    color: 0x00ff88,
                    description: `🎉 **${message.author.username}** leveled up to **Level ${newLevel}**!`
                }]
            });
        } catch (e) {}

        const levelRoles = await dbAll(
            'SELECT * FROM level_roles WHERE guild_id = ? AND level <= ? ORDER BY level ASC',
            [guildId, newLevel]
        );

        for (const lr of levelRoles) {
            try {
                const role = message.guild.roles.cache.get(lr.role_id);
                if (role && !message.member.roles.cache.has(lr.role_id)) {
                    await message.member.roles.add(role);
                }
            } catch (e) {}
        }
    }
}

export async function handleRankCommand(message, args) {
    const target = message.mentions.users.first() || message.author;
    const guildId = message.guild.id;

    let userData = await dbGet(
        'SELECT * FROM levels WHERE user_id = ? AND guild_id = ?',
        [target.id, guildId]
    );

    if (!userData) {
        userData = { xp: 0, level: 0, total_messages: 0 };
    }

    const currentLevelXp = xpForLevel(userData.level);
    const nextLevelXp = xpForLevel(userData.level + 1);
    const xpIntoLevel = userData.xp - currentLevelXp;
    const xpNeeded = nextLevelXp - currentLevelXp;
    const progressBar = generateProgressBar(xpIntoLevel, xpNeeded, 15);

    const allUsers = await dbAll(
        'SELECT user_id FROM levels WHERE guild_id = ? ORDER BY xp DESC',
        [guildId]
    );
    const rank = allUsers.findIndex(u => u.user_id === target.id) + 1 || allUsers.length + 1;

    await message.channel.send({
        embeds: [{
            color: 0x5865F2,
            author: {
                name: `${target.username}'s Rank`,
                icon_url: target.displayAvatarURL({ dynamic: true })
            },
            thumbnail: { url: target.displayAvatarURL({ dynamic: true, size: 256 }) },
            fields: [
                { name: 'Rank', value: `#${rank}`, inline: true },
                { name: 'Level', value: `${userData.level}`, inline: true },
                { name: 'Total XP', value: `${userData.xp.toLocaleString()}`, inline: true },
                { name: 'Progress', value: `${progressBar}\n${xpIntoLevel.toLocaleString()} / ${xpNeeded.toLocaleString()} XP`, inline: false },
                { name: 'Messages', value: `${userData.total_messages.toLocaleString()}`, inline: true }
            ],
            footer: { text: `Level ${userData.level} → Level ${userData.level + 1}` }
        }]
    });
}

export async function handleLeaderboardCommand(message) {
    const guildId = message.guild.id;

    const topUsers = await dbAll(
        'SELECT * FROM levels WHERE guild_id = ? ORDER BY xp DESC LIMIT 10',
        [guildId]
    );

    if (!topUsers.length) {
        return message.channel.send({ embeds: [{ color: 0xff0000, description: '❌ No leveling data yet.' }] });
    }

    const lines = [];
    for (let i = 0; i < topUsers.length; i++) {
        const u = topUsers[i];
        const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `**${i + 1}.**`;
        let username;
        try {
            const user = await message.client.users.fetch(u.user_id);
            username = user.username;
        } catch {
            username = `<@${u.user_id}>`;
        }
        lines.push(`${medal} ${username} — Level ${u.level} (${u.xp.toLocaleString()} XP)`);
    }

    await message.channel.send({
        embeds: [{
            color: 0xFFD700,
            title: '🏆 XP Leaderboard',
            description: lines.join('\n'),
            footer: { text: `${message.guild.name}` },
            timestamp: new Date().toISOString()
        }]
    });
}

export async function handleSetXpCommand(message, args) {
    if (!message.member.roles.cache.has(ROLES.STAFF)) {
        return message.channel.send({ embeds: [{ color: 0xff0000, description: '❌ Staff only command.' }] });
    }

    const target = message.mentions.users.first();
    const amount = parseInt(args[1]);

    if (!target || isNaN(amount) || amount < 0) {
        return message.channel.send({ embeds: [{ color: 0xff0000, description: '❌ Usage: `!setxp <@user> <amount>`' }] });
    }

    const guildId = message.guild.id;
    const newLevel = calculateLevel(amount);

    const existing = await dbGet(
        'SELECT * FROM levels WHERE user_id = ? AND guild_id = ?',
        [target.id, guildId]
    );

    if (existing) {
        await dbRun(
            'UPDATE levels SET xp = ?, level = ? WHERE user_id = ? AND guild_id = ?',
            [amount, newLevel, target.id, guildId]
        );
    } else {
        await dbRun(
            'INSERT INTO levels (user_id, guild_id, xp, level, total_messages, last_xp_time) VALUES (?, ?, ?, ?, 0, 0)',
            [target.id, guildId, amount, newLevel]
        );
    }

    await message.channel.send({
        embeds: [{
            color: 0x00ff00,
            description: `✅ Set **${target.username}**'s XP to **${amount.toLocaleString()}** (Level ${newLevel}).`
        }]
    });
}

export async function handleLevelRoleCommand(message, args) {
    if (!message.member.roles.cache.has(ROLES.STAFF)) {
        return message.channel.send({ embeds: [{ color: 0xff0000, description: '❌ Staff only command.' }] });
    }

    const level = parseInt(args[0]);
    const role = message.mentions.roles.first();

    if (isNaN(level) || level < 1 || !role) {
        return message.channel.send({ embeds: [{ color: 0xff0000, description: '❌ Usage: `!levelrole <level> <@role>`' }] });
    }

    const guildId = message.guild.id;

    const existing = await dbGet(
        'SELECT * FROM level_roles WHERE guild_id = ? AND level = ?',
        [guildId, level]
    );

    if (existing) {
        await dbRun(
            'UPDATE level_roles SET role_id = ? WHERE guild_id = ? AND level = ?',
            [role.id, guildId, level]
        );
    } else {
        await dbRun(
            'INSERT INTO level_roles (guild_id, level, role_id) VALUES (?, ?, ?)',
            [guildId, level, role.id]
        );
    }

    await message.channel.send({
        embeds: [{
            color: 0x00ff00,
            description: `✅ Level **${level}** will now grant the **${role.name}** role.`
        }]
    });
}

export async function handleLevelRolesCommand(message) {
    const guildId = message.guild.id;

    const roles = await dbAll(
        'SELECT * FROM level_roles WHERE guild_id = ? ORDER BY level ASC',
        [guildId]
    );

    if (!roles.length) {
        return message.channel.send({ embeds: [{ color: 0xff0000, description: '❌ No level roles configured.' }] });
    }

    const lines = roles.map(r => {
        const role = message.guild.roles.cache.get(r.role_id);
        return `Level **${r.level}** → ${role ? role.toString() : `Unknown (${r.role_id})`}`;
    });

    await message.channel.send({
        embeds: [{
            color: 0x5865F2,
            title: '🎖️ Level Roles',
            description: lines.join('\n'),
            footer: { text: `${roles.length} level role(s) configured` }
        }]
    });
}
