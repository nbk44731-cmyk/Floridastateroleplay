import { dbRun, dbGet, dbAll } from './database.js';
import { ROLES } from './config.js';
import { logAction } from './modlogs.js';

const spamTracker = new Map();

const DEFAULT_CONFIGS = {
    words: JSON.stringify({ words: [] }),
    spam: JSON.stringify({ count: 5, seconds: 5 }),
    links: JSON.stringify({ whitelist: [] }),
    caps: JSON.stringify({ percentage: 70, minLength: 10 }),
    mentions: JSON.stringify({ maxMentions: 5 })
};

async function getFeature(guildId, feature) {
    let row = await dbGet(
        "SELECT * FROM automod_settings WHERE guild_id = ? AND feature = ?",
        [guildId, feature]
    );
    if (!row) {
        await dbRun(
            "INSERT INTO automod_settings (guild_id, feature, enabled, config) VALUES (?, ?, 0, ?)",
            [guildId, feature, DEFAULT_CONFIGS[feature] || '{}']
        );
        row = await dbGet("SELECT * FROM automod_settings WHERE guild_id = ? AND feature = ?", [guildId, feature]);
    }
    return row;
}

export async function processAutomod(message, bot) {
    if (!message.guild || message.author.bot) return false;
    if (message.member?.roles.cache.has(ROLES.STAFF)) return false;

    const guildId = message.guild.id;
    let acted = false;

    const wordFilter = await getFeature(guildId, 'words');
    if (wordFilter.enabled) {
        const config = JSON.parse(wordFilter.config);
        const content = message.content.toLowerCase();
        const found = config.words.find(w => content.includes(w.toLowerCase()));
        if (found) {
            try {
                await message.delete();
                await message.channel.send({ content: `<@${message.author.id}>, your message was removed for containing a filtered word.` }).then(m => setTimeout(() => m.delete().catch(() => {}), 5000));
                await logAction(bot, 'AUTOMOD', message.author.id, 'SYSTEM', 'Word filter triggered', `Word: ||${found}|| in <#${message.channel.id}>`);
            } catch (e) {}
            acted = true;
        }
    }

    const spamFilter = await getFeature(guildId, 'spam');
    if (spamFilter.enabled && !acted) {
        const config = JSON.parse(spamFilter.config);
        const key = `${message.author.id}-${guildId}`;
        const now = Date.now();

        if (!spamTracker.has(key)) spamTracker.set(key, []);
        const timestamps = spamTracker.get(key);
        timestamps.push(now);
        const cutoff = now - (config.seconds * 1000);
        const recent = timestamps.filter(t => t > cutoff);
        spamTracker.set(key, recent);

        if (recent.length >= config.count) {
            try {
                await message.delete();
                await message.channel.send({ content: `<@${message.author.id}>, slow down! You're sending messages too fast.` }).then(m => setTimeout(() => m.delete().catch(() => {}), 5000));
                await logAction(bot, 'AUTOMOD', message.author.id, 'SYSTEM', 'Spam detected', `${recent.length} messages in ${config.seconds}s in <#${message.channel.id}>`);
                spamTracker.set(key, []);
            } catch (e) {}
            acted = true;
        }
    }

    const linkFilter = await getFeature(guildId, 'links');
    if (linkFilter.enabled && !acted) {
        const config = JSON.parse(linkFilter.config);
        const urlRegex = /https?:\/\/[^\s]+/gi;
        const urls = message.content.match(urlRegex);
        if (urls) {
            const blocked = urls.some(url => {
                try {
                    const domain = new URL(url).hostname;
                    return !config.whitelist.some(w => domain.includes(w));
                } catch (e) {
                    return true;
                }
            });
            if (blocked) {
                try {
                    await message.delete();
                    await message.channel.send({ content: `<@${message.author.id}>, links are not allowed in this server.` }).then(m => setTimeout(() => m.delete().catch(() => {}), 5000));
                    await logAction(bot, 'AUTOMOD', message.author.id, 'SYSTEM', 'Link filter triggered', `Link posted in <#${message.channel.id}>`);
                } catch (e) {}
                acted = true;
            }
        }
    }

    const capsFilter = await getFeature(guildId, 'caps');
    if (capsFilter.enabled && !acted) {
        const config = JSON.parse(capsFilter.config);
        const text = message.content.replace(/[^a-zA-Z]/g, '');
        if (text.length >= config.minLength) {
            const capsCount = text.replace(/[^A-Z]/g, '').length;
            const percentage = (capsCount / text.length) * 100;
            if (percentage >= config.percentage) {
                try {
                    await message.delete();
                    await message.channel.send({ content: `<@${message.author.id}>, please don't use excessive caps.` }).then(m => setTimeout(() => m.delete().catch(() => {}), 5000));
                    await logAction(bot, 'AUTOMOD', message.author.id, 'SYSTEM', 'Caps filter triggered', `${Math.round(percentage)}% caps in <#${message.channel.id}>`);
                } catch (e) {}
                acted = true;
            }
        }
    }

    const mentionFilter = await getFeature(guildId, 'mentions');
    if (mentionFilter.enabled && !acted) {
        const config = JSON.parse(mentionFilter.config);
        if (message.mentions.users.size + message.mentions.roles.size >= config.maxMentions) {
            try {
                await message.delete();
                await message.channel.send({ content: `<@${message.author.id}>, too many mentions in one message.` }).then(m => setTimeout(() => m.delete().catch(() => {}), 5000));
                await logAction(bot, 'AUTOMOD', message.author.id, 'SYSTEM', 'Mention spam', `${message.mentions.users.size + message.mentions.roles.size} mentions in <#${message.channel.id}>`);
            } catch (e) {}
            acted = true;
        }
    }

    return acted;
}

