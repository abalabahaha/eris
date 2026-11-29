const Eris = require("@zygout/eris");

// Voice needs the optional packages installed with Eris (see the README), and FFmpeg to play most files
// Replace TOKEN with your bot account's token
const bot = new Eris("Bot TOKEN", {
  // messageContent is privileged: enable "Message Content Intent" on your application's Bot page first
  intents: ["guilds", "guildMessages", "guildVoiceStates", "messageContent"],
});

const playCommand = "!play";

bot.on("ready", () => { // When the bot is ready
  console.log("Ready!"); // Log "Ready!"
});

bot.on("error", (err) => {
  console.error(err); // or your preferred logger
});

bot.on("messageCreate", (msg) => { // When a message is created
  if (msg.content.startsWith(playCommand)) { // If the message content starts with "!play "
    if (msg.content.length <= playCommand.length + 1) { // Check if a filename was specified
      bot.createMessage(msg.channel.id, "Please specify a filename.");
      return;
    }
    if (!msg.channel.guild) { // Check if the message was sent in a guild
      bot.createMessage(msg.channel.id, "This command can only be run in a server.");
      return;
    }
    if (!msg.member.voiceState.channelID) { // Check if the user is in a voice channel
      bot.createMessage(msg.channel.id, "You are not in a voice channel.");
      return;
    }
    const filename = msg.content.substring(playCommand.length + 1); // Get the filename
    bot.joinVoiceChannel(msg.member.voiceState.channelID).then((connection) => { // Join the user's voice channel
      if (connection.playing) { // Stop playing if the connection is playing something
        connection.stopPlaying();
      }
      connection.play(filename); // Play the file and notify the user
      bot.createMessage(msg.channel.id, `Now playing **${filename}**`);
      connection.once("end", () => {
        bot.createMessage(msg.channel.id, `Finished **${filename}**`); // Say when the file has finished playing
      });
    }).catch((err) => {
      // For example "4017: E2EE/DAVE protocol required" when @snazzah/davey is not installed
      bot.createMessage(msg.channel.id, "Error joining voice channel: " + err.message); // Notify the user if there is an error
      console.log(err); // Log the error
    });
  }
});

bot.connect(); // Get the bot to connect to Discord
