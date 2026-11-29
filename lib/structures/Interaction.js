"use strict";

const Base = require("./Base");
const Entitlement = require("./Entitlement");
const Permission = require("./Permission");
const { ApplicationIntegrationTypes, InteractionTypes } = require("../Constants");

/**
 * Represents an interaction. You also probably want to look at PingInteraction, CommandInteraction, ComponentInteraction, AutocompleteInteraction, ModalSubmitInteraction, and UnknownInteraction.
 * @prop {Boolean} acknowledged Whether or not the interaction has been acknowledged
 * @prop {Permission?} appPermissions The permissions the app has within the channel the interaction was sent from
 * @prop {String} applicationID The ID of the interaction's application
 * @prop {Number?} attachmentSizeLimit The maximum size of attachments (in bytes) the app can send in response to the interaction
 * @prop {Object} authorizingIntegrationOwners The IDs of the installation contexts that authorized the app for this interaction
 * @prop {String?} authorizingIntegrationOwners.guildInstall The ID of the guild the app is installed in (`"0"` if the interaction was triggered from the app's bot DM), if the app is installed in a guild
 * @prop {String?} authorizingIntegrationOwners.userInstall The ID of the user who installed the app, if the app is installed by a user
 * @prop {Number?} context The context the interaction was triggered from. `0` is a guild, `1` is the app's bot DM, `2` is a group DM or a DM other than the app's bot DM. See `Constants.InteractionContextTypes`
 * @prop {Number} createdAt Timestamp of the interaction's creation
 * @prop {Array<Entitlement>} entitlements The entitlements of the user and/or guild that triggered the interaction, for monetized apps
 * @prop {String?} guildLocale The guild's preferred locale, if the interaction was triggered from a guild
 * @prop {String} id The ID of the interaction
 * @prop {String?} locale The selected language of the user who triggered the interaction (not available on ping interactions)
 * @prop {String} token The interaction token (Interaction tokens are valid for 15 minutes after initial response and can be used to send followup messages but you must send an initial response within 3 seconds of receiving the event. If the 3 second deadline is exceeded, the token will be invalidated.)
 * @prop {Number} type 1 is a Ping, 2 is an Application Command, 3 is a Message Component, 4 is an Application Command Autocomplete, 5 is a Modal Submit
 * @prop {Number} version The interaction version
 */
class Interaction extends Base {
  constructor(data, client) {
    super(data.id);
    this._client = client;

    this.applicationID = data.application_id;
    this.token = data.token;
    this.type = data.type;
    this.version = data.version;
    this.acknowledged = false;

    if (data.app_permissions !== undefined) {
      this.appPermissions = new Permission(data.app_permissions);
    }
    if (data.attachment_size_limit !== undefined) {
      this.attachmentSizeLimit = data.attachment_size_limit;
    }
    const owners = data.authorizing_integration_owners || {};
    this.authorizingIntegrationOwners = {
      guildInstall: owners[ApplicationIntegrationTypes.GUILD_INSTALL],
      userInstall: owners[ApplicationIntegrationTypes.USER_INSTALL],
    };
    this.context = data.context !== undefined ? data.context : null;
    this.entitlements = data.entitlements ? data.entitlements.map((entitlement) => new Entitlement(entitlement, client)) : [];
    if (data.guild_locale !== undefined) {
      this.guildLocale = data.guild_locale;
    }
    if (data.locale !== undefined) {
      this.locale = data.locale;
    }
  }

  update() {
    this.acknowledged = true;
  }

  /**
   * Get the guild the interaction was triggered from. If the guild is not cached (e.g. user-installed apps), a partial guild is created from the interaction data
   * @arg {Object} data The raw interaction data
   * @returns {Guild}
   * @private
   */
  _resolveGuild(data) {
    if (this.channel && this.channel.guild instanceof Guild) {
      return this.channel.guild;
    }
    const guild = this._client.guilds.get(data.guild_id);
    if (guild) {
      return guild;
    }
    if (!this._partialGuild) {
      this._partialGuild = new Guild(Object.assign({}, data.guild, {
        id: data.guild_id,
      }), this._client);
    }
    return this._partialGuild;
  }

  /**
   * Create or update a member from raw interaction member data
   * @arg {Object} member The raw member data
   * @arg {Object} data The raw interaction data
   * @returns {Member}
   * @private
   */
  _resolveMember(member, data) {
    if (member.user) {
      member.id = member.user.id;
    }
    const guild = this._resolveGuild(data);
    return guild.members.update(member, guild);
  }

  static from(data, client) {
    switch (data.type) {
      case InteractionTypes.PING: {
        return new PingInteraction(data, client);
      }
      case InteractionTypes.APPLICATION_COMMAND: {
        return new CommandInteraction(data, client);
      }
      case InteractionTypes.MESSAGE_COMPONENT: {
        return new ComponentInteraction(data, client);
      }
      case InteractionTypes.APPLICATION_COMMAND_AUTOCOMPLETE: {
        return new AutocompleteInteraction(data, client);
      }
      case InteractionTypes.MODAL_SUBMIT: {
        return new ModalSubmitInteraction(data, client);
      }
    }

    client.emit("warn", new Error(`Unknown interaction type: ${data.type}\n${JSON.stringify(data)}`));
    return new UnknownInteraction(data, client);
  }
}

module.exports = Interaction;

// Circular import
const Guild = require("./Guild");
const PingInteraction = require("./PingInteraction");
const CommandInteraction = require("./CommandInteraction");
const ComponentInteraction = require("./ComponentInteraction");
const AutocompleteInteraction = require("./AutocompleteInteraction");
const ModalSubmitInteraction = require("./ModalSubmitInteraction.js");
const UnknownInteraction = require("./UnknownInteraction");
