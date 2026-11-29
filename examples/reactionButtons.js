const Eris = require("@zygout/eris");

// Replace TOKEN with your bot account's token
const bot = new Eris.CommandClient("Bot TOKEN", {
  // Commands are read from the message content. messageContent is privileged: enable "Message Content Intent" on your application's Bot page first
  intents: ["guilds", "guildMessages", "guildMessageReactions", "directMessages", "directMessageReactions", "messageContent"],
}, {
  description: "A test bot made with Eris",
  owner: "somebody",
  prefix: "!",
});

bot.on("ready", () => { // When the bot is ready
  console.log("Ready!"); // Log "Ready!"
});

bot.on("error", (err) => {
  console.error(err); // or your preferred logger
});

bot.registerCommand("ping", "Pong!", { // Make a ping command
// Responds with "Pong!" when someone says "!ping"
  description: "Pong!",
  fullDescription: "This command could be used to check if the bot is up. Or entertainment when you're bored.",
  reactionButtons: [ // Add reaction buttons to the command
    {
      emoji: "⬅",
      type: "edit",
      response: (msg) => { // Reverse the message content
        return msg.content.split("").reverse().join("");
      },
    },
    {
      emoji: "🔁",
      type: "edit", // Pick a new pong variation
      response: ["Pang!", "Peng!", "Ping!", "Pong!", "Pung!"],
    },
    {
      emoji: "⏹",
      type: "cancel", // Stop listening for reactions
    },
  ],
  reactionButtonTimeout: 30000, // After 30 seconds, the buttons won't work anymore
});

bot.connect();
