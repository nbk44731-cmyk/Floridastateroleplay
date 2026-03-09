import discordpkg from 'discord.js';
const { EmbedBuilder, PermissionFlagsBits } = discordpkg;
import { dbRun, dbGet, dbAll } from './database.js';
import { ROLES } from './config.js';
import { DateTime } from 'luxon';
import { logAction } from './modlogs.js';

const CASE_TYPES = {
  WARN: { label: 'Warning', emoji: '⚠️', color: 0xFFFF00 },
  KICK: { label: 'Kick', emoji: '👢', color: 0xFF6600 },
  BAN: { label: 'Ban', emoji: '🔨', color: 0xFF0000 },
  BOLO: { label: 'Ban BOLO', emoji: '🚨', color: 0xFF00FF },
  TIMEOUT: { label: 'Timeout', emoji: '🔇', color: 0xFFAA00 },
  SOFTBAN: { label: 'Softban', emoji: '🧹', color: 0xFF4400 },
  UNBAN: { label: 'Unban', emoji: '🔓', color: 0x00FF00 }
};

async function getNextCaseId() {
  const row = await dbGet("SELECT MAX(case_id) as maxId FROM cases");
  return (row?.maxId || 0) + 1;
}

async function createCase(bot, type, targetId, moderatorId, reason, guild) {
  const caseId = await getNextCaseId();
  const timestamp = DateTime.utc().toISO();

  await dbRun(
    "INSERT INTO cases (case_id, type, target_id, moderator_id, reason, timestamp) VALUES (?, ?, ?, ?, ?, ?)",
    [caseId, type, targetId, moderatorId, reason, timestamp]
  );

  await logAction(bot, type, targetId, moderatorId, reason, `Case #${caseId}`);

  return caseId;
}

function buildCaseEmbed(caseData, target, moderator) {
  const typeInfo = CASE_TYPES[caseData.type] || { label: caseData.type, emoji: '📋', color: 0x808080 };

  const embed = new EmbedBuilder()
    .setColor(typeInfo.color)
    .setTitle(`${typeInfo.emoji} ${typeInfo.label} | Case #${caseData.case_id}`)
    .addFields(
      { name: 'User', value: target ? `${target.tag} (${target.id})` : caseData.target_id, inline: true },
      { name: 'Moderator', value: moderator ? `${moderator.tag}` : caseData.moderator_id, inline: true },
      { name: 'Reason', value: caseData.reason || 'No reason provided', inline: false }
    )
    .setTimestamp(new Date(caseData.timestamp))
    .setFooter({ text: `Case #${caseData.case_id}` });

  return embed;
}

export async function handleWarnCommand(message, args, bot) {
  if (!message.member.roles.cache.has(ROLES.STAFF)) {
    return message.reply('You do not have permission to warn users.');
  }

  const target = message.mentions?.users?.first?.();
  if (!target) {
    return message.reply('Usage: `!warn <@user> [reason]`');
  }

  const reason = args.slice(1).join(' ') || 'No reason provided';
  const caseId = await createCase(bot, 'WARN', target.id, message.author.id, reason, message.guild);

  const embed = buildCaseEmbed(
    { case_id: caseId, type: 'WARN', target_id: target.id, moderator_id: message.author.id, reason, timestamp: new Date().toISOString() },
    target,
    message.author
  );

  await message.reply({ embeds: [embed] });

  try {
    await target.send({ embeds: [
      new EmbedBuilder()
        .setColor(0xFFFF00)
        .setTitle('⚠️ You have been warned')
        .setDescription(`**Server:** ${message.guild.name}\n**Reason:** ${reason}\n**Case:** #${caseId}`)
        .setTimestamp()
    ]});
  } catch {}
}

export async function handleKickCommand(message, args, bot) {
  if (!message.member.roles.cache.has(ROLES.STAFF)) {
    return message.reply('You do not have permission to kick users.');
  }

  const target = message.mentions?.users?.first?.();
  if (!target) {
    return message.reply('Usage: `!kick <@user> [reason]`');
  }

  const reason = args.slice(1).join(' ') || 'No reason provided';
  const member = message.guild.members.cache.get(target.id) || await message.guild.members.fetch(target.id).catch(() => null);

  if (!member) {
    return message.reply('Could not find that member in the server.');
  }

  if (!member.kickable) {
    return message.reply('I cannot kick this user. They may have higher permissions than me.');
  }

  const caseId = await createCase(bot, 'KICK', target.id, message.author.id, reason, message.guild);

  try {
    await target.send({ embeds: [
      new EmbedBuilder()
        .setColor(0xFF6600)
        .setTitle('👢 You have been kicked')
        .setDescription(`**Server:** ${message.guild.name}\n**Reason:** ${reason}\n**Case:** #${caseId}`)
        .setTimestamp()
    ]});
  } catch {}

  await member.kick(`Case #${caseId}: ${reason}`);

  const embed = buildCaseEmbed(
    { case_id: caseId, type: 'KICK', target_id: target.id, moderator_id: message.author.id, reason, timestamp: new Date().toISOString() },
    target,
    message.author
  );

  await message.reply({ embeds: [embed] });
}

