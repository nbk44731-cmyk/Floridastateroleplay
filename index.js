import discordpkg from 'discord.js';
const { Client, GatewayIntentBits, Partials } = discordpkg;
import dotenv from 'dotenv';
dotenv.config();

import { PREFIX, BOT_OWNER_ID, GUILD_ID, ROLES } from './src/config.js';
import { initDatabase } from './src/database.js';
import { setupModLogEvents, handleModlogsCommand, setModLogChannel } from './src/modlogs.js';
import { handleTicketCommand, handleClaimCommand, handleCloseCommand, handleCloseRequestCommand, handleTicketButtonInteraction, handleTicketModalSubmit, handleTicketPanelCommand } from './src/tickets.js';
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
        { cmd: '!ticketpanel [title]', desc: 'Create a ticket panel with button (staff)' },
        { cmd: '!claim', desc: 'Claim an open ticket (staff)' },
        { cmd: '!close', desc: 'Close the current ticket' },
        { cmd: '!closerequest', desc: 'Request to close a ticket' }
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

        else if (command === 'ticket' || command === 'ticketpanel') await handleTicketPanelCommand(message, args, bot);
        else if (command === 'claim') await handleClaimCommand(message, bot);
        else if (command === 'close') await handleCloseCommand(message, bot);
        else if (command === 'closerequest') await handleCloseRequestCommand(message, bot);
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

bot.on('interactionCreate', async (interaction) => {
    if (interaction.isButton()) {
        if (interaction.customId.startsWith('ticket_')) {
            try {
                await handleTicketButtonInteraction(interaction, bot);
            } catch (e) {
                console.error('Button error:', e);
                if (!interaction.replied && !interaction.deferred) {
                    interaction.reply({ content: 'An error occurred.', ephemeral: true }).catch(() => {});
                }
            }
        }
        return;
    }

    if (interaction.isModalSubmit()) {
        if (interaction.customId === 'ticket_modal') {
            try {
                await handleTicketModalSubmit(interaction, bot);
            } catch (e) {
                console.error('Modal error:', e);
                if (!interaction.replied && !interaction.deferred) {
                    interaction.reply({ content: 'An error occurred.', ephemeral: true }).catch(() => {});
                }
            }
        }
        return;
    }

    if (!interaction.isChatInputCommand()) return;

    const fakeMessage = {
        author: interaction.user,
        member: interaction.member,
        guild: interaction.guild,
        channel: interaction.channel,
        mentions: {
            users: new Map(),
            channels: new Map(),
            roles: new Map()
        },
        reply: async (content) => {
            try {
                if (interaction.replied || interaction.deferred) {
                    return interaction.followUp(content);
                }
                return interaction.reply(content);
            } catch (e) {
                console.error('Slash reply error:', e.message);
            }
        },
        content: ''
    };

    const cmd = interaction.commandName;
    let args = [];

    try {
        if (cmd === 'help') {
            const fields = Object.entries(HELP_CATEGORIES).map(([category, cmds]) => ({
                name: `📁 ${category}`,
                value: cmds.map(c => `\`${c.cmd}\` — ${c.desc}`).join('\n'),
                inline: false
            }));
            const mid = Math.ceil(fields.length / 2);
            return interaction.reply({
                embeds: [
                    { color: 0x5555FF, title: '📖 Bot Commands (1/2)', fields: fields.slice(0, mid), footer: { text: 'Page 1 of 2' } },
                    { color: 0x5555FF, title: '📖 Bot Commands (2/2)', fields: fields.slice(mid), footer: { text: 'Page 2 of 2' } }
                ]
            });
        }

        if (cmd === 'ticket') {
            args = [interaction.options.getString('subject') || 'No subject'];
            await handleTicketCommand(fakeMessage, args, bot);
        }
        else if (cmd === 'claim') await handleClaimCommand(fakeMessage, bot);
        else if (cmd === 'close') await handleCloseCommand(fakeMessage, bot);
        else if (cmd === 'points') {
            const action = interaction.options.getString('action');
            const user = interaction.options.getUser('user');
            const amount = interaction.options.getInteger('amount');
            const reason = interaction.options.getString('reason');
            args = [action];
            if (user) {
                args.push(`<@${user.id}>`);
                fakeMessage.mentions.users.set(user.id, user);
            }
            if (amount) args.push(String(amount));
            if (reason) args.push(reason);
            await handlePointsCommand(fakeMessage, args, bot);
        }
        else if (cmd === 'modlogs') {
            const user = interaction.options.getUser('user');
            if (user) fakeMessage.mentions.users.set(user.id, user);
            fakeMessage.mentions.users.first = () => user;
            await handleModlogsCommand(fakeMessage, []);
        }
        else if (cmd === 'automod') {
            const action = interaction.options.getString('action');
            args = action ? action.split(' ') : [];
            await handleAutomodCommand(fakeMessage, args);
        }
        else if (cmd === 'erlc') {
            const action = interaction.options.getString('action');
            const extraArgs = interaction.options.getString('args');
            args = [action];
            if (extraArgs) args.push(...extraArgs.split(' '));
            await handleErlcCommand(fakeMessage, args, bot);
        }
        else if (cmd === 'starboard') {
            const action = interaction.options.getString('action');
            args = action ? action.split(' ') : [];
            await handleStarboardCommand(fakeMessage, args);
        }
        else if (cmd === 'setlogchannel') {
            const channel = interaction.options.getChannel('channel');
            if (!interaction.member.roles.cache.has(ROLES.STAFF)) {
                return interaction.reply('Only staff can set the log channel.');
            }
            setModLogChannel(channel.id);
            return interaction.reply(`✅ Mod log channel set to <#${channel.id}>.`);
        }
    } catch (e) {
        console.error(`Slash command error (${cmd}):`, e);
        const replyFn = interaction.replied || interaction.deferred ? interaction.followUp : interaction.reply;
        replyFn.call(interaction, 'An error occurred while processing that command.').catch(() => {});
    }
});

