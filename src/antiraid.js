import discordpkg from 'discord.js';
const { EmbedBuilder } = discordpkg;
import { dbRun, dbGet, dbAll } from './database.js';
import { ROLES } from './config.js';
import { logAction } from './modlogs.js';

const recentJoins = new Map();
const raidModeGuilds = new Map();

export async function initAntiRaidTable() {
    await dbRun(`CREATE TABLE IF NOT EXISTS antiraid_settings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        guild_id TEXT UNIQUE,
        enabled INTEGER DEFAULT 0,
        join_threshold INTEGER DEFAULT 10,
        time_window INTEGER DEFAULT 15,
        auto_kick INTEGER DEFAULT 0,
        cooldown INTEGER DEFAULT 5
    )`);
}

async function getSettings(guildId) {
    let settings = await dbGet("SELECT * FROM antiraid_settings WHERE guild_id = ?", [guildId]);
    if (!settings) {
        await dbRun(
            "INSERT INTO antiraid_settings (guild_id, enabled, join_threshold, time_window, auto_kick, cooldown) VALUES (?, 0, 10, 15, 0, 5)",
            [guildId]
        );
        settings = await dbGet("SELECT * FROM antiraid_settings WHERE guild_id = ?", [guildId]);
    }
    return settings;
}

function cleanOldJoins(guildId, timeWindowSeconds) {
    const joins = recentJoins.get(guildId) || [];
    const cutoff = Date.now() - (timeWindowSeconds * 1000);
    const filtered = joins.filter(t => t > cutoff);
    recentJoins.set(guildId, filtered);
    return filtered;
}

async function triggerRaidMode(bot, guild, settings) {
    const existing = raidModeGuilds.get(guild.id);
    if (existing) {
        clearTimeout(existing.timeout);
    }

    const timeout = setTimeout(() => {
        raidModeGuilds.delete(guild.id);
        logAction(bot, 'ANTIRAID', 'SYSTEM', 'SYSTEM', 'Raid mode deactivated', `Auto-disabled after ${settings.cooldown} minutes of no triggers in ${guild.name}`);
    }, settings.cooldown * 60 * 1000);

    raidModeGuilds.set(guild.id, {
        activatedAt: Date.now(),
        autoKick: settings.auto_kick === 1,
        timeout
    });

    await logAction(bot, 'ANTIRAID', 'SYSTEM', 'SYSTEM', '🚨 Raid Detected!', `${settings.join_threshold} joins detected within ${settings.time_window} seconds in ${guild.name}. Raid mode activated.`);
}

export function setupAntiRaid(bot) {
    bot.on('guildMemberAdd', async (member) => {
        const guildId = member.guild.id;

        let settings;
        try {
            settings = await getSettings(guildId);
        } catch {
            return;
        }

        if (!settings || !settings.enabled) return;

        const raidInfo = raidModeGuilds.get(guildId);
        if (raidInfo && raidInfo.autoKick) {
            try {
                await member.kick('Anti-raid: Automatic kick during raid mode');
                await logAction(bot, 'ANTIRAID', member.user.id, 'SYSTEM', 'Auto-kicked during raid mode', `User ${member.user.tag} was auto-kicked during active raid mode`);
            } catch (e) {
                console.error('Anti-raid auto-kick failed:', e.message);
            }
            return;
        }

        const joins = recentJoins.get(guildId) || [];
        joins.push(Date.now());
        recentJoins.set(guildId, joins);

        const activeJoins = cleanOldJoins(guildId, settings.time_window);

        if (activeJoins.length >= settings.join_threshold) {
            await triggerRaidMode(bot, member.guild, settings);
            recentJoins.set(guildId, []);
        }
    });
}

