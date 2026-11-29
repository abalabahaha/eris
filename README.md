Eris [![NPM version](https://img.shields.io/npm/v/@zygout/eris.svg?style=flat-square&color=informational)](https://npmjs.com/package/@zygout/eris)
====

A Node.js wrapper for interfacing with Discord.

This is a maintained fork of [Eris](https://github.com/abalabahaha/eris). Eris has had no release since 0.18.0 in September 2024, and its pull requests are no longer merged. This fork keeps it up to date with the Discord API, keeps its API and style, and publishes new versions to npm as [`@zygout/eris`](https://npmjs.com/package/@zygout/eris).

Installing
----------

You will need Node.js 10.4+.

```
npm install @zygout/eris
```

Voice support uses the optional dependencies and [FFmpeg](https://ffmpeg.org). If you don't need voice support, add `--omit=optional`.

To keep `require("eris")` in an existing bot, install it under the `eris` name:

```
npm install eris@npm:@zygout/eris
```

Ping Pong Example
-----------------

```js
const Eris = require("@zygout/eris");

// Replace TOKEN with your bot account's token
const bot = new Eris("Bot TOKEN", {
  intents: [
    "guilds",
    "guildMessages",
    "messageContent", // Enable "Message Content Intent" on your application's Bot page first
  ],
});

bot.on("ready", () => { // When the bot is ready
  console.log("Ready!"); // Log "Ready!"
});

bot.on("error", (err) => {
  console.error(err); // or your preferred logger
});

bot.on("messageCreate", (msg) => { // When a message is created
  if (msg.content === "!ping") { // If the message content is "!ping"
    bot.createMessage(msg.channel.id, "Pong!"); // Send a message in the same channel with "Pong!"
  } else if (msg.content === "!pong") { // Otherwise, if the message is "!pong"
    bot.createMessage(msg.channel.id, "Ping!"); // Respond with "Ping!"
  }
});

bot.connect(); // Get the bot to connect to Discord
```

More examples can be found in [the examples folder](examples).

Useful Links
------------

- [The Eris docs](https://abal.moe/Eris/docs) have more details and documentation.
- [The GitHub repo](https://github.com/ZyGout/eris) is where development happens. Report bugs in its [issues](https://github.com/ZyGout/eris/issues).
- [The NPM package webpage](https://npmjs.com/package/@zygout/eris) is the webpage for the NPM package.

License
-------

Refer to the [LICENSE](LICENSE) file.
