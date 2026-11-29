Eris [![NPM version](https://img.shields.io/npm/v/eris.svg?style=flat-square&color=informational)](https://npmjs.com/package/eris)
====

A Node.js wrapper for interfacing with Discord.

Installing
----------

You will need Node.js 10.4+. Refer to [the Getting Started section of the docs](https://abal.moe/Eris/docs) for more details.

```
npm install eris
```

This also installs the optional packages used for voice. If you don't need voice support, leave them out with `npm install eris --omit=optional` (`--no-optional` on npm 6 and older).

Voice support relies on:

- `@snazzah/davey`, for end-to-end encryption (the DAVE protocol). Discord requires it for voice calls: without it, Discord refuses the connection with close code `4017`.
- `@stablelib/xchacha20poly1305`, for transport encryption when AES-256-GCM is not available in your Node.js build. `sodium-native` works too.
- `opusscript`, to encode audio to Opus. `@discordjs/opus` is faster and is used instead when it is installed.
- [FFmpeg](https://ffmpeg.org) on your `PATH`, to play files that are not already Opus in an Ogg, WebM or DCA container.

Ping Pong Example
-----------------

```js
const Eris = require("eris");

// Replace TOKEN with your bot account's token
const bot = new Eris("Bot TOKEN", {
    intents: [
        "guilds",
        "guildMessages",
        "directMessages",
        "messageContent" // Privileged: enable "Message Content Intent" on your application's Bot page first
    ]
});

bot.on("ready", () => { // When the bot is ready
    console.log("Ready!"); // Log "Ready!"
});

bot.on("error", (err) => {
  console.error(err); // or your preferred logger
});

bot.on("messageCreate", (msg) => { // When a message is created
    if(msg.content === "!ping") { // If the message content is "!ping"
        bot.createMessage(msg.channel.id, "Pong!");
        // Send a message in the same channel with "Pong!"
    } else if(msg.content === "!pong") { // Otherwise, if the message is "!pong"
        bot.createMessage(msg.channel.id, "Ping!");
        // Respond with "Ping!"
    }
});

bot.connect(); // Get the bot to connect to Discord
```

Without the `messageContent` intent, `msg.content` is empty, except in DMs and in messages that mention your bot. Slash commands don't need it: see [applicationCommands.js](examples/applicationCommands.js).

More examples can be found in [the examples folder](examples), including messages made of Components V2 and modals in [componentsV2.js](examples/componentsV2.js).

Useful Links
------------

- [The website](https://abal.moe/Eris/) has more details and documentation.
- [The official Eris server](https://abal.moe/Eris/invite) is the best place to get support.
- [The GitHub repo](https://github.com/abalabahaha/eris) is where development primarily happens.
- [The NPM package webpage](https://npmjs.com/package/eris) is, well, the webpage for the NPM package.

License
-------

Refer to the [LICENSE](LICENSE) file.