export async function handleBanCommand(message, args, bot) {
  if (!message.member.roles.cache.has(ROLES.STAFF)) {
    return message.reply('You do not have permission to ban users.');
  }

  const target = message.mentions?.users?.first?.();
  if (!target) {
    return message.reply('Usage: `!ban <@user> [reason]`');
  }

  const reason = args.slice(1).join(' ') || 'No reason provided';
  const member = message.guild.members.cache.get(target.id) || await message.guild.members.fetch(target.id).catch(() => null);

  if (member && !member.bannable) {
    return message.reply('I cannot ban this user. They may have higher permissions than me.');
  }

  const caseId = await createCase(bot, 'BAN', target.id, message.author.id, reason, message.guild);

  try {
    await target.send({ embeds: [
      new EmbedBuilder()
        .setColor(0xFF0000)
        .setTitle('🔨 You have been banned')
        .setDescription(`**Server:** ${message.guild.name}\n**Reason:** ${reason}\n**Case:** #${caseId}`)
        .setTimestamp()
    ]});
  } catch {}

  await message.guild.members.ban(target.id, { reason: `Case #${caseId}: ${reason}`, deleteMessageSeconds: 0 });

  const embed = buildCaseEmbed(
    { case_id: caseId, type: 'BAN', target_id: target.id, moderator_id: message.author.id, reason, timestamp: new Date().toISOString() },
    target,
    message.author
  );

  await message.reply({ embeds: [embed] });
}

export async function handleBoloCommand(message, args, bot) {
  if (!message.member.roles.cache.has(ROLES.STAFF)) {
    return message.reply('You do not have permission to create BOLOs.');
  }

  const target = message.mentions?.users?.first?.();
  if (!target) {
    return message.reply('Usage: `!bolo <@user> [reason]`');
  }

  const reason = args.slice(1).join(' ') || 'No reason provided';
  const caseId = await createCase(bot, 'BOLO', target.id, message.author.id, reason, message.guild);

  const embed = buildCaseEmbed(
    { case_id: caseId, type: 'BOLO', target_id: target.id, moderator_id: message.author.id, reason, timestamp: new Date().toISOString() },
    target,
    message.author
  );

  await message.reply({ embeds: [embed] });
}

export async function handleCaseCommand(message, args, bot) {
  if (!message.member.roles.cache.has(ROLES.STAFF)) {
    return message.reply('You do not have permission to view cases.');
  }

  const caseId = parseInt(args[0]);
  if (!caseId) {
    return message.reply('Usage: `!case <case_id>`');
  }

  const caseData = await dbGet("SELECT * FROM cases WHERE case_id = ?", [caseId]);
  if (!caseData) {
    return message.reply(`Case #${caseId} not found.`);
  }

  let target = null;
  let moderator = null;
  try { target = await bot.users.fetch(caseData.target_id); } catch {}
  try { moderator = await bot.users.fetch(caseData.moderator_id); } catch {}

  const embed = buildCaseEmbed(caseData, target, moderator);
  await message.reply({ embeds: [embed] });
}

export async function handleCasesCommand(message, args, bot) {
  if (!message.member.roles.cache.has(ROLES.STAFF)) {
    return message.reply('You do not have permission to view cases.');
  }

  const target = message.mentions?.users?.first?.();
  if (!target) {
    return message.reply('Usage: `!cases <@user>`');
  }

  const cases = await dbAll(
    "SELECT * FROM cases WHERE target_id = ? ORDER BY case_id DESC LIMIT 25",
    [target.id]
  );

  if (!cases.length) {
    return message.reply(`No cases found for ${target.tag}.`);
  }

  const lines = cases.map(c => {
    const typeInfo = CASE_TYPES[c.type] || { emoji: '📋', label: c.type };
    const date = DateTime.fromISO(c.timestamp).toFormat('MM/dd/yyyy');
    return `${typeInfo.emoji} **Case #${c.case_id}** — ${typeInfo.label}\n> ${c.reason}\n> *${date} by <@${c.moderator_id}>*`;
  });

  const embed = new EmbedBuilder()
    .setColor(0x5555FF)
    .setTitle(`📋 Cases for ${target.tag}`)
    .setDescription(lines.join('\n\n'))
    .setFooter({ text: `${cases.length} case${cases.length !== 1 ? 's' : ''} found` });

  await message.reply({ embeds: [embed] });
}

