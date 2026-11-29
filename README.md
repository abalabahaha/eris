Eris [![NPM version](https://img.shields.io/npm/v/@zygout/eris.svg?style=flat-square&color=informational)](https://npmjs.com/package/@zygout/eris)
====

A Node.js wrapper for interfacing with Discord.

This is a maintained fork of [Eris](https://github.com/abalabahaha/eris). Eris has had no release since 0.18.0 in September 2024, and its pull requests are no longer merged. This fork keeps it up to date with the Discord API, keeps its API and style, and publishes new versions to npm as [`@zygout/eris`](https://npmjs.com/package/@zygout/eris).

About this fork
---------------

- **Kept up to date.** What Discord adds or changes in its API (endpoints, gateway events, components, voice) is added here, and bugs are fixed as they are reported. Each version is published to npm and listed with its changes on [the releases page](https://github.com/ZyGout/eris/releases).
- **The Eris API.** Classes, methods, events and options keep their Eris names. New features follow the same style: structure classes with camelCase properties, `Collection`s, JSDoc and typings. Most bots move over by only changing the dependency.
- **Versions.** Versions follow [semver](https://semver.org), starting from 0.19.0. While the version starts with 0, a minor release (0.19 to 0.20) can contain breaking changes, listed in its release notes. A patch release (0.19.0 to 0.19.1) never does.
- **Contributing.** Report bugs and ask for features in [the issues](https://github.com/ZyGout/eris/issues). Pull requests target the `dev` branch: see [CONTRIBUTING.md](CONTRIBUTING.md).

### Since Eris 0.18.0

- Voice works again: voice gateway v8, the encryption modes Discord now requires, and DAVE end-to-end encryption, which Discord requires for every call.
- Messages made of Components V2, and modals with labels, text displays, file uploads, radio groups and checkboxes.
- Monetization: entitlements, SKUs, subscriptions and premium buttons.
- Lobbies, user-installable apps (`contexts`, `integrationTypes`), entry point commands, activity instances, message search, guild tags, nameplates, gradient role colors, and the other fields Discord now sends.
- Fixes, such as command localizations and `defaultMemberPermissions` that never reached Discord, reaction buttons in DMs, and requests and logins that retried forever.

### Moving from Eris 0.18

Install the fork under the `eris` name (see [Installing](#installing)), then check these changes. Some come from work merged into Eris after 0.18.0 and never released:

- `createGuild`, `createGuildFromTemplate`, `deleteGuild`, `editGuildMFALevel`, `Guild#delete`, `Guild#editMFALevel` and `GuildTemplate#createGuild` are removed, since Discord no longer lets bots use them.
- The auto moderation methods (`createAutoModerationRule`, `editAutoModerationRule`, `getAutoModerationRule` and `getAutoModerationRules`) give `AutoModerationRule` objects with camelCase properties, such as `triggerType`, instead of the raw objects from Discord. The `autoModerationRule*` events give `AutoModerationRule` objects too, and `autoModerationRuleUpdate` now passes `(guild, rule, oldRule)` instead of `(guild, oldRule, newRule)`.
- `VoiceConnection#sendBuffer` and `sendNonce` are removed (`sendHeader` replaces them), and `VoiceConnection#modes` is an array.
- Voice no longer uses `tweetnacl`. It encrypts with Node's `crypto`, or with `sodium-native` or `@stablelib/xchacha20poly1305`.
- `Constants.GuildFeatures` no longer lists the features Discord retired, such as `COMMERCE` and `PRIVATE_THREADS`.
- In TypeScript, the rows of `ModalSubmitInteraction#data.components` can also be labels and text displays. Check a row's `type` before reading its `components`.

Some names were renamed but still work, marked as deprecated: `Constants.ComponentTypes.SELECT_MENU` (now `STRING_SELECT`, next to the new user, role, mentionable and channel selects), `Constants.ActivityTypes.GAME` (now `PLAYING`), and the TypeScript types `SelectMenuOptions`, `CreateAutoModerationRuleOptions` and `EditAutoModerationRuleOptions`.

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
