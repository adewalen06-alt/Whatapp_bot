const QUESTIONS = [
    'What is something you have done that you have never told anyone here?',
    'What is one thing you would change about your past?',
    'Who was your first crush?',
    'What is the most embarrassing thing that has happened to you?',
    'What is a small lie you have told recently?',
    'What is a fear you rarely talk about?',
    'What is the kindest thing someone has done for you?',
    'What is a habit you would like to change?',
    'What is something you wish people understood about you?',
    'What is the funniest misunderstanding you have had?',
    'What is a talent you wish you had?',
    'What is something you are proud of but do not mention often?',
    'What is the strangest dream you remember?',
    'What is one thing you would do if you knew you could not fail?',
    'What is the most unusual food you have tried?',
    'What is a song you secretly enjoy?',
    'What is a promise you made to yourself?',
    'What is something you would like to learn this year?',
    'What is the most spontaneous thing you have done?',
    'What is one question you wish someone would ask you?'
];

module.exports = {
    name: 'truth',
    aliases: [],
    category: 'fun',
    desc: 'Get a random truth question',
    usage: 'truth',
    execute: async (sock, msg, args, extra) => {
      const question = QUESTIONS[Math.floor(Math.random() * QUESTIONS.length)];
      await extra.reply(question);
    }
  };
  