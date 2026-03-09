import { dbRun, dbGet, dbAll } from './database.js';
import { ROLES } from './config.js';
import discordpkg from 'discord.js';
const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = discordpkg;

export async function handleReactionRoleCommand(message, args, bot) {
    if (!message.member.roles.cache.has(ROLES.STAFF)) {
        return message.reply('❌ Only staff can manage reaction roles.');
    }

    const sub = args[0]?.toLowerCase();

    if (sub === 'create') {
        const title = args.slice(1).join(' ') || 'Role Selection';
        const embed = {
            color: 0x5865F2,
            title: `🎭 ${title}`,
            description: 'React to this message or click a button to get your roles!\n\nUse `!rr add <message_id> <emoji> <@role>` to add roles.',
            footer: { text: 'Reaction Roles' }
        };
        const sent = await message.channel.send({ embeds: [embed] });
        return message.reply(`✅ Reaction role panel created! Message ID: \`${sent.id}\``);
    }

    if (sub === 'add') {
        if (args.length < 4) {
            return message.reply('Usage: `!rr add <message_id> <emoji> <@role>`');
        }
        const messageId = args[1];
        const emoji = args[2];
        const role = message.mentions.roles.first();
        if (!role) return message.reply('❌ Please mention a valid role.');

        const existing = await dbGet('SELECT * FROM rr_roles WHERE message_id = ? AND emoji = ?', [messageId, emoji]);
        if (existing) {
            return message.reply('❌ That emoji is already mapped on this message.');
        }

        let targetMsg;
        try {
            targetMsg = await message.channel.messages.fetch(messageId);
        } catch {
            return message.reply('❌ Could not find that message in this channel.');
        }

        await dbRun('INSERT INTO rr_roles (message_id, emoji, role_id) VALUES (?, ?, ?)', [messageId, emoji, role.id]);

        try {
            await targetMsg.react(emoji);
        } catch {
            // emoji might be custom or invalid
        }

        const allMappings = await dbAll('SELECT * FROM rr_roles WHERE message_id = ?', [messageId]);
        const guild = message.guild;
        const desc = [];
        for (const m of allMappings) {
            const r = guild.roles.cache.get(m.role_id);
            desc.push(`${m.emoji} → ${r ? r.toString() : m.role_id}`);
        }

        if (targetMsg.embeds.length > 0) {
            const oldEmbed = targetMsg.embeds[0];
            const updatedEmbed = {
                color: oldEmbed.color || 0x5865F2,
                title: oldEmbed.title || '🎭 Role Selection',
                description: desc.join('\n'),
                footer: { text: 'React to get a role!' }
            };

            const rows = [];
            let currentRow = new ActionRowBuilder();
            let btnCount = 0;

            for (const m of allMappings) {
                const r = guild.roles.cache.get(m.role_id);
                const btn = new ButtonBuilder()
                    .setCustomId(`rr_${m.message_id}_${m.emoji}_${m.role_id}`)
                    .setLabel(r ? r.name : 'Role')
                    .setStyle(ButtonStyle.Secondary);
                try {
                    btn.setEmoji(m.emoji);
                } catch {}
                currentRow.addComponents(btn);
                btnCount++;
                if (btnCount % 5 === 0) {
                    rows.push(currentRow);
                    currentRow = new ActionRowBuilder();
                }
            }
            if (currentRow.components.length > 0) rows.push(currentRow);

            await targetMsg.edit({ embeds: [updatedEmbed], components: rows.slice(0, 5) });
        }

        return message.reply(`✅ Added ${emoji} → ${role} to the reaction role panel.`);
    }

    if (sub === 'remove') {
        if (args.length < 3) {
            return message.reply('Usage: `!rr remove <message_id> <emoji>`');
        }
        const messageId = args[1];
        const emoji = args[2];

        const existing = await dbGet('SELECT * FROM rr_roles WHERE message_id = ? AND emoji = ?', [messageId, emoji]);
        if (!existing) {
            return message.reply('❌ No mapping found for that emoji on that message.');
        }

        await dbRun('DELETE FROM rr_roles WHERE message_id = ? AND emoji = ?', [messageId, emoji]);

        let targetMsg;
        try {
            targetMsg = await message.channel.messages.fetch(messageId);
            const reaction = targetMsg.reactions.cache.get(emoji);
            if (reaction) await reaction.remove();
        } catch {}

        if (targetMsg && targetMsg.embeds.length > 0) {
            const allMappings = await dbAll('SELECT * FROM rr_roles WHERE message_id = ?', [messageId]);
            const guild = message.guild;
            const desc = allMappings.map(m => {
                const r = guild.roles.cache.get(m.role_id);
                return `${m.emoji} → ${r ? r.toString() : m.role_id}`;
            });

            const oldEmbed = targetMsg.embeds[0];
            const updatedEmbed = {
                color: oldEmbed.color || 0x5865F2,
                title: oldEmbed.title || '🎭 Role Selection',
                description: desc.length > 0 ? desc.join('\n') : 'No roles configured yet.',
                footer: { text: 'React to get a role!' }
            };

            const rows = [];
            let currentRow = new ActionRowBuilder();
            let btnCount = 0;

            for (const m of allMappings) {
                const r = guild.roles.cache.get(m.role_id);
                const btn = new ButtonBuilder()
                    .setCustomId(`rr_${m.message_id}_${m.emoji}_${m.role_id}`)
                    .setLabel(r ? r.name : 'Role')
                    .setStyle(ButtonStyle.Secondary);
                try {
                    btn.setEmoji(m.emoji);
                } catch {}
                currentRow.addComponents(btn);
                btnCount++;
                if (btnCount % 5 === 0) {
                    rows.push(currentRow);
                    currentRow = new ActionRowBuilder();
                }
            }
            if (currentRow.components.length > 0) rows.push(currentRow);

            await targetMsg.edit({ embeds: [updatedEmbed], components: rows.slice(0, 5) });
        }

        return message.reply(`✅ Removed ${emoji} mapping from the reaction role panel.`);
    }

    if (sub === 'list') {
        const allRoles = await dbAll('SELECT * FROM rr_roles');
        if (!allRoles || allRoles.length === 0) {
            return message.reply('📭 No reaction role panels configured.');
        }

        const grouped = {};
        for (const r of allRoles) {
            if (!grouped[r.message_id]) grouped[r.message_id] = [];
            grouped[r.message_id].push(r);
        }

        const fields = Object.entries(grouped).map(([msgId, mappings]) => ({
            name: `Message: ${msgId}`,
            value: mappings.map(m => {
                const role = message.guild.roles.cache.get(m.role_id);
                return `${m.emoji} → ${role ? role.toString() : m.role_id}`;
            }).join('\n'),
            inline: false
        }));

        return message.reply({
            embeds: [{
                color: 0x5865F2,
                title: '🎭 Reaction Role Panels',
                fields: fields.slice(0, 25),
                footer: { text: `${allRoles.length} total mappings` }
            }]
        });
    }

    return message.reply('Usage: `!rr create <title>` | `!rr add <msg_id> <emoji> <@role>` | `!rr remove <msg_id> <emoji>` | `!rr list`');
}

