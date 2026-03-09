import { EmbedBuilder } from 'discord.js';

const eightBallResponses = [
  'It is certain.', 'It is decidedly so.', 'Without a doubt.',
  'Yes — definitely.', 'You may rely on it.', 'As I see it, yes.',
  'Most likely.', 'Outlook good.', 'Yes.', 'Signs point to yes.',
  'Reply hazy, try again.', 'Ask again later.', 'Better not tell you now.',
  'Cannot predict now.', 'Concentrate and ask again.',
  'Don\'t count on it.', 'My reply is no.', 'My sources say no.',
  'Outlook not so good.', 'Very doubtful.'
];

const funFacts = [
  'Honey never spoils. Archaeologists have found 3,000-year-old honey in Egyptian tombs that was still edible.',
  'Octopuses have three hearts and blue blood.',
  'A group of flamingos is called a "flamboyance."',
  'Bananas are berries, but strawberries are not.',
  'The shortest war in history lasted 38 to 45 minutes between Britain and Zanzibar in 1896.',
  'A day on Venus is longer than a year on Venus.',
  'There are more possible iterations of a game of chess than there are atoms in the known universe.',
  'Cows have best friends and get stressed when separated.',
  'The inventor of the Pringles can is buried in one.',
  'Sea otters hold hands when they sleep so they don\'t drift apart.',
  'Dolphins have names for each other.',
  'A group of pugs is called a "grumble."',
  'Wombat poop is cube-shaped.',
  'Sloths can hold their breath longer than dolphins can.',
  'An octopus has nine brains.',
  'The Eiffel Tower can grow up to 6 inches taller during the summer due to heat expansion.',
  'Hot water freezes faster than cold water. This is known as the Mpemba effect.',
  'Scotland\'s national animal is the unicorn.',
  'There\'s enough DNA in the average person\'s body to stretch from the sun to Pluto and back 17 times.',
  'A bolt of lightning is five times hotter than the surface of the sun.'
];

export function handleFunCommand(message, command, args) {
  switch (command) {
    case '8ball': return handle8Ball(message, args);
    case 'coinflip': return handleCoinflip(message);
    case 'roll': return handleRoll(message, args);
    case 'rps': return handleRPS(message, args);
    case 'rate': return handleRate(message, args);
    case 'choose': return handleChoose(message, args);
    case 'reverse': return handleReverse(message, args);
    case 'mock': return handleMock(message, args);
    case 'hack': return handleHack(message);
    case 'wanted': return handleWanted(message);
    case 'ship': return handleShip(message);
    case 'fact': return handleFact(message);
    default: return false;
  }
}

function handle8Ball(message, args) {
  const question = args.join(' ');
  if (!question) {
    return message.reply('❌ You need to ask a question! Usage: `!8ball <question>`');
  }
  const response = eightBallResponses[Math.floor(Math.random() * eightBallResponses.length)];
  const embed = new EmbedBuilder()
    .setTitle('🎱 Magic 8-Ball')
    .addFields(
      { name: 'Question', value: question },
      { name: 'Answer', value: response }
    )
    .setColor(0x5865F2)
    .setFooter({ text: `Asked by ${message.author.tag}` })
    .setTimestamp();
  return message.reply({ embeds: [embed] });
}

function handleCoinflip(message) {
  const result = Math.random() < 0.5 ? 'Heads' : 'Tails';
  const emoji = result === 'Heads' ? '🪙' : '💿';
  const embed = new EmbedBuilder()
    .setTitle(`${emoji} Coin Flip`)
    .setDescription(`The coin landed on **${result}**!`)
    .setColor(result === 'Heads' ? 0xFFD700 : 0xC0C0C0)
    .setTimestamp();
  return message.reply({ embeds: [embed] });
}

function handleRoll(message, args) {
  const sides = parseInt(args[0]) || 6;
  if (sides < 2 || sides > 1000) {
    return message.reply('❌ Please choose between 2 and 1000 sides.');
  }
  const result = Math.floor(Math.random() * sides) + 1;
  const embed = new EmbedBuilder()
    .setTitle('🎲 Dice Roll')
    .setDescription(`Rolling a **d${sides}**...\n\nYou rolled a **${result}**!`)
    .setColor(0x57F287)
    .setTimestamp();
  return message.reply({ embeds: [embed] });
}

function handleRPS(message, args) {
  const choices = ['rock', 'paper', 'scissors'];
  const userChoice = args[0]?.toLowerCase();
  if (!choices.includes(userChoice)) {
    return message.reply('❌ Choose `rock`, `paper`, or `scissors`! Usage: `!rps <choice>`');
  }
  const botChoice = choices[Math.floor(Math.random() * 3)];
  const emojis = { rock: '🪨', paper: '📄', scissors: '✂️' };

  let result;
  if (userChoice === botChoice) {
    result = "It's a **tie**! 🤝";
  } else if (
    (userChoice === 'rock' && botChoice === 'scissors') ||
    (userChoice === 'paper' && botChoice === 'rock') ||
    (userChoice === 'scissors' && botChoice === 'paper')
  ) {
    result = 'You **win**! 🎉';
  } else {
    result = 'You **lose**! 😔';
  }

  const embed = new EmbedBuilder()
    .setTitle('✊ Rock Paper Scissors')
    .addFields(
      { name: 'Your Choice', value: `${emojis[userChoice]} ${userChoice}`, inline: true },
      { name: 'My Choice', value: `${emojis[botChoice]} ${botChoice}`, inline: true },
      { name: 'Result', value: result }
    )
    .setColor(0xFEE75C)
    .setTimestamp();
  return message.reply({ embeds: [embed] });
}