export async function handleAntiRaidCommand(message, args) {
    if (!message.member.roles.cache.has(ROLES.STAFF)) {
        return message.reply('Only staff can manage anti-raid settings.');
    }

    const subcommand = args[0]?.toLowerCase();

    if (!subcommand) {
        return message.reply('Usage: `!antiraid <enable|disable|settings|threshold <joins> <seconds>|autokick <on|off>|cooldown <minutes>>`');
    }

    const guildId = message.guild.id;
    const settings = await getSettings(guildId);

    if (subcommand === 'enable') {
        await dbRun("UPDATE antiraid_settings SET enabled = 1 WHERE guild_id = ?", [guildId]);
        const embed = new EmbedBuilder()
            .setColor(0x00FF00)
            .setTitle('🛡️ Anti-Raid Enabled')
            .setDescription('Anti-raid detection is now active.')
            .addFields(
                { name: 'Threshold', value: `${settings.join_threshold} joins in ${settings.time_window}s`, inline: true },
                { name: 'Auto-Kick', value: settings.auto_kick ? 'On' : 'Off', inline: true },
                { name: 'Cooldown', value: `${settings.cooldown} minutes`, inline: true }
            )
            .setTimestamp();
        return message.reply({ embeds: [embed] });
    }

    if (subcommand === 'disable') {
        await dbRun("UPDATE antiraid_settings SET enabled = 0 WHERE guild_id = ?", [guildId]);
        const raidInfo = raidModeGuilds.get(guildId);
        if (raidInfo) {
            clearTimeout(raidInfo.timeout);
            raidModeGuilds.delete(guildId);
        }
        const embed = new EmbedBuilder()
            .setColor(0xFF0000)
            .setTitle('🛡️ Anti-Raid Disabled')
            .setDescription('Anti-raid detection is now disabled.')
            .setTimestamp();
        return message.reply({ embeds: [embed] });
    }

    if (subcommand === 'settings') {
        const raidActive = raidModeGuilds.has(guildId);
        const embed = new EmbedBuilder()
            .setColor(raidActive ? 0xFF0000 : 0x5555FF)
            .setTitle('🛡️ Anti-Raid Settings')
            .addFields(
                { name: 'Status', value: settings.enabled ? '✅ Enabled' : '❌ Disabled', inline: true },
                { name: 'Raid Mode', value: raidActive ? '🚨 ACTIVE' : '🟢 Inactive', inline: true },
                { name: '\u200b', value: '\u200b', inline: true },
                { name: 'Join Threshold', value: `${settings.join_threshold} joins`, inline: true },
                { name: 'Time Window', value: `${settings.time_window} seconds`, inline: true },
                { name: 'Cooldown', value: `${settings.cooldown} minutes`, inline: true },
                { name: 'Auto-Kick', value: settings.auto_kick ? '✅ On' : '❌ Off', inline: true }
            )
            .setTimestamp();
        return message.reply({ embeds: [embed] });
    }

    if (subcommand === 'threshold') {
        const joins = parseInt(args[1]);
        const seconds = parseInt(args[2]);
        if (isNaN(joins) || isNaN(seconds) || joins < 2 || seconds < 5) {
            return message.reply('Usage: `!antiraid threshold <joins> <seconds>` (min 2 joins, min 5 seconds)');
        }
        await dbRun("UPDATE antiraid_settings SET join_threshold = ?, time_window = ? WHERE guild_id = ?", [joins, seconds, guildId]);
        const embed = new EmbedBuilder()
            .setColor(0x00AAFF)
            .setTitle('🛡️ Anti-Raid Threshold Updated')
            .setDescription(`Raid will trigger after **${joins} joins** within **${seconds} seconds**.`)
            .setTimestamp();
        return message.reply({ embeds: [embed] });
    }

    if (subcommand === 'autokick') {
        const toggle = args[1]?.toLowerCase();
        if (toggle !== 'on' && toggle !== 'off') {
            return message.reply('Usage: `!antiraid autokick <on|off>`');
        }
        const value = toggle === 'on' ? 1 : 0;
        await dbRun("UPDATE antiraid_settings SET auto_kick = ? WHERE guild_id = ?", [value, guildId]);
        const embed = new EmbedBuilder()
            .setColor(value ? 0xFF6600 : 0x00FF00)
            .setTitle('🛡️ Anti-Raid Auto-Kick')
            .setDescription(`Auto-kick during raid mode is now **${toggle}**.`)
            .setTimestamp();
        return message.reply({ embeds: [embed] });
    }

    if (subcommand === 'cooldown') {
        const minutes = parseInt(args[1]);
        if (isNaN(minutes) || minutes < 1 || minutes > 60) {
            return message.reply('Usage: `!antiraid cooldown <minutes>` (1-60 minutes)');
        }
        await dbRun("UPDATE antiraid_settings SET cooldown = ? WHERE guild_id = ?", [minutes, guildId]);
        const embed = new EmbedBuilder()
            .setColor(0x00AAFF)
            .setTitle('🛡️ Anti-Raid Cooldown Updated')
            .setDescription(`Raid mode will auto-disable after **${minutes} minutes** of no new joins.`)
            .setTimestamp();
        return message.reply({ embeds: [embed] });
    }

    return message.reply('Usage: `!antiraid <enable|disable|settings|threshold <joins> <seconds>|autokick <on|off>|cooldown <minutes>>`');
}