export async function handleEditCaseCommand(message, args, bot) {
  if (!message.member.roles.cache.has(ROLES.STAFF)) {
    return message.reply('You do not have permission to edit cases.');
  }

  const caseId = parseInt(args[0]);
  const newReason = args.slice(1).join(' ');
  if (!caseId || !newReason) {
    return message.reply('Usage: `!editcase <case_id> <new reason>`');
  }

  const caseData = await dbGet("SELECT * FROM cases WHERE case_id = ?", [caseId]);
  if (!caseData) {
    return message.reply(`Case #${caseId} not found.`);
  }

  await dbRun("UPDATE cases SET reason = ? WHERE case_id = ?", [newReason, caseId]);

  await message.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(0x00FF00)
        .setTitle(`✅ Case #${caseId} Updated`)
        .addFields(
          { name: 'Old Reason', value: caseData.reason || 'None', inline: false },
          { name: 'New Reason', value: newReason, inline: false }
        )
        .setFooter({ text: `Updated by ${message.author.tag}` })
        .setTimestamp()
    ]
  });
}

export async function handleDeleteCaseCommand(message, args, bot) {
  if (!message.member.roles.cache.has(ROLES.STAFF)) {
    return message.reply('You do not have permission to delete cases.');
  }

  const caseId = parseInt(args[0]);
  if (!caseId) {
    return message.reply('Usage: `!delcase <case_id>`');
  }

  const caseData = await dbGet("SELECT * FROM cases WHERE case_id = ?", [caseId]);
  if (!caseData) {
    return message.reply(`Case #${caseId} not found.`);
  }

  await dbRun("DELETE FROM cases WHERE case_id = ?", [caseId]);

  await message.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(0xFF0000)
        .setTitle(`🗑️ Case #${caseId} Deleted`)
        .setDescription(`**Type:** ${caseData.type}\n**Target:** <@${caseData.target_id}>\n**Reason:** ${caseData.reason}`)
        .setFooter({ text: `Deleted by ${message.author.tag}` })
        .setTimestamp()
    ]
  });
}

export async function handleTimeoutCommand(message, args, bot) {
  if (!message.member.roles.cache.has(ROLES.STAFF)) {
    return message.reply('You do not have permission to timeout users.');
  }

  const target = message.mentions?.users?.first?.();
  if (!target) {
    return message.reply('Usage: `!timeout <@user> <duration> [reason]`\nDuration examples: `5m`, `1h`, `1d`, `7d`');
  }

  const durationStr = args[1];
  if (!durationStr) {
    return message.reply('Please provide a duration. Examples: `5m`, `1h`, `1d`, `7d`');
  }

  const durationMs = parseDuration(durationStr);
  if (!durationMs || durationMs < 1000 || durationMs > 28 * 24 * 60 * 60 * 1000) {
    return message.reply('Invalid duration. Must be between 1 second and 28 days. Examples: `5m`, `1h`, `1d`');
  }

  const reason = args.slice(2).join(' ') || 'No reason provided';
  const member = message.guild.members.cache.get(target.id) || await message.guild.members.fetch(target.id).catch(() => null);

  if (!member) {
    return message.reply('Could not find that member in the server.');
  }

  if (!member.moderatable) {
    return message.reply('I cannot timeout this user. They may have higher permissions than me.');
  }

  const caseId = await createCase(bot, 'TIMEOUT', target.id, message.author.id, reason, message.guild);

  try {
    await target.send({ embeds: [
      new EmbedBuilder()
        .setColor(0xFFAA00)
        .setTitle('🔇 You have been timed out')
        .setDescription(`**Server:** ${message.guild.name}\n**Duration:** ${durationStr}\n**Reason:** ${reason}\n**Case:** #${caseId}`)
        .setTimestamp()
    ]});
  } catch {}

  await member.timeout(durationMs, `Case #${caseId}: ${reason}`);

  const embed = buildCaseEmbed(
    { case_id: caseId, type: 'TIMEOUT', target_id: target.id, moderator_id: message.author.id, reason, timestamp: new Date().toISOString() },
    target,
    message.author
  );
  embed.addFields({ name: 'Duration', value: durationStr, inline: true });

  await message.reply({ embeds: [embed] });
}