function handleRate(message, args) {
  const thing = args.join(' ');
  if (!thing) {
    return message.reply('❌ What should I rate? Usage: `!rate <thing>`');
  }
  const rating = Math.floor(Math.random() * 11);
  const bar = '█'.repeat(rating) + '░'.repeat(10 - rating);
  const embed = new EmbedBuilder()
    .setTitle('⭐ Rating')
    .setDescription(`I rate **${thing}** a **${rating}/10**!\n\n${bar}`)
    .setColor(0xFEE75C)
    .setTimestamp();
  return message.reply({ embeds: [embed] });
}

function handleChoose(message, args) {
  const options = args.join(' ').split('|').map(o => o.trim()).filter(o => o.length > 0);
  if (options.length < 2) {
    return message.reply('❌ Give me at least 2 options separated by `|`! Usage: `!choose opt1 | opt2 | ...`');
  }
  const chosen = options[Math.floor(Math.random() * options.length)];
  const embed = new EmbedBuilder()
    .setTitle('🤔 I Choose...')
    .setDescription(`Out of ${options.length} options, I choose:\n\n🎯 **${chosen}**`)
    .setColor(0xEB459E)
    .setTimestamp();
  return message.reply({ embeds: [embed] });
}

function handleReverse(message, args) {
  const text = args.join(' ');
  if (!text) {
    return message.reply('❌ Give me text to reverse! Usage: `!reverse <text>`');
  }
  const reversed = [...text].reverse().join('');
  const embed = new EmbedBuilder()
    .setTitle('🔄 Reversed Text')
    .setDescription(reversed)
    .setColor(0x5865F2)
    .setTimestamp();
  return message.reply({ embeds: [embed] });
}

function handleMock(message, args) {
  const text = args.join(' ');
  if (!text) {
    return message.reply('❌ Give me text to mock! Usage: `!mock <text>`');
  }
  const mocked = [...text].map((c, i) => i % 2 === 0 ? c.toLowerCase() : c.toUpperCase()).join('');
  const embed = new EmbedBuilder()
    .setTitle('🧽 Mocking SpongeBob')
    .setDescription(mocked)
    .setColor(0xFEE75C)
    .setTimestamp();
  return message.reply({ embeds: [embed] });
}

async function handleHack(message) {
  const target = message.mentions.users.first();
  if (!target) {
    return message.reply('❌ Mention someone to hack! Usage: `!hack <@user>`');
  }

  const steps = [
    `Hacking ${target.tag}...`,
    'Finding Discord login... ██░░░░░░░░ 20%',
    'Bypassing 2FA... ████░░░░░░ 40%',
    'Accessing DMs... ██████░░░░ 60%',
    `Found email: ${target.tag.replace(/./g, '*').slice(0, 6)}@****.com`,
    'Downloading files... ████████░░ 80%',
    'Injecting virus... ██████████ 100%',
    `Successfully hacked ${target.tag}!\n\n...Just kidding! 😂`
  ];

  const msg = await message.reply(`\`\`\`\n${steps[0]}\n\`\`\``);
  for (let i = 1; i < steps.length; i++) {
    await new Promise(r => setTimeout(r, 1500));
    await msg.edit(`\`\`\`\n${steps.slice(0, i + 1).join('\n')}\n\`\`\``);
  }
}

function handleWanted(message) {
  const target = message.mentions.users.first() || message.author;
  const bounty = Math.floor(Math.random() * 1000000) + 1000;
  const embed = new EmbedBuilder()
    .setTitle('🤠 WANTED')
    .setDescription(`**DEAD OR ALIVE**\n\n**${target.tag}**\n\n💰 Bounty: **$${bounty.toLocaleString()}**`)
    .setThumbnail(target.displayAvatarURL({ size: 256 }))
    .setColor(0xED4245)
    .setFooter({ text: 'By order of the Sheriff' })
    .setTimestamp();
  return message.reply({ embeds: [embed] });
}

function handleShip(message) {
  const users = message.mentions.users;
  if (users.size < 2) {
    return message.reply('❌ Mention two users! Usage: `!ship <@user1> <@user2>`');
  }
  const usersArr = [...users.values()];
  const user1 = usersArr[0];
  const user2 = usersArr[1];
  const percentage = Math.floor(Math.random() * 101);

  let meter = '';
  let comment = '';
  if (percentage < 20) { meter = '💔'; comment = 'Not meant to be...'; }
  else if (percentage < 40) { meter = '❤️'; comment = 'There might be something...'; }
  else if (percentage < 60) { meter = '❤️❤️'; comment = 'Could work out!'; }
  else if (percentage < 80) { meter = '❤️❤️❤️'; comment = 'Great match!'; }
  else if (percentage < 100) { meter = '❤️❤️❤️❤️'; comment = 'Almost perfect!'; }
  else { meter = '❤️‍🔥❤️‍🔥❤️‍🔥❤️‍🔥❤️‍🔥'; comment = 'PERFECT MATCH! 💕'; }

  const bar = '█'.repeat(Math.floor(percentage / 10)) + '░'.repeat(10 - Math.floor(percentage / 10));

  const embed = new EmbedBuilder()
    .setTitle('💘 Love Ship')
    .setDescription(
      `**${user1.tag}** x **${user2.tag}**\n\n` +
      `${bar} **${percentage}%**\n\n` +
      `${meter}\n${comment}`
    )
    .setColor(0xEB459E)
    .setTimestamp();
  return message.reply({ embeds: [embed] });
}

function handleFact(message) {
  const fact = funFacts[Math.floor(Math.random() * funFacts.length)];
  const embed = new EmbedBuilder()
    .setTitle('🧠 Fun Fact')
    .setDescription(fact)
    .setColor(0x57F287)
    .setFooter({ text: `Requested by ${message.author.tag}` })
    .setTimestamp();
  return message.reply({ embeds: [embed] });
}
