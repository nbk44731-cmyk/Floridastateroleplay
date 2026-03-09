import discordpkg from 'discord.js';
const { Client, GatewayIntentBits, Partials } = discordpkg;
import dotenv from 'dotenv';
dotenv.config();

import { PREFIX, BOT_OWNER_ID, GUILD_ID, ROLES } from './src/config.js';
import { initDatabase } from './src/database.js';
import { setupModLogEvents, handleModlogsCommand, setModLogChannel } from './src/modlogs.js';
import { handleTicketCommand, handleClaimCommand, handleCloseCommand } from './src/tickets.js';
import { handlePointsCommand } from './src/points.js';
import { processAutomod, handleAutomodCommand } from './src/automod.js';
import { handleErlcCommand } from './src/erlc.js';
import { setupStarboardEvents, handleStarboardCommand } from './src/starboard.js';

const TOKEN = process.env.DISCORD_TOKEN;

const bot = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildBans,
        GatewayIntentBits.GuildMessageReactions
    ],
    partials: [Partials.Message, Partials.Channel, Partials.Reaction, Partials.User]
});

const HELP_CATEGORIES = {
    'General': [
        { cmd: '!help / !cmds', desc: 'Show this help menu' }
    ],
    'Tickets': [
        { cmd: '!ticket <subject>', desc: 'Open a new support ticket' },
        { cmd: '!claim', desc: 'Claim an open ticket (staff)' },
        { cmd: '!close', desc: 'Close the current ticket' }
    ],
    'Points': [
        { cmd: '!points add <@user> <amount> <reason>', desc: 'Add points to a user (staff)' },
        { cmd: '!points remove <@user> <amount> <reason>', desc: 'Remove points from a user (staff)' },
        { cmd: '!points check <@user>', desc: 'Check a user\'s points' },
        { cmd: '!points reset <@user>', desc: 'Reset a user\'s points (owner)' },
        { cmd: '!points thresholds', desc: 'View point thresholds' }
    ],
    'Mod Logs': [
        { cmd: '!modlogs <@user>', desc: 'View mod logs for a user' },
        { cmd: '!setlogchannel <#channel>', desc: 'Set the mod log channel (staff)' }
    ],
    'Auto-Mod': [
        { cmd: '!automod', desc: 'View automod settings' },
        { cmd: '!automod toggle <feature>', desc: 'Toggle a feature (words/spam/links/caps/mentions)' },
        { cmd: '!automod words <add|remove|list> [word]', desc: 'Manage word filter' },
        { cmd: '!automod links <whitelist|list> [domain]', desc: 'Manage link filter' },
        { cmd: '!automod spam <count> <seconds>', desc: 'Set spam threshold' },
        { cmd: '!automod caps <percentage> [minLength]', desc: 'Set caps threshold' },
        { cmd: '!automod mentions <max>', desc: 'Set mention limit' }
    ],
    'ERLC': [
        { cmd: '!erlc server', desc: 'View server info' },
        { cmd: '!erlc players', desc: 'View online players' },
        { cmd: '!erlc command <:cmd>', desc: 'Execute an ERLC command' },
        { cmd: '!erlc kick <user> <reason>', desc: 'Kick a player' },
        { cmd: '!erlc ban <user> <reason>', desc: 'Ban a player' },
        { cmd: '!erlc message <text>', desc: 'Send server message' },
        { cmd: '!erlc pm <user> <text>', desc: 'Send private message' },
        { cmd: '!erlc killlogs', desc: 'View kill logs' },
        { cmd: '!erlc commandlogs', desc: 'View command logs' },
        { cmd: '!erlc modcalls', desc: 'View mod calls' },
        { cmd: '!erlc bans', desc: 'View banned players' }
    ],
    'ERLC Auto-Log': [
        { cmd: '!erlc autolog', desc: 'View auto-log status' },
        { cmd: '!erlc autolog start', desc: 'Start auto-logging' },
        { cmd: '!erlc autolog stop', desc: 'Stop auto-logging' },
        { cmd: '!erlc autolog channel <type> <#ch>', desc: 'Set log channel (kills/commands/modcalls)' },
        { cmd: '!erlc autolog interval <seconds>', desc: 'Set poll interval' }
    ],
    'ERLC Watchlist': [
        { cmd: '!erlc watch <user> <reason>', desc: 'Add player to watchlist' },
        { cmd: '!erlc unwatch <user>', desc: 'Remove from watchlist' },
        { cmd: '!erlc watchlist', desc: 'View watchlist' }
    ],
    'ERLC Sessions': [
        { cmd: '!erlc session start <type>', desc: 'Start an RP session' },
        { cmd: '!erlc session end', desc: 'End current session' },
        { cmd: '!erlc session active', desc: 'View active session' },
        { cmd: '!erlc session history', desc: 'View session history' }
    ],
    'Starboard': [
        { cmd: '!starboard settings', desc: 'View starboard settings' },
        { cmd: '!starboard channel <#channel>', desc: 'Set starboard channel' },
        { cmd: '!starboard threshold <number>', desc: 'Set required reactions' },
        { cmd: '!starboard emoji <emoji>', desc: 'Set starboard emoji' },
        { cmd: '!starboard selfstar <on|off>', desc: 'Toggle self-starring' },
        { cmd: '!starboard ignore <#channel>', desc: 'Toggle channel ignore' }
    ]
};

