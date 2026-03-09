import { dbRun, dbGet, dbAll } from './database.js';
import { ROLES } from './config.js';
import { DateTime } from 'luxon';
import discordpkg from 'discord.js';
const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = discordpkg;

export async function initApplicationTables() {
    await dbRun(`CREATE TABLE IF NOT EXISTS applications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        guild_id TEXT,
        user_id TEXT,
        type TEXT,
        answers TEXT,
        status TEXT DEFAULT 'pending',
        reviewed_by TEXT,
        review_reason TEXT,
        message_id TEXT,
        timestamp TEXT
    )`);
    await dbRun(`CREATE TABLE IF NOT EXISTS app_templates (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        guild_id TEXT,
        name TEXT,
        questions TEXT,
        role_id TEXT,
        review_channel TEXT
    )`);
}

const activeApplications = new Map();

export async function handleAppSetup(message, args) {
    if (!message.member.roles.cache.has(ROLES.STAFF)) {
        return message.reply('Only staff can create application templates.');
    }

    const fullArgs = args.join(' ');
    const parts = fullArgs.split('|').map(p => p.trim()).filter(Boolean);

    if (parts.length < 2) {
        return message.reply('Usage: `!appsetup <name> | <question1> | <question2> | ...`\nExample: `!appsetup Staff Application | What is your age? | Why do you want to join? | How active are you?`');
    }

    const name = parts[0];
    const questions = parts.slice(1);

    const existing = await dbGet(
        "SELECT * FROM app_templates WHERE guild_id = ? AND LOWER(name) = LOWER(?)",
        [message.guild.id, name]
    );

    if (existing) {
        return message.reply(`An application template with the name **${name}** already exists.`);
    }

    const reviewChannel = message.channel.id;

    await dbRun(
        "INSERT INTO app_templates (guild_id, name, questions, role_id, review_channel) VALUES (?, ?, ?, ?, ?)",
        [message.guild.id, name, JSON.stringify(questions), null, reviewChannel]
    );

    await message.reply({
        embeds: [{
            color: 0x00FF88,
            title: '✅ Application Template Created',
            fields: [
                { name: 'Name', value: name, inline: true },
                { name: 'Questions', value: `${questions.length} question(s)`, inline: true },
                { name: 'Review Channel', value: `<#${reviewChannel}>`, inline: true },
                { name: 'Question List', value: questions.map((q, i) => `**${i + 1}.** ${q}`).join('\n') }
            ],
            footer: { text: 'Users can apply with !apply ' + name }
        }]
    });
}

