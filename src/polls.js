import { EmbedBuilder } from 'discord.js';

const NUMBER_EMOJIS = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣', '🔟'];

export async function handlePollCommand(message, args) {
    const fullText = args.join(' ');
    const parts = fullText.split('|').map(p => p.trim()).filter(p => p.length > 0);

    if (parts.length < 3) {
        return message.reply('**Usage:** `!poll <question> | <option1> | <option2> | ...` (2-10 options)');
    }

    const question = parts[0];
    const options = parts.slice(1);

    if (options.length > 10) {
        return message.reply('You can only have up to **10** options.');
    }

    const description = options.map((opt, i) => `${NUMBER_EMOJIS[i]} ${opt}`).join('\n\n');

    const embed = new EmbedBuilder()
        .setTitle(`📊 ${question}`)
        .setDescription(description)
        .setColor(0x3498db)
        .setFooter({ text: `Poll by ${message.author.tag} • React to vote!` })
        .setTimestamp();

    const pollMsg = await message.channel.send({ embeds: [embed] });

    for (let i = 0; i < options.length; i++) {
        await pollMsg.react(NUMBER_EMOJIS[i]);
    }
}

export async function handleQuickPollCommand(message, args) {
    const question = args.join(' ');
    if (!question) {
        return message.reply('**Usage:** `!quickpoll <question>`');
    }

    const embed = new EmbedBuilder()
        .setTitle(`📊 ${question}`)
        .setDescription('👍 Yes / 👎 No')
        .setColor(0x2ecc71)
        .setFooter({ text: `Poll by ${message.author.tag} • React to vote!` })
        .setTimestamp();

    const pollMsg = await message.channel.send({ embeds: [embed] });
    await pollMsg.react('👍');
    await pollMsg.react('👎');
}

export async function handlePollResultsCommand(message, args) {
    const messageId = args[0];
    if (!messageId) {
        return message.reply('**Usage:** `!pollresults <message_id>`');
    }

    let pollMsg;
    try {
        pollMsg = await message.channel.messages.fetch(messageId);
    } catch {
        return message.reply('Could not find that message in this channel.');
    }

    if (!pollMsg.embeds.length || !pollMsg.embeds[0].title?.startsWith('📊')) {
        return message.reply('That message does not appear to be a poll.');
    }

    const pollEmbed = pollMsg.embeds[0];
    const reactions = pollMsg.reactions.cache;

    const isQuickPoll = reactions.has('👍') && reactions.has('👎') && !reactions.has('1️⃣');

    let results = [];
    let totalVotes = 0;

    if (isQuickPoll) {
        const yesCount = (reactions.get('👍')?.count || 1) - 1;
        const noCount = (reactions.get('👎')?.count || 1) - 1;
        totalVotes = yesCount + noCount;
        results.push({ label: 'Yes 👍', votes: yesCount });
        results.push({ label: 'No 👎', votes: noCount });
    } else {
        for (let i = 0; i < NUMBER_EMOJIS.length; i++) {
            const reaction = reactions.get(NUMBER_EMOJIS[i]);
            if (!reaction) break;
            const votes = reaction.count - 1;
            const descLines = pollEmbed.description?.split('\n\n') || [];
            const optionText = descLines[i]?.replace(NUMBER_EMOJIS[i], '').trim() || `Option ${i + 1}`;
            totalVotes += votes;
            results.push({ label: optionText, votes });
        }
    }

    const barLength = 20;
    const resultLines = results.map(r => {
        const pct = totalVotes > 0 ? (r.votes / totalVotes) * 100 : 0;
        const filled = Math.round((pct / 100) * barLength);
        const bar = '█'.repeat(filled) + '░'.repeat(barLength - filled);
        return `**${r.label}**\n${bar} ${r.votes} votes (${pct.toFixed(1)}%)`;
    });

    const embed = new EmbedBuilder()
        .setTitle(`📊 Poll Results`)
        .setDescription(`**${pollEmbed.title.replace('📊 ', '')}**\n\n${resultLines.join('\n\n')}\n\n**Total votes:** ${totalVotes}`)
        .setColor(0xe67e22)
        .setTimestamp();

    await message.channel.send({ embeds: [embed] });
}
