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
import { handleAfkCommand, handleAfkCheck, handleRemindmeCommand, startReminderInterval } from './src/afk.js';
import { handleWelcomeCommand, handleLeaveCommand, setupWelcomeEvents } from './src/welcome.js';
import { initLevelTables, handleXpGain, handleRankCommand, handleLeaderboardCommand, handleSetXpCommand, handleLevelRoleCommand, handleLevelRolesCommand } from './src/levels.js';
import { handleGiveawayCommand, handleGiveawayButton, setupGiveawayInterval } from './src/giveaways.js';
import { handlePollCommand, handleQuickPollCommand, handlePollResultsCommand } from './src/polls.js';
import { handleSuggestCommand, handleApproveCommand, handleDenyCommand, handleSuggestionsCommand, ensureSuggestionsColumns } from './src/suggestions.js';
import { initApplicationTables, handleAppSetup, handleApply, handleAppReview, handleAppList, handleAppTemplates, handleApplicationButton } from './src/applications.js';
import { handleShiftCommand } from './src/shifts.js';
import { setupSnipeListeners, handleUtilityCommand } from './src/utility.js';
import { handleFunCommand } from './src/fun.js';
import { handleReactionRoleCommand, handleReactionRoleReactionAdd, handleReactionRoleButtonInteraction } from './src/reactionroles.js';
import { handleAnnounceCommand, handleAnnounceDMCommand, handleEmbedBuilderCommand, handleEditMsgCommand, handleRulesCommand } from './src/announce.js';
import { startDashboard } from './src/dashboard.js';
import { initCasesTable, handleWarnCommand, handleKickCommand, handleBanCommand, handleBoloCommand, handleCaseCommand, handleCasesCommand, handleEditCaseCommand, handleDeleteCaseCommand, handleTimeoutCommand, handleUntimeoutCommand, handleSoftbanCommand, handleUnbanCommand } from './src/cases.js';
import { initLogTables, setupLoggingEvents, handleLoggingCommand } from './src/logging.js';
import { initAntiRaidTable, setupAntiRaid, handleAntiRaidCommand } from './src/antiraid.js';
import { initInviteTable, setupInviteTracking, handleInvitesCommand, handleInviteTopCommand } from './src/invites.js';
import { handleRoleCommand, handleNickCommand, handleLockdownCommand } from './src/utility.js';

const TOKEN = process.env.DISCORD_TOKEN;

const bot = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildBans,
        GatewayIntentBits.GuildMessageReactions,
        GatewayIntentBits.DirectMessages,
        GatewayIntentBits.GuildPresences,
        GatewayIntentBits.GuildVoiceStates,
        GatewayIntentBits.GuildInvites,
        GatewayIntentBits.GuildEmojisAndStickers
    ],
    partials: [Partials.Message, Partials.Channel, Partials.Reaction, Partials.User]
});

