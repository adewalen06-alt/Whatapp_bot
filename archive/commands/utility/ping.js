/**
 * Ping Command - Check bot response time
 */
module.exports = {
  name: 'ping',
  aliases: ['p', 'speed', 'latency'],
  category: 'utility',
  description: 'Check bot response time',
  usage: '.ping',

  async execute(sock, msg, args, extra) {
    const start = Date.now();
    const elapsed = Date.now() - start;

    await extra.reply(`🏓 *Pong!*\n\n⚡ Response Time: *${elapsed}ms*\n🤖 Bot is online and running!`);
  }
};