export async function handleAutomodCommand(message, args) {
    if (!message.member.roles.cache.has(ROLES.STAFF)) {
        return message.reply('Only staff can manage auto-moderation.');
    }

    const guildId = message.guild.id;
    const sub = args[0]?.toLowerCase();

    if (!sub) {
        const features = ['words', 'spam', 'links', 'caps', 'mentions'];
        const fields = [];
        for (const f of features) {
            const row = await getFeature(guildId, f);
            const config = JSON.parse(row.config);
            let configStr = '';
            if (f === 'words') configStr = `${config.words?.length || 0} words`;
            if (f === 'spam') configStr = `${config.count} msgs / ${config.seconds}s`;
            if (f === 'links') configStr = `${config.whitelist?.length || 0} whitelisted`;
            if (f === 'caps') configStr = `${config.percentage}% threshold, min ${config.minLength} chars`;
            if (f === 'mentions') configStr = `Max ${config.maxMentions} mentions`;
            fields.push({
                name: `${row.enabled ? '✅' : '❌'} ${f.charAt(0).toUpperCase() + f.slice(1)} Filter`,
                value: configStr,
                inline: true
            });
        }
        return message.reply({
            embeds: [{
                color: 0xFF00FF,
                title: '🛡️ Auto-Moderation Settings',
                fields,
                footer: { text: 'Use !automod toggle <feature> to enable/disable' }
            }]
        });
    }

    if (sub === 'toggle') {
        const feature = args[1]?.toLowerCase();
        const validFeatures = ['words', 'spam', 'links', 'caps', 'mentions'];
        if (!feature || !validFeatures.includes(feature)) {
            return message.reply(`Usage: \`!automod toggle <${validFeatures.join('|')}>\``);
        }
        const row = await getFeature(guildId, feature);
        const newState = row.enabled ? 0 : 1;
        await dbRun("UPDATE automod_settings SET enabled = ? WHERE guild_id = ? AND feature = ?", [newState, guildId, feature]);
        return message.reply(`${newState ? '✅ Enabled' : '❌ Disabled'} the **${feature}** filter.`);
    }

    if (sub === 'words') {
        const action = args[1]?.toLowerCase();
        const row = await getFeature(guildId, 'words');
        const config = JSON.parse(row.config);

        if (action === 'add') {
            const word = args.slice(2).join(' ');
            if (!word) return message.reply('Usage: `!automod words add <word>`');
            config.words.push(word);
            await dbRun("UPDATE automod_settings SET config = ? WHERE guild_id = ? AND feature = 'words'", [JSON.stringify(config), guildId]);
            return message.reply(`Added "||${word}||" to the word filter.`);
        }
        if (action === 'remove') {
            const word = args.slice(2).join(' ');
            if (!word) return message.reply('Usage: `!automod words remove <word>`');
            config.words = config.words.filter(w => w.toLowerCase() !== word.toLowerCase());
            await dbRun("UPDATE automod_settings SET config = ? WHERE guild_id = ? AND feature = 'words'", [JSON.stringify(config), guildId]);
            return message.reply(`Removed "${word}" from the word filter.`);
        }
        if (action === 'list') {
            if (config.words.length === 0) return message.reply('No words in the filter.');
            return message.reply(`**Filtered words:** ${config.words.map(w => `||${w}||`).join(', ')}`);
        }
        return message.reply('Usage: `!automod words <add|remove|list> [word]`');
    }

    if (sub === 'links') {
        const action = args[1]?.toLowerCase();
        const row = await getFeature(guildId, 'links');
        const config = JSON.parse(row.config);

        if (action === 'whitelist') {
            const domain = args[2];
            if (!domain) return message.reply('Usage: `!automod links whitelist <domain>`');
            config.whitelist.push(domain);
            await dbRun("UPDATE automod_settings SET config = ? WHERE guild_id = ? AND feature = 'links'", [JSON.stringify(config), guildId]);
            return message.reply(`Whitelisted domain: **${domain}**`);
        }
        if (action === 'list') {
            if (config.whitelist.length === 0) return message.reply('No whitelisted domains.');
            return message.reply(`**Whitelisted domains:** ${config.whitelist.join(', ')}`);
        }
        return message.reply('Usage: `!automod links <whitelist|list> [domain]`');
    }

    if (sub === 'spam') {
        const count = parseInt(args[1]);
        const seconds = parseInt(args[2]);
        if (isNaN(count) || isNaN(seconds)) {
            return message.reply('Usage: `!automod spam <count> <seconds>`');
        }
        const row = await getFeature(guildId, 'spam');
        const config = JSON.parse(row.config);
        config.count = count;
        config.seconds = seconds;
        await dbRun("UPDATE automod_settings SET config = ? WHERE guild_id = ? AND feature = 'spam'", [JSON.stringify(config), guildId]);
        return message.reply(`Spam filter updated: **${count} messages** in **${seconds} seconds** will trigger.`);
    }

    if (sub === 'caps') {
        const percentage = parseInt(args[1]);
        const minLength = parseInt(args[2]) || 10;
        if (isNaN(percentage)) {
            return message.reply('Usage: `!automod caps <percentage> [minLength]`');
        }
        const row = await getFeature(guildId, 'caps');
        const config = JSON.parse(row.config);
        config.percentage = percentage;
        config.minLength = minLength;
        await dbRun("UPDATE automod_settings SET config = ? WHERE guild_id = ? AND feature = 'caps'", [JSON.stringify(config), guildId]);
        return message.reply(`Caps filter updated: **${percentage}%** caps threshold, min **${minLength}** characters.`);
    }

    if (sub === 'mentions') {
        const max = parseInt(args[1]);
        if (isNaN(max)) {
            return message.reply('Usage: `!automod mentions <maxMentions>`');
        }
        const row = await getFeature(guildId, 'mentions');
        const config = JSON.parse(row.config);
        config.maxMentions = max;
        await dbRun("UPDATE automod_settings SET config = ? WHERE guild_id = ? AND feature = 'mentions'", [JSON.stringify(config), guildId]);
        return message.reply(`Mention filter updated: max **${max}** mentions per message.`);
    }

    return message.reply('Usage: `!automod [toggle|words|links|spam|caps|mentions]`');
}