export async function handleApply(message, args) {
    const typeName = args.join(' ');
    if (!typeName) {
        const templates = await dbAll(
            "SELECT name FROM app_templates WHERE guild_id = ?",
            [message.guild.id]
        );
        if (templates.length === 0) {
            return message.reply('No application templates available.');
        }
        return message.reply(`Usage: \`!apply <type>\`\nAvailable types: ${templates.map(t => `\`${t.name}\``).join(', ')}`);
    }

    const template = await dbGet(
        "SELECT * FROM app_templates WHERE guild_id = ? AND LOWER(name) = LOWER(?)",
        [message.guild.id, typeName]
    );

    if (!template) {
        return message.reply(`No application template found with name **${typeName}**. Use \`!apptemplates\` to see available types.`);
    }

    if (activeApplications.has(message.author.id)) {
        return message.reply('You already have an active application in progress. Please complete or wait for it to time out.');
    }

    const pending = await dbGet(
        "SELECT * FROM applications WHERE user_id = ? AND guild_id = ? AND type = ? AND status = 'pending'",
        [message.author.id, message.guild.id, template.name]
    );

    if (pending) {
        return message.reply(`You already have a pending **${template.name}** application. Please wait for it to be reviewed.`);
    }

    activeApplications.set(message.author.id, true);

    try {
        const dmChannel = await message.author.createDM();
        await dmChannel.send({
            embeds: [{
                color: 0x5865F2,
                title: `📝 ${template.name}`,
                description: `You are applying for **${template.name}** in **${message.guild.name}**.\nPlease answer each question below. You have **5 minutes** per question.\nType \`cancel\` at any time to cancel.`,
                footer: { text: `${JSON.parse(template.questions).length} questions total` }
            }]
        });

        await message.reply('📬 Check your DMs! I\'ve sent you the application questions.');

        const questions = JSON.parse(template.questions);
        const answers = [];

        for (let i = 0; i < questions.length; i++) {
            await dmChannel.send({
                embeds: [{
                    color: 0x5865F2,
                    description: `**Question ${i + 1}/${questions.length}:**\n${questions[i]}`
                }]
            });

            try {
                const collected = await dmChannel.awaitMessages({
                    filter: m => m.author.id === message.author.id,
                    max: 1,
                    time: 300000,
                    errors: ['time']
                });

                const response = collected.first().content;

                if (response.toLowerCase() === 'cancel') {
                    activeApplications.delete(message.author.id);
                    return dmChannel.send('❌ Application cancelled.');
                }

                answers.push({ question: questions[i], answer: response });
            } catch {
                activeApplications.delete(message.author.id);
                return dmChannel.send('⏰ Application timed out. Please try again.');
            }
        }

        const timestamp = DateTime.utc().toISO();
        const result = await dbRun(
            "INSERT INTO applications (guild_id, user_id, type, answers, status, timestamp) VALUES (?, ?, ?, ?, 'pending', ?)",
            [message.guild.id, message.author.id, template.name, JSON.stringify(answers), timestamp]
        );

        await dmChannel.send({
            embeds: [{
                color: 0x00FF88,
                title: '✅ Application Submitted!',
                description: `Your **${template.name}** application has been submitted successfully.\nApplication ID: **#${result.lastID}**\nYou will be notified when it is reviewed.`
            }]
        });

        if (template.review_channel) {
            const reviewChannel = message.guild.channels.cache.get(template.review_channel);
            if (reviewChannel) {
                const fields = answers.map((a, i) => ({
                    name: `Q${i + 1}: ${a.question}`,
                    value: a.answer.substring(0, 1024),
                    inline: false
                }));

                const row = new ActionRowBuilder().addComponents(
                    new ButtonBuilder()
                        .setCustomId(`app_approve_${result.lastID}`)
                        .setLabel('Approve')
                        .setStyle(ButtonStyle.Success)
                        .setEmoji('✅'),
                    new ButtonBuilder()
                        .setCustomId(`app_deny_${result.lastID}`)
                        .setLabel('Deny')
                        .setStyle(ButtonStyle.Danger)
                        .setEmoji('❌')
                );

                const reviewMsg = await reviewChannel.send({
                    embeds: [{
                        color: 0xFFAA00,
                        title: `📝 New Application — ${template.name}`,
                        description: `**Applicant:** <@${message.author.id}> (${message.author.tag})\n**Application ID:** #${result.lastID}`,
                        fields,
                        timestamp: new Date().toISOString(),
                        footer: { text: 'Use the buttons below or !appreview to respond' }
                    }],
                    components: [row]
                });

                await dbRun("UPDATE applications SET message_id = ? WHERE id = ?", [reviewMsg.id, result.lastID]);
            }
        }
    } catch (err) {
        if (err.code === 50007) {
            await message.reply('❌ I cannot send you DMs. Please enable DMs from server members and try again.');
        } else {
            console.error('Application error:', err);
            await message.reply('❌ An error occurred while processing your application.');
        }
    } finally {
        activeApplications.delete(message.author.id);
    }
}

