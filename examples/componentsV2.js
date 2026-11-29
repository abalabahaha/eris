const Eris = require("@zygout/eris");

const Constants = Eris.Constants;

// Replace TOKEN with your bot account's token
const bot = new Eris("Bot TOKEN", {
  intents: [], // Interactions need no intent
});

bot.on("ready", async () => { // When the bot is ready
  console.log("Ready!"); // Log "Ready!"

  // Creating a command that already exists updates it
  await bot.createCommand({
    name: "profile",
    description: "Show your profile card",
    type: Constants.ApplicationCommandTypes.CHAT_INPUT,
  });
});

bot.on("error", (err) => {
  console.error(err); // or your preferred logger
});

bot.on("interactionCreate", (interaction) => {
  if (interaction instanceof Eris.CommandInteraction && interaction.data.name === "profile") {
    const user = interaction.member ? interaction.member.user : interaction.user;
    return interaction.createMessage({
      // With this flag, the message is made of components only: content and embeds are not allowed
      flags: Constants.MessageFlags.IS_COMPONENTS_V2,
      components: [
        {
          type: Constants.ComponentTypes.CONTAINER, // A box with an accent color, like an embed
          accent_color: 0x5865F2,
          components: [
            {
              type: Constants.ComponentTypes.SECTION, // Text with an image or a button on its right
              components: [
                {
                  type: Constants.ComponentTypes.TEXT_DISPLAY, // Markdown text
                  content: `## ${user.globalName || user.username}\nOn Discord since <t:${Math.floor(user.createdAt / 1000)}:D>`,
                },
              ],
              accessory: {
                type: Constants.ComponentTypes.THUMBNAIL,
                media: { url: user.dynamicAvatarURL("png", 256) },
              },
            },
            {
              type: Constants.ComponentTypes.SEPARATOR,
              divider: true,
              spacing: 1,
            },
            {
              type: Constants.ComponentTypes.ACTION_ROW,
              components: [
                {
                  type: Constants.ComponentTypes.BUTTON,
                  style: Constants.ButtonStyles.PRIMARY,
                  custom_id: "edit_bio",
                  label: "Edit bio",
                },
              ],
            },
          ],
        },
      ],
    });
  }

  if (interaction instanceof Eris.ComponentInteraction && interaction.data.custom_id === "edit_bio") {
    return interaction.createModal({
      custom_id: "bio_modal",
      title: "Edit bio",
      components: [
        {
          type: Constants.ComponentTypes.TEXT_DISPLAY,
          content: "Tell the others a bit about yourself.",
        },
        {
          type: Constants.ComponentTypes.LABEL, // A label wraps one input, with a title and a description
          label: "Bio",
          description: "Up to 200 characters",
          component: {
            type: Constants.ComponentTypes.TEXT_INPUT,
            custom_id: "bio",
            style: Constants.TextInputStyles.PARAGRAPH,
            max_length: 200,
          },
        },
        {
          type: Constants.ComponentTypes.LABEL,
          label: "Show it to everyone",
          component: {
            type: Constants.ComponentTypes.CHECKBOX,
            custom_id: "public",
          },
        },
      ],
    });
  }

  if (interaction instanceof Eris.ModalSubmitInteraction && interaction.data.custom_id === "bio_modal") {
    // Each label comes back with the value of its input
    const values = {};
    for (const row of interaction.data.components) {
      if (row.type === Constants.ComponentTypes.LABEL) {
        values[row.component.custom_id] = row.component.value;
      }
    }
    return interaction.createMessage({
      content: `New bio: ${values.bio}`,
      flags: values.public ? 0 : Constants.MessageFlags.EPHEMERAL, // Only the user sees it unless the box was checked
    });
  }
});

bot.connect(); // Get the bot to connect to Discord