export async function handleReactionRoleReactionAdd(reaction, user, bot) {
    if (user.bot) return;
    if (reaction.partial) {
        try { await reaction.fetch(); } catch { return; }
    }

    const emoji = reaction.emoji.id ? `<:${reaction.emoji.name}:${reaction.emoji.id}>` : reaction.emoji.name;
    const mapping = await dbGet('SELECT * FROM rr_roles WHERE message_id = ? AND emoji = ?', [reaction.message.id, emoji]);
    if (!mapping) {
        const mapping2 = await dbGet('SELECT * FROM rr_roles WHERE message_id = ? AND emoji = ?', [reaction.message.id, reaction.emoji.name]);
        if (!mapping2) return;
        const guild = reaction.message.guild;
        const member = await guild.members.fetch(user.id).catch(() => null);
        if (!member) return;
        try {
            if (member.roles.cache.has(mapping2.role_id)) {
                await member.roles.remove(mapping2.role_id);
            } else {
                await member.roles.add(mapping2.role_id);
            }
        } catch {}
        return;
    }

    const guild = reaction.message.guild;
    const member = await guild.members.fetch(user.id).catch(() => null);
    if (!member) return;

    try {
        if (member.roles.cache.has(mapping.role_id)) {
            await member.roles.remove(mapping.role_id);
        } else {
            await member.roles.add(mapping.role_id);
        }
    } catch {}
}

export async function handleReactionRoleButtonInteraction(interaction) {
    if (!interaction.customId.startsWith('rr_')) return false;

    const parts = interaction.customId.split('_');
    const roleId = parts[parts.length - 1];
    const member = interaction.member;

    if (!member) {
        await interaction.reply({ content: '❌ Could not find your member data.', ephemeral: true });
        return true;
    }

    try {
        if (member.roles.cache.has(roleId)) {
            await member.roles.remove(roleId);
            const role = interaction.guild.roles.cache.get(roleId);
            await interaction.reply({ content: `✅ Removed **${role?.name || 'role'}** from you.`, ephemeral: true });
        } else {
            await member.roles.add(roleId);
            const role = interaction.guild.roles.cache.get(roleId);
            await interaction.reply({ content: `✅ Gave you **${role?.name || 'role'}**.`, ephemeral: true });
        }
    } catch (e) {
        await interaction.reply({ content: '❌ Failed to update your roles. The bot may lack permissions.', ephemeral: true });
    }

    return true;
}