export async function handleAppReview(message, args) {
    if (!message.member.roles.cache.has(ROLES.STAFF)) {
        return message.reply('Only staff can review applications.');
    }

    if (args.length < 2) {
        return message.reply('Usage: `!appreview <id> approve/deny [reason]`');
    }

    const appId = parseInt(args[0]);
    const action = args[1].toLowerCase();
    const reason = args.slice(2).join(' ') || 'No reason provided';

    if (isNaN(appId)) {
        return message.reply('Invalid application ID.');
    }

    if (!['approve', 'deny'].includes(action)) {
        return message.reply('Action must be `approve` or `deny`.');
    }

    const app = await dbGet("SELECT * FROM applications WHERE id = ?", [appId]);

    if (!app) {
        return message.reply(`Application #${appId} not found.`);
    }

    if (app.status !== 'pending') {
        return message.reply(`Application #${appId} has already been ${app.status}.`);
    }

    const status = action === 'approve' ? 'approved' : 'denied';
    await dbRun(
        "UPDATE applications SET status = ?, reviewed_by = ?, review_reason = ? WHERE id = ?",
        [status, message.author.id, reason, appId]
    );

    const color = status === 'approved' ? 0x00FF88 : 0xFF4444;
    const emoji = status === 'approved' ? '✅' : '❌';

    await message.reply({
        embeds: [{
            color,
            title: `${emoji} Application #${appId} ${status.charAt(0).toUpperCase() + status.slice(1)}`,
            fields: [
                { name: 'Applicant', value: `<@${app.user_id}>`, inline: true },
                { name: 'Type', value: app.type, inline: true },
                { name: 'Reviewed By', value: `<@${message.author.id}>`, inline: true },
                { name: 'Reason', value: reason }
            ]
        }]
    });

    if (app.message_id) {
        try {
            const template = await dbGet(
                "SELECT review_channel FROM app_templates WHERE guild_id = ? AND LOWER(name) = LOWER(?)",
                [app.guild_id, app.type]
            );
            if (template && template.review_channel) {
                const reviewChannel = message.guild.channels.cache.get(template.review_channel);
                if (reviewChannel) {
                    const reviewMsg = await reviewChannel.messages.fetch(app.message_id).catch(() => null);
                    if (reviewMsg) {
                        const answers = JSON.parse(app.answers);
                        const fields = answers.map((a, i) => ({
                            name: `Q${i + 1}: ${a.question}`,
                            value: a.answer.substring(0, 1024),
                            inline: false
                        }));
                        fields.push(
                            { name: 'Status', value: `${emoji} ${status.toUpperCase()}`, inline: true },
                            { name: 'Reviewed By', value: `<@${message.author.id}>`, inline: true },
                            { name: 'Reason', value: reason, inline: true }
                        );

                        await reviewMsg.edit({
                            embeds: [{
                                color,
                                title: `📝 Application — ${app.type} [${status.toUpperCase()}]`,
                                description: `**Applicant:** <@${app.user_id}>\n**Application ID:** #${appId}`,
                                fields,
                                timestamp: new Date().toISOString()
                            }],
                            components: []
                        });
                    }
                }
            }
        } catch (e) {
            console.error('Failed to update review message:', e.message);
        }
    }

    try {
        const guild = message.guild;
        const member = await guild.members.fetch(app.user_id).catch(() => null);
        if (member) {
            await member.send({
                embeds: [{
                    color,
                    title: `${emoji} Application ${status.charAt(0).toUpperCase() + status.slice(1)}`,
                    description: `Your **${app.type}** application in **${guild.name}** has been **${status}**.`,
                    fields: [
                        { name: 'Reason', value: reason },
                        { name: 'Reviewed By', value: `<@${message.author.id}>` }
                    ]
                }]
            }).catch(() => {});
        }
    } catch {}
}

