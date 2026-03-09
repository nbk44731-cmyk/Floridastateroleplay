
// ===== IMPORTS =====
import discordpkg from 'discord.js';
const { Client, GatewayIntentBits, Partials } = discordpkg;
import sqlite3pkg from 'sqlite3';
import { DateTime } from 'luxon';
import dotenv from 'dotenv';

const sqlite3 = sqlite3pkg.verbose();
dotenv.config();

// ===== BOT CONFIG =====
const TOKEN = process.env.DISCORD_TOKEN;  // Use Replit secret
console.log("Token from env:", TOKEN ? `${TOKEN.substring(0, 20)}...${TOKEN.substring(TOKEN.length - 10)}` : "NOT SET");
console.log("Token length:", TOKEN ? TOKEN.length : 0);
const BOT_OWNER_ID = '1372332178905763840';
const GUILD_ID = '1468369989961646296';

// ===== ROLES =====
const ROLE_STAFF = '1477506853746507919';
const ROLE_INFRACTIONS = '1477509558980313221';
const ROLE_PROMOTIONS = '1477509650688512060';
const ROLE_SESSIONS = '1477509706355441805';

// ===== CHANNELS =====
const CHANNEL_INFRACTIONS = '1477507098635141151';
const CHANNEL_PROMOTIONS = '1477507053504168067';
const CHANNEL_SESSIONS = '1477507018209366086';
const CHANNEL_BLACKLIST = '1477504991571873983';
const CHANNEL_RESTRICTIONS = '1478041498468618424';
const CHANNEL_CASES = '1468370488882368625';
const CHANNEL_SUGGESTIONS = '1478041242397835359';
const CHANNEL_RR = '1478041297502605313';

// ===== DATABASE =====
const DB_PATH = 'bot_database.sqlite';
const db = new sqlite3.Database(DB_PATH);

const tables = {
    "infractions": "CREATE TABLE IF NOT EXISTS infractions (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, reason TEXT, severity TEXT, staff TEXT, timestamp TEXT)",
    "promotions": "CREATE TABLE IF NOT EXISTS promotions (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, rank TEXT, staff TEXT, timestamp TEXT)",
    "sessions": "CREATE TABLE IF NOT EXISTS sessions (id INTEGER PRIMARY KEY AUTOINCREMENT, started_by TEXT, start_time TEXT, end_time TEXT)",
    "cases": "CREATE TABLE IF NOT EXISTS cases (id INTEGER PRIMARY KEY AUTOINCREMENT, case_type TEXT, user_id INTEGER, reason TEXT, staff TEXT, timestamp TEXT)",
    "suggestions": "CREATE TABLE IF NOT EXISTS suggestions (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, suggestion TEXT, status TEXT, timestamp TEXT)",
    "rr_roles": "CREATE TABLE IF NOT EXISTS rr_roles (id INTEGER PRIMARY KEY AUTOINCREMENT, message_id INTEGER, emoji TEXT, role_id INTEGER)"
};

for (const sql of Object.values(tables)) {
    db.run(sql);
}

// ===== INITIALIZE BOT =====
const bot = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildMembers
    ],
    partials: [Partials.Message, Partials.Channel, Partials.Reaction]
});

// ===== UTILITY =====
async function logPermission(userId, action) {
    db.run("INSERT INTO permission_logs (user_id, action, timestamp) VALUES (?, ?, ?)", [userId, action, DateTime.utc().toISO()]);
}

function ownerOnlyCheck(interaction) {
    return interaction.user.id === BOT_OWNER_ID;
}

// ===== SLASH COMMANDS =====
const commands = [
    {
        name: 'afk',
        description: 'Set your status to AFK'
    },
    {
        name: 'remindme',
        description: 'Set a reminder'
    },
    {
        name: 'roleplayrequest',
        description: 'Submit a roleplay request'
    },
    {
        name: 'infraction',
        description: 'Manage infractions'
    },
    {
        name: 'help',
        description: 'Show all available commands'
    }
];

// --- PREFIX COMMANDS ---
const PREFIX = '!';

bot.on('messageCreate', async (message) => {
    if (!message.content.startsWith(PREFIX) || message.author.bot) return;

    const args = message.content.slice(PREFIX.length).trim().split(/ +/);
    const command = args.shift().toLowerCase();

    if (command === 'help' || command === 'cmds') {
        let helpMessage = "**Available Commands:**\n";
        commands.forEach(cmd => {
            helpMessage += `\`${PREFIX}${cmd.name}\` - ${cmd.description}\n`;
        });
        message.reply(helpMessage);
    }
});

// --- AFK ---
bot.on('interactionCreate', async (interaction) => {
    if (interaction.isCommand() && interaction.commandName === 'afk') {
        // Handle AFK commands
    }
});

// --- REMINDME ---
bot.on('interactionCreate', async (interaction) => {
    if (interaction.isCommand() && interaction.commandName === 'remindme') {
        // Handle RemindMe commands
    }
});

// --- ROLEPLAY REQUEST ---
bot.on('interactionCreate', async (interaction) => {
    if (interaction.isCommand() && interaction.commandName === 'roleplayrequest') {
        // Handle Roleplay Request
    }
});

// --- INFRACTIONS (with types) ---
const INFRACTION_TYPES = ["Suspension", "Termination", "Under Investigation", "Strike", "Warning", "Activity Notice", "Verbal Warning"];

bot.on('interactionCreate', async (interaction) => {
    if (interaction.isCommand() && interaction.commandName === 'infraction') {
        // Handle Infraction commands
    }
});

// ===== RUN THE BOT =====
bot.once('ready', async () => {
    console.log(`Logged in as ${bot.user.tag}`);
    const guild = bot.guilds.cache.get(GUILD_ID);
    await bot.application.commands.set(commands); // Sync commands
    console.log("✅ Fully OP Bot ready!");
});

bot.login(TOKEN);