setupModLogEvents(bot);
setupStarboardEvents(bot);

bot.once('ready', async () => {
    console.log(`Logged in as ${bot.user.tag}`);
    await initDatabase();
    console.log('Database initialized');

    const slashCommands = [
        { name: 'help', description: 'Show all available commands' },
        { name: 'ticket', description: 'Open a support ticket', options: [{ name: 'subject', description: 'Ticket subject', type: 3, required: false }] },
        { name: 'claim', description: 'Claim an open ticket' },
        { name: 'close', description: 'Close the current ticket' },
        { name: 'points', description: 'Manage user points', options: [
            { name: 'action', description: 'add, remove, check, reset, or thresholds', type: 3, required: true },
            { name: 'user', description: 'Target user', type: 6, required: false },
            { name: 'amount', description: 'Point amount', type: 4, required: false },
            { name: 'reason', description: 'Reason', type: 3, required: false }
        ]},
        { name: 'modlogs', description: 'View mod logs for a user', options: [{ name: 'user', description: 'Target user', type: 6, required: true }] },
        { name: 'automod', description: 'Manage auto-moderation settings', options: [{ name: 'action', description: 'Subcommand (toggle, words, links, spam, caps, mentions)', type: 3, required: false }] },
        { name: 'erlc', description: 'ERLC server commands', options: [
            { name: 'action', description: 'Subcommand (server, players, command, kick, ban, etc)', type: 3, required: true },
            { name: 'args', description: 'Additional arguments', type: 3, required: false }
        ]},
        { name: 'starboard', description: 'Manage starboard settings', options: [{ name: 'action', description: 'Subcommand (settings, channel, threshold, emoji, selfstar, ignore)', type: 3, required: false }] },
        { name: 'setlogchannel', description: 'Set the mod log channel', options: [{ name: 'channel', description: 'Channel for mod logs', type: 7, required: true }] }
    ];

    try {
        await bot.application.commands.set(slashCommands);
        console.log(`Registered ${slashCommands.length} slash commands`);
    } catch (e) {
        console.error('Failed to register slash commands:', e.message);
    }

    console.log('All modules loaded: Tickets, Points, ModLogs, AutoMod, ERLC, Starboard');
    console.log('Bot is ready!');
});

bot.login(TOKEN);