const UTILITY_COMMANDS = ['userinfo', 'serverinfo', 'avatar', 'banner', 'roleinfo', 'purge', 'lock', 'unlock', 'slowmode', 'snipe', 'editsnipe', 'whois', 'membercount', 'ping', 'uptime', 'say', 'embed'];
const FUN_COMMANDS = ['8ball', 'coinflip', 'roll', 'rps', 'rate', 'choose', 'reverse', 'mock', 'hack', 'wanted', 'ship', 'fact'];
const SHIFT_COMMANDS = ['duty', 'clockin', 'offduty', 'clockout', 'shifttime', 'shifttop', 'loa'];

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
    'Cases & Moderation': [
        { cmd: '!warn <@user> [reason]', desc: 'Warn a user (staff)' },
        { cmd: '!kick <@user> [reason]', desc: 'Kick a user (staff)' },
        { cmd: '!ban <@user> [reason]', desc: 'Ban a user (staff)' },
        { cmd: '!bolo <@user> [reason]', desc: 'Create a Ban BOLO (staff)' },
        { cmd: '!timeout <@user> <duration> [reason]', desc: 'Timeout a user (staff)' },
        { cmd: '!untimeout <@user>', desc: 'Remove timeout (staff)' },
        { cmd: '!softban <@user> [reason]', desc: 'Softban to clear messages (staff)' },
        { cmd: '!unban <user_id> [reason]', desc: 'Unban a user (staff)' },
        { cmd: '!case <id>', desc: 'View a specific case' },
        { cmd: '!cases <@user>', desc: 'View all cases for a user' },
        { cmd: '!editcase <id> <reason>', desc: 'Edit a case reason (staff)' },
        { cmd: '!delcase <id>', desc: 'Delete a case (staff)' },
        { cmd: '!role give/take <@user> <@role>', desc: 'Add/remove role (staff)' },
        { cmd: '!nick <@user> <nickname|reset>', desc: 'Change nickname (staff)' },
        { cmd: '!lockdown start/end [reason]', desc: 'Server lockdown (staff)' }
    ],
    'Logging': [
        { cmd: '!logging <category> <#channel>', desc: 'Set log channel (staff)' },
        { cmd: '!logging disable <category>', desc: 'Disable a log category (staff)' },
        { cmd: '!logging status', desc: 'View logging configuration' },
        { cmd: 'Categories:', desc: 'messages, members, voice, server, moderation' }
    ],
    'Mod Logs': [
        { cmd: '!modlogs <@user>', desc: 'View mod logs for a user' },
        { cmd: '!setlogchannel <#channel>', desc: 'Set the mod log channel (staff)' }
    ],
    'Anti-Raid': [
        { cmd: '!antiraid enable/disable', desc: 'Toggle anti-raid (staff)' },
        { cmd: '!antiraid settings', desc: 'View anti-raid settings' },
        { cmd: '!antiraid threshold <joins> <seconds>', desc: 'Set detection threshold' },
        { cmd: '!antiraid autokick on/off', desc: 'Auto-kick during raids' },
        { cmd: '!antiraid cooldown <minutes>', desc: 'Set cooldown period' }
    ],
    'Invite Tracking': [
        { cmd: '!invites [@user]', desc: 'View invite stats' },
        { cmd: '!invitetop', desc: 'Top inviters leaderboard' }
    ],
    'Auto-Mod': [
        { cmd: '!automod', desc: 'View automod settings' },
        { cmd: '!automod toggle <feature>', desc: 'Toggle a feature' },
        { cmd: '!automod words <add|remove|list> [word]', desc: 'Manage word filter' },
        { cmd: '!automod links <whitelist|list> [domain]', desc: 'Manage link filter' },
        { cmd: '!automod spam <count> <seconds>', desc: 'Set spam threshold' },
        { cmd: '!automod caps <percentage> [minLen]', desc: 'Set caps threshold' },
        { cmd: '!automod mentions <max>', desc: 'Set mention limit' }
    ],
    'ERLC': [
        { cmd: '!erlc server', desc: 'View server info' },
        { cmd: '!erlc players', desc: 'View online players' },
        { cmd: '!erlc command <:cmd>', desc: 'Execute ERLC command' },
        { cmd: '!erlc kick/ban <user> <reason>', desc: 'Kick/ban a player' },
        { cmd: '!erlc message/pm <text>', desc: 'Send message' },
        { cmd: '!erlc killlogs/commandlogs/modcalls/bans', desc: 'View logs' },
        { cmd: '!erlc autolog start/stop/channel/interval', desc: 'Auto-logging' },
        { cmd: '!erlc watch/unwatch/watchlist', desc: 'Watchlist' },
        { cmd: '!erlc session start/end/active/history', desc: 'Sessions' }
    ],
    'Starboard': [
        { cmd: '!starboard settings', desc: 'View starboard settings' },
        { cmd: '!starboard channel/threshold/emoji/selfstar/ignore', desc: 'Configure starboard' }
    ],
    'Leveling': [
        { cmd: '!rank [@user]', desc: 'View rank card with XP & level' },
        { cmd: '!leaderboard / !lb', desc: 'Top 10 XP leaderboard' },
        { cmd: '!setxp <@user> <amount>', desc: 'Set user XP (staff)' },
        { cmd: '!levelrole <level> <@role>', desc: 'Set auto-role for level (staff)' },
        { cmd: '!levelroles', desc: 'View level role rewards' }
    ],
    'AFK & Reminders': [
        { cmd: '!afk [reason]', desc: 'Set yourself as AFK' },
        { cmd: '!remindme <time> <message>', desc: 'Set a reminder (e.g. 30m, 2h, 1d)' }
    ],
    'Welcome & Leave': [
        { cmd: '!welcome channel/message/autorole/toggle', desc: 'Configure welcome system (staff)' },
        { cmd: '!leave channel/message', desc: 'Configure leave messages (staff)' }
    ],
    'Giveaways': [
        { cmd: '!giveaway start <time> <winners> <prize>', desc: 'Start a giveaway (staff)' },
        { cmd: '!giveaway end [msg_id]', desc: 'End giveaway early (staff)' },
        { cmd: '!giveaway reroll [msg_id]', desc: 'Reroll winners (staff)' },
        { cmd: '!giveaway list', desc: 'List active giveaways' }
    ],
    'Polls': [
        { cmd: '!poll <question> | <opt1> | <opt2> ...', desc: 'Create a poll (up to 10 options)' },
        { cmd: '!quickpoll <question>', desc: 'Quick yes/no poll' },
        { cmd: '!pollresults <message_id>', desc: 'View poll results' }
    ],
    'Suggestions': [
        { cmd: '!suggest <suggestion>', desc: 'Submit a suggestion' },
        { cmd: '!approve <id> [reason]', desc: 'Approve suggestion (staff)' },
        { cmd: '!deny <id> [reason]', desc: 'Deny suggestion (staff)' },
        { cmd: '!suggestions', desc: 'View your pending suggestions' }
    ],
    'Applications': [
        { cmd: '!appsetup <name> | <q1> | <q2>...', desc: 'Create app template (staff)' },
        { cmd: '!apply <type>', desc: 'Apply via DM questions' },
        { cmd: '!appreview <id> approve/deny [reason]', desc: 'Review application (staff)' },
        { cmd: '!applist [status]', desc: 'List applications (staff)' },
        { cmd: '!apptemplates', desc: 'View available applications' }
    ],
    'Shifts & LOA': [
        { cmd: '!duty / !clockin', desc: 'Start a shift' },
        { cmd: '!offduty / !clockout', desc: 'End your shift' },
        { cmd: '!shifttime [@user]', desc: 'View shift time stats' },
        { cmd: '!shifttop', desc: 'Shift time leaderboard' },
        { cmd: '!loa request <start> <end> <reason>', desc: 'Request LOA' },
        { cmd: '!loa approve/deny <id> [reason]', desc: 'Review LOA (staff)' },
        { cmd: '!loa list / !loa active', desc: 'View LOAs' }
    ],
    'Reaction Roles': [
        { cmd: '!rr create <title>', desc: 'Create reaction role panel (staff)' },
        { cmd: '!rr add <msg_id> <emoji> <@role>', desc: 'Add role mapping (staff)' },
        { cmd: '!rr remove <msg_id> <emoji>', desc: 'Remove mapping (staff)' },
        { cmd: '!rr list', desc: 'List all panels' }
    ],
    'Announcements': [
        { cmd: '!announce <#ch> <message>', desc: 'Send announcement (staff)' },
        { cmd: '!announcedm <@role> <message>', desc: 'DM role members (staff)' },
        { cmd: '!embedbuilder', desc: 'Interactive embed builder (staff)' },
        { cmd: '!editmsg <ch_id> <msg_id> <text>', desc: 'Edit bot message (staff)' },
        { cmd: '!rules [#channel]', desc: 'Post rules embed (staff)' }
    ],
    'Utility': [
        { cmd: '!userinfo / !whois [@user]', desc: 'User information' },
        { cmd: '!serverinfo', desc: 'Server information' },
        { cmd: '!avatar / !banner [@user]', desc: 'Show avatar or banner' },
        { cmd: '!roleinfo <@role>', desc: 'Role information' },
        { cmd: '!purge <1-100>', desc: 'Bulk delete messages (staff)' },
        { cmd: '!lock / !unlock [#channel]', desc: 'Lock/unlock channel (staff)' },
        { cmd: '!slowmode <seconds>', desc: 'Set slowmode (staff)' },
        { cmd: '!nick <@user> <name>', desc: 'Change nickname (staff)' },
        { cmd: '!snipe / !editsnipe', desc: 'Show deleted/edited message' },
        { cmd: '!membercount', desc: 'Member count breakdown' },
        { cmd: '!ping / !uptime', desc: 'Bot latency & uptime' },
        { cmd: '!say / !embed', desc: 'Send message/embed (staff)' }
    ],
    'Fun': [
        { cmd: '!8ball <question>', desc: 'Magic 8-ball' },
        { cmd: '!coinflip / !roll [sides]', desc: 'Flip coin or roll dice' },
        { cmd: '!rps <choice>', desc: 'Rock paper scissors' },
        { cmd: '!rate / !choose / !ship', desc: 'Rate, choose, or ship' },
        { cmd: '!reverse / !mock <text>', desc: 'Text transformations' },
        { cmd: '!hack / !wanted <@user>', desc: 'Fun user commands' },
        { cmd: '!fact', desc: 'Random fun fact' }
    ]
};

