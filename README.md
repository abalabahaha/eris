Eris [![NPM version](https://img.shields.io/npm/v/@zygout/eris.svg?style=flat-square&color=informational)](https://npmjs.com/package/@zygout/eris)
====

A Node.js wrapper for interfacing with Discord.

This is a maintained fork of [Eris](https://github.com/abalabahaha/eris), which has had no release since 0.18.0 in September 2024. It keeps the Eris API and follows the current Discord API: voice with end-to-end encryption (DAVE), Components V2, modals with labels, polls, soundboard, monetization, lobbies and more.

Installing
----------

You will need Node.js 10.4+. Refer to [the Getting Started section of the Eris docs](https://abal.moe/Eris/docs) for more details.

```
npm install eris@npm:@zygout/eris
```

This installs the package under the name `eris`, so `require("eris")`, the examples and code written for Eris work as is. To use its own name instead, run `npm install @zygout/eris` and `require("@zygout/eris")`.

This also installs the optional packages used for voice. If you don't need voice support, leave them out with `--omit=optional` (`--no-optional` on npm 6 and older).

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

- [The Eris website](https://abal.moe/Eris/) documents Eris 0.18. What this fork adds is documented in the JSDoc comments of `lib/` and in `index.d.ts`.
- [The GitHub repo](https://github.com/ZyGout/eris) is where this fork is developed. Report bugs and ask questions in its issues.
- [The npm package webpage](https://npmjs.com/package/@zygout/eris) is the webpage for the npm package.
- [The original Eris repo](https://github.com/abalabahaha/eris) is where Eris was developed up to 0.18.0.

License
-------

Refer to the [LICENSE](LICENSE) file.