export async function handleAppList(message, args) {
    if (!message.member.roles.cache.has(ROLES.STAFF)) {
        return message.reply('Only staff can view application lists.');
    }

    const filter = args[0]?.toLowerCase();
    let sql = "SELECT * FROM applications WHERE guild_id = ?";
    const params = [message.guild.id];

    if (filter && ['pending', 'approved', 'denied'].includes(filter)) {
        sql += " AND status = ?";
        params.push(filter);
    }

    sql += " ORDER BY timestamp DESC LIMIT 20";

    const apps = await dbAll(sql, params);

    if (apps.length === 0) {
        return message.reply(`No ${filter || ''} applications found.`);
    }

    const statusEmoji = { pending: '⏳', approved: '✅', denied: '❌' };

    const description = apps.map(app => {
        const emoji = statusEmoji[app.status] || '❓';
        return `${emoji} **#${app.id}** — **${app.type}** by <@${app.user_id}> — ${app.status}`;
    }).join('\n');

    await message.reply({
        embeds: [{
            color: 0x5865F2,
            title: `📋 Applications${filter ? ` (${filter})` : ''}`,
            description,
            footer: { text: `Showing ${apps.length} most recent` }
        }]
    });
}

export async function handleAppTemplates(message) {
    const templates = await dbAll(
        "SELECT * FROM app_templates WHERE guild_id = ?",
        [message.guild.id]
    );

    if (templates.length === 0) {
        return message.reply('No application templates set up. Staff can create one with `!appsetup`.');
    }

    const fields = templates.map(t => {
        const questions = JSON.parse(t.questions);
        return {
            name: t.name,
            value: `**Questions:** ${questions.length}\n**Review Channel:** ${t.review_channel ? `<#${t.review_channel}>` : 'Not set'}\n*Use \`!apply ${t.name}\` to apply*`,
            inline: true
        };
    });

    await message.reply({
        embeds: [{
            color: 0x5865F2,
            title: '📝 Application Templates',
            fields,
            footer: { text: `${templates.length} template(s) available` }
        }]
    });
}

export async function handleApplicationButton(interaction) {
    if (!interaction.customId.startsWith('app_approve_') && !interaction.customId.startsWith('app_deny_')) {
        return false;
    }

    if (!interaction.member.roles.cache.has(ROLES.STAFF)) {
        await interaction.reply({ content: 'Only staff can review applications.', ephemeral: true });
        return true;
    }

    const parts = interaction.customId.split('_');
    const action = parts[1];
    const appId = parseInt(parts[2]);

    const app = await dbGet("SELECT * FROM applications WHERE id = ?", [appId]);

    if (!app) {
        await interaction.reply({ content: 'Application not found.', ephemeral: true });
        return true;
    }

    if (app.status !== 'pending') {
        await interaction.reply({ content: `This application has already been ${app.status}.`, ephemeral: true });
        return true;
    }

    const status = action === 'approve' ? 'approved' : 'denied';
    const color = status === 'approved' ? 0x00FF88 : 0xFF4444;
    const emoji = status === 'approved' ? '✅' : '❌';

    await dbRun(
        "UPDATE applications SET status = ?, reviewed_by = ?, review_reason = 'Reviewed via button' WHERE id = ?",
        [status, interaction.user.id, appId]
    );

    const answers = JSON.parse(app.answers);
    const fields = answers.map((a, i) => ({
        name: `Q${i + 1}: ${a.question}`,
        value: a.answer.substring(0, 1024),
        inline: false
    }));
    fields.push(
        { name: 'Status', value: `${emoji} ${status.toUpperCase()}`, inline: true },
        { name: 'Reviewed By', value: `<@${interaction.user.id}>`, inline: true }
    );

    await interaction.update({
        embeds: [{
            color,
            title: `📝 Application — ${app.type} [${status.toUpperCase()}]`,
            description: `**Applicant:** <@${app.user_id}>\n**Application ID:** #${appId}`,
            fields,
            timestamp: new Date().toISOString()
        }],
        components: []
    });

    try {
        const guild = interaction.guild;
        const member = await guild.members.fetch(app.user_id).catch(() => null);
        if (member) {
            await member.send({
                embeds: [{
                    color,
                    title: `${emoji} Application ${status.charAt(0).toUpperCase() + status.slice(1)}`,
                    description: `Your **${app.type}** application in **${guild.name}** has been **${status}**.`,
                    fields: [
                        { name: 'Reviewed By', value: `<@${interaction.user.id}>` }
                    ]
                }]
            }).catch(() => {});
        }
    } catch {}

    return true;
}