bot.on('messageCreate', async (message) => {
    if (message.author.bot) return;

    try {
        await handleAfkCheck(message);
    } catch (e) {
        console.error('AFK check error:', e);
    }

    try {
        await handleXpGain(message);
    } catch (e) {
        console.error('XP gain error:', e);
    }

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

            const pageSize = Math.ceil(fields.length / 3);
            const embeds = [];
            for (let i = 0; i < 3; i++) {
                const pageFields = fields.slice(i * pageSize, (i + 1) * pageSize);
                if (pageFields.length === 0) break;
                embeds.push({
                    color: 0x5555FF,
                    title: `📖 Bot Commands (${i + 1}/${Math.min(3, Math.ceil(fields.length / pageSize))})`,
                    fields: pageFields,
                    footer: { text: `Page ${i + 1} | Florida State Roleplay` }
                });
            }
            await message.reply({ embeds });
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
        else if (command === 'afk') await handleAfkCommand(message, args);
        else if (command === 'remindme' || command === 'remind') await handleRemindmeCommand(message, args);
        else if (command === 'welcome') await handleWelcomeCommand(message, args);
        else if (command === 'leave') await handleLeaveCommand(message, args);
        else if (command === 'rank') await handleRankCommand(message, args);
        else if (command === 'leaderboard' || command === 'lb') await handleLeaderboardCommand(message);
        else if (command === 'setxp') await handleSetXpCommand(message, args);
        else if (command === 'levelrole') await handleLevelRoleCommand(message, args);
        else if (command === 'levelroles') await handleLevelRolesCommand(message);
        else if (command === 'giveaway' || command === 'gw') await handleGiveawayCommand(message, args, bot);
        else if (command === 'poll') await handlePollCommand(message, args);
        else if (command === 'quickpoll') await handleQuickPollCommand(message, args);
        else if (command === 'pollresults') await handlePollResultsCommand(message, args);
        else if (command === 'suggest') await handleSuggestCommand(message, args);
        else if (command === 'approve') await handleApproveCommand(message, args);
        else if (command === 'deny') await handleDenyCommand(message, args);
        else if (command === 'suggestions') await handleSuggestionsCommand(message, args);
        else if (command === 'appsetup') await handleAppSetup(message, args);
        else if (command === 'apply') await handleApply(message, args);
        else if (command === 'appreview') await handleAppReview(message, args);
        else if (command === 'applist') await handleAppList(message, args);
        else if (command === 'apptemplates') await handleAppTemplates(message);
        else if (command === 'warn') await handleWarnCommand(message, args, bot);
        else if (command === 'kick') await handleKickCommand(message, args, bot);
        else if (command === 'ban') await handleBanCommand(message, args, bot);
        else if (command === 'bolo') await handleBoloCommand(message, args, bot);
        else if (command === 'case') await handleCaseCommand(message, args, bot);
        else if (command === 'cases') await handleCasesCommand(message, args, bot);
        else if (command === 'editcase') await handleEditCaseCommand(message, args, bot);
        else if (command === 'delcase') await handleDeleteCaseCommand(message, args, bot);
        else if (command === 'timeout' || command === 'mute') await handleTimeoutCommand(message, args, bot);
        else if (command === 'untimeout' || command === 'unmute') await handleUntimeoutCommand(message, args, bot);
        else if (command === 'softban') await handleSoftbanCommand(message, args, bot);
        else if (command === 'unban') await handleUnbanCommand(message, args, bot);
        else if (command === 'role') await handleRoleCommand(message, args);
        else if (command === 'nick') await handleNickCommand(message, args);
        else if (command === 'lockdown') await handleLockdownCommand(message, args);
        else if (command === 'logging') await handleLoggingCommand(message, args);
        else if (command === 'antiraid') await handleAntiRaidCommand(message, args);
        else if (command === 'invites') await handleInvitesCommand(message, args);
        else if (command === 'invitetop') await handleInviteTopCommand(message);
        else if (command === 'rr') await handleReactionRoleCommand(message, args, bot);
        else if (command === 'announce') await handleAnnounceCommand(message, args);
        else if (command === 'announcedm') await handleAnnounceDMCommand(message, args);
        else if (command === 'embedbuilder') await handleEmbedBuilderCommand(message);
        else if (command === 'editmsg') await handleEditMsgCommand(message, args);
        else if (command === 'rules') await handleRulesCommand(message, args);
        else if (command === 'dashboard') {
            if (!message.member.roles.cache.has(ROLES.STAFF)) {
                return message.reply('Only staff can use this command.');
            }
            const dashboardUrl = `https://${process.env.REPLIT_DEV_DOMAIN || process.env.REPL_SLUG + '.replit.app'}`;
            await message.reply({
                embeds: [{
                    color: 0x5555FF,
                    title: '📊 Dashboard',
                    description: `Access the server dashboard here:\n**[Open Dashboard](${dashboardUrl})**`,
                    fields: [{ name: 'URL', value: dashboardUrl, inline: false }],
                    footer: { text: 'Florida State Roleplay' },
                    timestamp: new Date().toISOString()
                }]
            });
        }
        else if (SHIFT_COMMANDS.includes(command)) await handleShiftCommand(message, command, args, bot);
        else if (UTILITY_COMMANDS.includes(command)) await handleUtilityCommand(command, message, args, bot);
        else if (FUN_COMMANDS.includes(command)) await handleFunCommand(message, command, args);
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
        try {
            if (interaction.customId.startsWith('ticket_')) {
                await handleTicketButtonInteraction(interaction, bot);
                return;
            }
            if (interaction.customId.startsWith('giveaway_')) {
                await handleGiveawayButton(interaction, bot);
                return;
            }
            if (interaction.customId.startsWith('app_')) {
                await handleApplicationButton(interaction);
                return;
            }
            if (interaction.customId.startsWith('rr_')) {
                await handleReactionRoleButtonInteraction(interaction);
                return;
            }
        } catch (e) {
            console.error('Button error:', e);
            if (!interaction.replied && !interaction.deferred) {
                interaction.reply({ content: 'An error occurred.', ephemeral: true }).catch(() => {});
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

    const makeCollection = () => {
        const map = new Map();
        map.first = () => map.values().next().value || null;
        return map;
    };
    const fakeMessage = {
        author: interaction.user,
        member: interaction.member,
        guild: interaction.guild,
        channel: interaction.channel,
        client: bot,
        mentions: {
            users: makeCollection(),
            channels: makeCollection(),
            roles: makeCollection(),
            members: makeCollection()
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
        delete: async () => {},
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
            const pageSize = Math.ceil(fields.length / 3);
            const embeds = [];
            for (let i = 0; i < 3; i++) {
                const pageFields = fields.slice(i * pageSize, (i + 1) * pageSize);
                if (pageFields.length === 0) break;
                embeds.push({ color: 0x5555FF, title: `📖 Bot Commands (${i + 1}/${Math.min(3, Math.ceil(fields.length / pageSize))})`, fields: pageFields, footer: { text: `Page ${i + 1}` } });
            }
            return interaction.reply({ embeds });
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
        else if (cmd === 'rank') {
            const user = interaction.options.getUser('user');
            if (user) {
                fakeMessage.mentions.users.set(user.id, user);
                args = [`<@${user.id}>`];
            }
            await handleRankCommand(fakeMessage, args);
        }
        else if (cmd === 'leaderboard') await handleLeaderboardCommand(fakeMessage);
        else if (cmd === 'giveaway') {
            const action = interaction.options.getString('action');
            const extra = interaction.options.getString('args');
            args = [action];
            if (extra) args.push(...extra.split(' '));
            await handleGiveawayCommand(fakeMessage, args, bot);
        }
        else if (cmd === 'suggest') {
            const text = interaction.options.getString('text');
            args = text ? text.split(' ') : [];
            await handleSuggestCommand(fakeMessage, args);
        }
        else if (cmd === 'apply') {
            const type = interaction.options.getString('type');
            args = type ? type.split(' ') : [];
            await handleApply(fakeMessage, args);
        }
        else if (cmd === 'duty') await handleShiftCommand(fakeMessage, 'duty', [], bot);
        else if (cmd === 'offduty') await handleShiftCommand(fakeMessage, 'offduty', [], bot);
        else if (cmd === 'shifttime') {
            const user = interaction.options.getUser('user');
            if (user) {
                fakeMessage.mentions.users.set(user.id, user);
                args = [`<@${user.id}>`];
            }
            await handleShiftCommand(fakeMessage, 'shifttime', args, bot);
        }
        else if (cmd === 'shifttop') {
            await handleShiftCommand(fakeMessage, 'shifttop', [], bot);
        }
        else if (cmd === 'loa') {
            const sub = interaction.options.getString('action');
            const loaArgs = interaction.options.getString('args');
            args = [sub];
            if (loaArgs) args.push(...loaArgs.split(' '));
            await handleShiftCommand(fakeMessage, 'loa', args, bot);
        }
        else if (cmd === 'dashboard') {
            if (!interaction.member.roles.cache.has(ROLES.STAFF)) {
                return interaction.reply({ content: 'Only staff can use this command.', ephemeral: true });
            }
            const dashboardUrl = `https://${process.env.REPLIT_DEV_DOMAIN || process.env.REPL_SLUG + '.replit.app'}`;
            return interaction.reply({
                embeds: [{
                    color: 0x5555FF,
                    title: '📊 Dashboard',
                    description: `Access the server dashboard here:\n**[Open Dashboard](${dashboardUrl})**`,
                    fields: [{ name: 'URL', value: dashboardUrl, inline: false }],
                    footer: { text: 'Florida State Roleplay' },
                    timestamp: new Date().toISOString()
                }],
                ephemeral: true
            });
        }
        else if (cmd === 'warn') {
            const user = interaction.options.getUser('user');
            const reason = interaction.options.getString('reason');
            if (user) fakeMessage.mentions.users.set(user.id, user);
            fakeMessage.mentions.users.first = () => user;
            args = [`<@${user.id}>`];
            if (reason) args.push(reason);
            await handleWarnCommand(fakeMessage, args, bot);
        }
        else if (cmd === 'kick') {
            const user = interaction.options.getUser('user');
            const reason = interaction.options.getString('reason');
            if (user) fakeMessage.mentions.users.set(user.id, user);
            fakeMessage.mentions.users.first = () => user;
            args = [`<@${user.id}>`];
            if (reason) args.push(reason);
            await handleKickCommand(fakeMessage, args, bot);
        }
        else if (cmd === 'ban') {
            const user = interaction.options.getUser('user');
            const reason = interaction.options.getString('reason');
            if (user) fakeMessage.mentions.users.set(user.id, user);
            fakeMessage.mentions.users.first = () => user;
            args = [`<@${user.id}>`];
            if (reason) args.push(reason);
            await handleBanCommand(fakeMessage, args, bot);
        }
        else if (cmd === 'bolo') {
            const user = interaction.options.getUser('user');
            const reason = interaction.options.getString('reason');
            if (user) fakeMessage.mentions.users.set(user.id, user);
            fakeMessage.mentions.users.first = () => user;
            args = [`<@${user.id}>`];
            if (reason) args.push(reason);
            await handleBoloCommand(fakeMessage, args, bot);
        }
        else if (cmd === 'case') {
            const id = interaction.options.getInteger('id');
            args = [String(id)];
            await handleCaseCommand(fakeMessage, args, bot);
        }
        else if (cmd === 'cases') {
            const user = interaction.options.getUser('user');
            if (user) fakeMessage.mentions.users.set(user.id, user);
            fakeMessage.mentions.users.first = () => user;
            await handleCasesCommand(fakeMessage, [], bot);
        }
        else if (cmd === 'editcase') {
            const id = interaction.options.getInteger('id');
            const reason = interaction.options.getString('reason');
            args = [String(id), reason];
            await handleEditCaseCommand(fakeMessage, args, bot);
        }
        else if (cmd === 'delcase') {
            const id = interaction.options.getInteger('id');
            args = [String(id)];
            await handleDeleteCaseCommand(fakeMessage, args, bot);
        }
        else if (cmd === 'timeout') {
            const user = interaction.options.getUser('user');
            const duration = interaction.options.getString('duration');
            const reason = interaction.options.getString('reason');
            if (user) fakeMessage.mentions.users.set(user.id, user);
            fakeMessage.mentions.users.first = () => user;
            args = [`<@${user.id}>`, duration];
            if (reason) args.push(reason);
            await handleTimeoutCommand(fakeMessage, args, bot);
        }
        else if (cmd === 'untimeout') {
            const user = interaction.options.getUser('user');
            if (user) fakeMessage.mentions.users.set(user.id, user);
            fakeMessage.mentions.users.first = () => user;
            args = [`<@${user.id}>`];
            await handleUntimeoutCommand(fakeMessage, args, bot);
        }
        else if (cmd === 'softban') {
            const user = interaction.options.getUser('user');
            const reason = interaction.options.getString('reason');
            if (user) fakeMessage.mentions.users.set(user.id, user);
            fakeMessage.mentions.users.first = () => user;
            args = [`<@${user.id}>`];
            if (reason) args.push(reason);
            await handleSoftbanCommand(fakeMessage, args, bot);
        }
        else if (cmd === 'unban') {
            const userId = interaction.options.getString('user_id');
            const reason = interaction.options.getString('reason');
            args = [userId];
            if (reason) args.push(reason);
            await handleUnbanCommand(fakeMessage, args, bot);
        }
        else if (cmd === 'role') {
            const action = interaction.options.getString('action');
            const user = interaction.options.getUser('user');
            const role = interaction.options.getRole('role');
            if (user) {
                fakeMessage.mentions.users.set(user.id, user);
                const member = interaction.guild.members.cache.get(user.id) || await interaction.guild.members.fetch(user.id).catch(() => null);
                if (member) fakeMessage.mentions.members.set(user.id, member);
                fakeMessage.mentions.members.first = () => member;
            }
            if (role) fakeMessage.mentions.roles.set(role.id, role);
            args = [action, `<@${user.id}>`, `<@&${role.id}>`];
            await handleRoleCommand(fakeMessage, args);
        }
        else if (cmd === 'nick') {
            const user = interaction.options.getUser('user');
            const nickname = interaction.options.getString('nickname');
            if (user) {
                fakeMessage.mentions.users.set(user.id, user);
                const member = interaction.guild.members.cache.get(user.id) || await interaction.guild.members.fetch(user.id).catch(() => null);
                if (member) fakeMessage.mentions.members.set(user.id, member);
                fakeMessage.mentions.members.first = () => member;
            }
            args = [`<@${user.id}>`, nickname];
            await handleNickCommand(fakeMessage, args);
        }
        else if (cmd === 'lockdown') {
            const action = interaction.options.getString('action');
            const reason = interaction.options.getString('reason');
            args = [action];
            if (reason) args.push(reason);
            await handleLockdownCommand(fakeMessage, args);
        }
        else if (cmd === 'logging') {
            const category = interaction.options.getString('category');
            const channel = interaction.options.getChannel('channel');
            if (category === 'status') {
                args = ['status'];
            } else if (!channel) {
                args = ['disable', category];
            } else {
                fakeMessage.mentions.channels.set(channel.id, channel);
                fakeMessage.mentions.channels.first = () => channel;
                args = [category];
            }
            await handleLoggingCommand(fakeMessage, args);
        }
        else if (cmd === 'antiraid') {
            const action = interaction.options.getString('action');
            const extra = interaction.options.getString('args');
            args = [action];
            if (extra) args.push(...extra.split(' '));
            await handleAntiRaidCommand(fakeMessage, args);
        }
        else if (cmd === 'invites') {
            const user = interaction.options.getUser('user');
            if (user) {
                fakeMessage.mentions.users.set(user.id, user);
                args = [`<@${user.id}>`];
            }
            await handleInvitesCommand(fakeMessage, args);
        }
        else if (cmd === 'invitetop') {
            await handleInviteTopCommand(fakeMessage);
        }
        else if (cmd === 'userinfo') {
            const user = interaction.options.getUser('user');
            if (user) {
                fakeMessage.mentions.users.set(user.id, user);
                args = [`<@${user.id}>`];
            }
            await handleUtilityCommand('userinfo', fakeMessage, args, bot);
        }
        else if (cmd === 'serverinfo') {
            await handleUtilityCommand('serverinfo', fakeMessage, [], bot);
        }
        else if (cmd === 'avatar') {
            const user = interaction.options.getUser('user');
            if (user) {
                fakeMessage.mentions.users.set(user.id, user);
                args = [`<@${user.id}>`];
            }
            await handleUtilityCommand('avatar', fakeMessage, args, bot);
        }
        else if (cmd === 'purge') {
            const amount = interaction.options.getInteger('amount');
            const user = interaction.options.getUser('user');
            args = [String(amount)];
            if (user) {
                fakeMessage.mentions.users.set(user.id, user);
                args.push(`<@${user.id}>`);
            }
            await handleUtilityCommand('purge', fakeMessage, args, bot);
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

bot.on('messageReactionAdd', async (reaction, user) => {
    try {
        await handleReactionRoleReactionAdd(reaction, user, bot);
    } catch (e) {
        console.error('Reaction role error:', e);
    }
});

setupModLogEvents(bot);
setupStarboardEvents(bot);
setupWelcomeEvents(bot);
setupSnipeListeners(bot);
setupLoggingEvents(bot);
setupAntiRaid(bot);

bot.once('ready', async () => {
    console.log(`Logged in as ${bot.user.tag}`);
    await initDatabase();
    await initLevelTables();
    await initApplicationTables();
    await ensureSuggestionsColumns();
    await initCasesTable();
    await initLogTables();
    await initAntiRaidTable();
    await initInviteTable();
    console.log('Database initialized');

    startReminderInterval(bot);
    setupGiveawayInterval(bot);
    setupInviteTracking(bot);
    startDashboard(bot);
    console.log('Background intervals started, dashboard running on port 5000');

    const slashCommands = [
        { name: 'help', description: 'Show all available commands' },
        { name: 'ticket', description: 'Create a ticket panel', options: [{ name: 'subject', description: 'Panel title', type: 3, required: false }] },
        { name: 'claim', description: 'Claim an open ticket' },
        { name: 'close', description: 'Close the current ticket' },
        { name: 'points', description: 'Manage user points', options: [
            { name: 'action', description: 'add, remove, check, reset, or thresholds', type: 3, required: true },
            { name: 'user', description: 'Target user', type: 6, required: false },
            { name: 'amount', description: 'Point amount', type: 4, required: false },
            { name: 'reason', description: 'Reason', type: 3, required: false }
        ]},
        { name: 'modlogs', description: 'View mod logs for a user', options: [{ name: 'user', description: 'Target user', type: 6, required: true }] },
        { name: 'automod', description: 'Manage auto-moderation', options: [{ name: 'action', description: 'Subcommand', type: 3, required: false }] },
        { name: 'erlc', description: 'ERLC server commands', options: [
            { name: 'action', description: 'Subcommand', type: 3, required: true },
            { name: 'args', description: 'Additional arguments', type: 3, required: false }
        ]},
        { name: 'starboard', description: 'Manage starboard', options: [{ name: 'action', description: 'Subcommand', type: 3, required: false }] },
        { name: 'rank', description: 'View your rank card', options: [{ name: 'user', description: 'User to check', type: 6, required: false }] },
        { name: 'leaderboard', description: 'View XP leaderboard' },
        { name: 'giveaway', description: 'Manage giveaways', options: [
            { name: 'action', description: 'start, end, reroll, or list', type: 3, required: true },
            { name: 'args', description: 'Additional arguments', type: 3, required: false }
        ]},
        { name: 'suggest', description: 'Submit a suggestion', options: [{ name: 'text', description: 'Your suggestion', type: 3, required: true }] },
        { name: 'apply', description: 'Apply for a position', options: [{ name: 'type', description: 'Application type', type: 3, required: true }] },
        { name: 'duty', description: 'Clock in for a shift' },
        { name: 'offduty', description: 'Clock out from your shift' },
        { name: 'shifttime', description: 'View shift time stats', options: [
            { name: 'user', description: 'User to check', type: 6, required: false }
        ]},
        { name: 'shifttop', description: 'Weekly shift leaderboard' },
        { name: 'loa', description: 'Leave of Absence management', options: [
            { name: 'action', description: 'request, approve, deny, list, or active', type: 3, required: true },
            { name: 'args', description: 'Additional arguments (e.g. dates and reason)', type: 3, required: false }
        ]},
        { name: 'dashboard', description: 'Get the dashboard URL (staff only)' },
        { name: 'setlogchannel', description: 'Set the mod log channel', options: [{ name: 'channel', description: 'Channel', type: 7, required: true }] },
        { name: 'warn', description: 'Warn a user', options: [
            { name: 'user', description: 'User to warn', type: 6, required: true },
            { name: 'reason', description: 'Reason for warning', type: 3, required: false }
        ]},
        { name: 'kick', description: 'Kick a user', options: [
            { name: 'user', description: 'User to kick', type: 6, required: true },
            { name: 'reason', description: 'Reason for kick', type: 3, required: false }
        ]},
        { name: 'ban', description: 'Ban a user', options: [
            { name: 'user', description: 'User to ban', type: 6, required: true },
            { name: 'reason', description: 'Reason for ban', type: 3, required: false }
        ]},
        { name: 'bolo', description: 'Create a Ban BOLO for a user', options: [
            { name: 'user', description: 'User to BOLO', type: 6, required: true },
            { name: 'reason', description: 'Reason for BOLO', type: 3, required: false }
        ]},
        { name: 'case', description: 'View a specific case', options: [
            { name: 'id', description: 'Case ID to look up', type: 4, required: true }
        ]},
        { name: 'cases', description: 'View all cases for a user', options: [
            { name: 'user', description: 'User to check', type: 6, required: true }
        ]},
        { name: 'editcase', description: 'Edit a case reason', options: [
            { name: 'id', description: 'Case ID', type: 4, required: true },
            { name: 'reason', description: 'New reason', type: 3, required: true }
        ]},
        { name: 'delcase', description: 'Delete a case', options: [
            { name: 'id', description: 'Case ID to delete', type: 4, required: true }
        ]},
        { name: 'timeout', description: 'Timeout a user', options: [
            { name: 'user', description: 'User to timeout', type: 6, required: true },
            { name: 'duration', description: 'Duration (e.g. 5m, 1h, 1d)', type: 3, required: true },
            { name: 'reason', description: 'Reason for timeout', type: 3, required: false }
        ]},
        { name: 'untimeout', description: 'Remove timeout from a user', options: [
            { name: 'user', description: 'User to untimeout', type: 6, required: true }
        ]},
        { name: 'softban', description: 'Softban a user (ban+unban to clear messages)', options: [
            { name: 'user', description: 'User to softban', type: 6, required: true },
            { name: 'reason', description: 'Reason for softban', type: 3, required: false }
        ]},
        { name: 'unban', description: 'Unban a user', options: [
            { name: 'user_id', description: 'User ID to unban', type: 3, required: true },
            { name: 'reason', description: 'Reason for unban', type: 3, required: false }
        ]},
        { name: 'role', description: 'Give or take a role', options: [
            { name: 'action', description: 'give or take', type: 3, required: true },
            { name: 'user', description: 'Target user', type: 6, required: true },
            { name: 'role', description: 'Role to give/take', type: 8, required: true }
        ]},
        { name: 'nick', description: 'Change a user nickname', options: [
            { name: 'user', description: 'Target user', type: 6, required: true },
            { name: 'nickname', description: 'New nickname (or "reset")', type: 3, required: true }
        ]},
        { name: 'lockdown', description: 'Server lockdown', options: [
            { name: 'action', description: 'start or end', type: 3, required: true },
            { name: 'reason', description: 'Lockdown reason', type: 3, required: false }
        ]},
        { name: 'logging', description: 'Configure logging channels', options: [
            { name: 'category', description: 'messages, members, voice, server, moderation, or status', type: 3, required: true },
            { name: 'channel', description: 'Log channel (set) — omit to disable', type: 7, required: false }
        ]},
        { name: 'antiraid', description: 'Anti-raid settings', options: [
            { name: 'action', description: 'enable, disable, settings, threshold, autokick, cooldown', type: 3, required: true },
            { name: 'args', description: 'Additional arguments', type: 3, required: false }
        ]},
        { name: 'invites', description: 'View invite stats', options: [
            { name: 'user', description: 'User to check', type: 6, required: false }
        ]},
        { name: 'invitetop', description: 'Top inviters leaderboard' },
        { name: 'userinfo', description: 'View user information', options: [
            { name: 'user', description: 'User to check', type: 6, required: false }
        ]},
        { name: 'serverinfo', description: 'View server information' },
        { name: 'avatar', description: 'View user avatar', options: [
            { name: 'user', description: 'User to check', type: 6, required: false }
        ]},
        { name: 'purge', description: 'Bulk delete messages', options: [
            { name: 'amount', description: 'Number of messages (1-100)', type: 4, required: true },
            { name: 'user', description: 'Only delete from this user', type: 6, required: false }
        ]}
    ];

    try {
        await bot.application.commands.set(slashCommands);
        console.log(`Registered ${slashCommands.length} slash commands`);
    } catch (e) {
        console.error('Failed to register slash commands:', e.message);
    }

    console.log('All modules loaded: Tickets, Points, Cases, ModLogs, Logging, AutoMod, ERLC, Starboard, AFK, Reminders, Welcome, Levels, Giveaways, Polls, Suggestions, Applications, Shifts, LOA, Utility, Fun, Reaction Roles, Announcements, Anti-Raid, Invites');
    console.log('Bot is ready!');
});

bot.login(TOKEN);