export async function handleUntimeoutCommand(message, args, bot) {
  if (!message.member.roles.cache.has(ROLES.STAFF)) {
    return message.reply('You do not have permission to remove timeouts.');
  }

  const target = message.mentions?.users?.first?.();
  if (!target) {
    return message.reply('Usage: `!untimeout <@user>`');
  }

  const member = message.guild.members.cache.get(target.id) || await message.guild.members.fetch(target.id).catch(() => null);

  if (!member) {
    return message.reply('Could not find that member in the server.');
  }

  if (!member.isCommunicationDisabled()) {
    return message.reply('That user is not currently timed out.');
  }

  await member.timeout(null, `Timeout removed by ${message.author.tag}`);

  await logAction(bot, 'TIMEOUT', target.id, message.author.id, 'Timeout removed', `Removed by ${message.author.tag}`);

  await message.reply({
    embeds: [
      new EmbedBuilder()
        .setColor(0x00FF00)
        .setTitle('🔊 Timeout Removed')
        .addFields(
          { name: 'User', value: `${target.tag} (${target.id})`, inline: true },
          { name: 'Moderator', value: message.author.tag, inline: true }
        )
        .setTimestamp()
    ]
  });
}

export async function handleSoftbanCommand(message, args, bot) {
  if (!message.member.roles.cache.has(ROLES.STAFF)) {
    return message.reply('You do not have permission to softban users.');
  }

  const target = message.mentions?.users?.first?.();
  if (!target) {
    return message.reply('Usage: `!softban <@user> [reason]`');
  }

  const reason = args.slice(1).join(' ') || 'No reason provided';
  const member = message.guild.members.cache.get(target.id) || await message.guild.members.fetch(target.id).catch(() => null);

  if (member && !member.bannable) {
    return message.reply('I cannot softban this user. They may have higher permissions than me.');
  }

  const caseId = await createCase(bot, 'SOFTBAN', target.id, message.author.id, reason, message.guild);

  try {
    await target.send({ embeds: [
      new EmbedBuilder()
        .setColor(0xFF4400)
        .setTitle('🧹 You have been softbanned')
        .setDescription(`**Server:** ${message.guild.name}\n**Reason:** ${reason}\n**Case:** #${caseId}\n\nYou were banned and immediately unbanned to clear your messages. You may rejoin the server.`)
        .setTimestamp()
    ]});
  } catch {}

  await message.guild.members.ban(target.id, { reason: `Case #${caseId} [SOFTBAN]: ${reason}`, deleteMessageSeconds: 7 * 24 * 60 * 60 });
  await message.guild.members.unban(target.id, `Softban - Case #${caseId}`);

  const embed = buildCaseEmbed(
    { case_id: caseId, type: 'SOFTBAN', target_id: target.id, moderator_id: message.author.id, reason, timestamp: new Date().toISOString() },
    target,
    message.author
  );

  await message.reply({ embeds: [embed] });
}

export async function handleUnbanCommand(message, args, bot) {
  if (!message.member.roles.cache.has(ROLES.STAFF)) {
    return message.reply('You do not have permission to unban users.');
  }

  const userId = args[0]?.replace(/[<@!>]/g, '');
  if (!userId || !/^\d{17,20}$/.test(userId)) {
    return message.reply('Usage: `!unban <user_id> [reason]`\nProvide a valid user ID.');
  }

  const reason = args.slice(1).join(' ') || 'No reason provided';

  try {
    await message.guild.bans.fetch(userId);
  } catch {
    return message.reply('That user is not banned in this server.');
  }

  const caseId = await createCase(bot, 'UNBAN', userId, message.author.id, reason, message.guild);

  await message.guild.members.unban(userId, `Case #${caseId}: ${reason}`);

  let target = null;
  try { target = await bot.users.fetch(userId); } catch {}

  const embed = buildCaseEmbed(
    { case_id: caseId, type: 'UNBAN', target_id: userId, moderator_id: message.author.id, reason, timestamp: new Date().toISOString() },
    target,
    message.author
  );

  await message.reply({ embeds: [embed] });
}

function parseDuration(str) {
  const match = str.match(/^(\d+)(s|m|h|d)$/i);
  if (!match) return null;
  const val = parseInt(match[1]);
  const unit = match[2].toLowerCase();
  const multipliers = { s: 1000, m: 60000, h: 3600000, d: 86400000 };
  return val * (multipliers[unit] || 0);
}

export async function initCasesTable() {
  const tableInfo = await dbAll("PRAGMA table_info(cases)").catch(() => []);
  const columns = tableInfo.map(c => c.name);
  if (columns.length > 0 && !columns.includes('case_id')) {
    await dbRun("ALTER TABLE cases RENAME TO cases_legacy_backup");
  }
  await dbRun(`CREATE TABLE IF NOT EXISTS cases (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    case_id INTEGER UNIQUE,
    type TEXT,
    target_id TEXT,
    moderator_id TEXT,
    reason TEXT,
    timestamp TEXT
  )`);
}