bot.on('messageCreate', async (message) => {
    if (message.author.bot) return;

    let acted = false;
    try {
        acted = await processAutomod(message, bot);
    } catch (e) {
        console.error('Automod error:', e);
    }
    if (acted) return;

    if (!message.content.startsWith(PREFIX)) return;

    const args = message.content.slice(PREFIX.length).trim().split(/ +/);
    const command = args.shift().toLowerCase();

    try {
        if (command === 'help' || command === 'cmds') {
            const fields = Object.entries(HELP_CATEGORIES).map(([category, cmds]) => ({
                name: `📁 ${category}`,
                value: cmds.map(c => `\`${c.cmd}\` — ${c.desc}`).join('\n'),
                inline: false
            }));

            const mid = Math.ceil(fields.length / 2);
            await message.reply({
                embeds: [
                    {
                        color: 0x5555FF,
                        title: '📖 Bot Commands (1/2)',
                        fields: fields.slice(0, mid),
                        footer: { text: 'Page 1 of 2' }
                    },
                    {
                        color: 0x5555FF,
                        title: '📖 Bot Commands (2/2)',
                        fields: fields.slice(mid),
                        footer: { text: 'Page 2 of 2' }
                    }
                ]
            });
        }

        else if (command === 'ticket') await handleTicketCommand(message, args, bot);
        else if (command === 'claim') await handleClaimCommand(message, bot);
        else if (command === 'close') await handleCloseCommand(message, bot);
        else if (command === 'points') await handlePointsCommand(message, args, bot);
        else if (command === 'modlogs') await handleModlogsCommand(message, args);
        else if (command === 'automod') await handleAutomodCommand(message, args);
        else if (command === 'erlc') await handleErlcCommand(message, args, bot);
        else if (command === 'starboard') await handleStarboardCommand(message, args);
        else if (command === 'setlogchannel') {
            if (!message.member.roles.cache.has(ROLES.STAFF)) {
                return message.reply('Only staff can set the log channel.');
            }
            const channel = message.mentions.channels.first();
            if (!channel) return message.reply('Usage: `!setlogchannel <#channel>`');
            setModLogChannel(channel.id);
            return message.reply(`✅ Mod log channel set to ${channel}.`);
        }
    } catch (e) {
        console.error(`Command error (${command}):`, e);
        message.reply('An error occurred while processing that command.').catch(() => {});
    }
});

setupModLogEvents(bot);
setupStarboardEvents(bot);

bot.once('ready', async () => {
    console.log(`Logged in as ${bot.user.tag}`);
    await initDatabase();
    console.log('Database initialized');
    console.log('All modules loaded: Tickets, Points, ModLogs, AutoMod, ERLC, Starboard');
    console.log('Bot is ready!');
});

bot.login(TOKEN);
