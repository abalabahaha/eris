"use strict";

const Base = require("./Base");
const emitDeprecation = require("../util/emitDeprecation");
const Endpoints = require("../rest/Endpoints");
const User = require("./User");
const VoiceState = require("./VoiceState");

/**
 * Represents a server member
 * @prop {Number?} accentColor The user's banner color, or null if no banner color (REST only)
 * @prop {Array<Object>?} activities The member's current activities
 * @prop {String?} animatedNameplateURL The URL of the user's nameplate asset (always a WEBM)
 * @prop {String?} avatar The hash of the member's guild avatar, or null if no guild avatar
 * @prop {Object?} avatarDecorationData The data of the member's avatar decoration (guild-specific if set, otherwise the user's), including the asset and sku ID, or null if no avatar decoration
 * @prop {String?} avatarDecorationURL The URL of the member's avatar decoration
 * @prop {String} avatarURL The URL of the user's avatar which can be either a JPG or GIF
 * @prop {String?} banner The hash of the member's guild banner, or the hash of the user's banner (REST only) if the member has no guild banner
 * @prop {String?} bannerURL The URL of the member's guild banner if they have one, otherwise the URL of the user's banner
 * @prop {Boolean} bot Whether the user is an OAuth bot or not
 * @prop {Object?} clientStatus The member's per-client status
 * @prop {String} clientStatus.desktop The member's status on desktop. Either "online", "idle", "dnd", or "offline". Will be "offline" for bots
 * @prop {String} clientStatus.mobile The member's status on mobile. Either "online", "idle", "dnd", or "offline". Will be "offline" for bots
 * @prop {String} clientStatus.web The member's status on web. Either "online", "idle", "dnd", or "offline". Will be "online" for bots
 * @prop {Object?} collectibles The data for the member's collectibles (guild-specific if set, otherwise the user's), including their nameplate, or null if no collectibles. See [the official Discord API documentation entry](https://discord.com/developers/docs/resources/user#collectibles) for object structure
 * @prop {Number?} communicationDisabledUntil Timestamp of timeout expiry. If `null`, the member is not timed out
 * @prop {Number} createdAt Timestamp of user creation
 * @prop {String} defaultAvatar The hash for the default avatar of a user if there is no avatar set
 * @prop {String} defaultAvatarURL The URL of the user's default avatar
 * @prop {String} discriminator The discriminator of the user. If they've migrated to the new username system, this will be "0"
 * @prop {Number} flags The member's flags (see Constants)
 * @prop {Object?} game The active game the member is playing
 * @prop {String} game.name The name of the active game
 * @prop {Number} game.type The type of the active game (0 is default, 1 is Twitch, 2 is YouTube)
 * @prop {String?} game.url The url of the active game
 * @prop {String?} globalName The user's display name, if it is set. For bots, this is the application name
 * @prop {Guild} guild The guild the member is in
 * @prop {String} id The ID of the member
 * @prop {Number?} joinedAt Timestamp of when the member joined the guild (Note: Member objects retrieved from `Client#voiceStateUpdate` events will have `joinedAt` set as `null` if the member was invited as a guest)
 * @prop {String} mention A string that mentions the member
 * @prop {String?} nick The server nickname of the member
 * @prop {Boolean?} pending Whether the member has passed the guild's Membership Screening requirements
 * @prop {Permission} permission [DEPRECATED] The guild-wide permissions of the member. Use Member#permissions instead
 * @prop {Permission} permissions The guild-wide permissions of the member
 * @prop {Number?} premiumSince Timestamp of when the member boosted the guild
 * @prop {Array<String>} roles An array of role IDs this member is a part of
 * @prop {String} staticAvatarURL The URL of the user's avatar (always a JPG)
 * @prop {String?} staticNameplateURL The static URL of the user's nameplate asset (always a PNG)
 * @prop {String} status The member's status. Either "online", "idle", "dnd", or "offline"
 * @prop {User} user The user object of the member
 * @prop {String} username The username of the user
 * @prop {VoiceState} voiceState The voice state of the member
 */
class Member extends Base {
  constructor(data, guild, client) {
    super(data.id || data.user.id);
    if (!data.id && data.user) {
      data.id = data.user.id;
    }
    if ((this.guild = guild)) {
      this.user = guild._client.users.get(data.id);
      if (!this.user && data.user) {
        this.user = guild._client.users.add(data.user, guild._client);
      }
      if (!this.user) {
        throw new Error("User associated with Member not found: " + data.id);
      }
    } else if (data.user) {
      if (!client) {
        this.user = new User(data.user);
      } else {
        this.user = client.users.update(data.user, client);
      }
    } else {
      this.user = null;
    }

    this.nick = null;
    this.roles = [];
    this.update(data);
  }

  update(data) {
    // Handle updates from voice states
    if (data.hasOwnProperty("channel_id") && this.guild) {
      const state = this.guild.voiceStates.get(this.id);
      if (data.channel_id === null && !data.mute && !data.deaf) {
        this.guild.voiceStates.delete(this.id);
      } else if (state) {
        state.update(data);
      } else if (data.channel_id || data.mute || data.deaf || data.suppress) {
        this.guild.voiceStates.update(data);
      }
      if (data.hasOwnProperty("member")) {
        data = data.member;
      }
    }
    if (data.status !== undefined) {
      this.status = data.status;
    }
    if (data.joined_at !== undefined) {
      this.joinedAt = data.joined_at ? Date.parse(data.joined_at) : null;
    }
    if (data.client_status !== undefined) {
      this.clientStatus = Object.assign({ web: "offline", desktop: "offline", mobile: "offline" }, data.client_status);
    }
    if (data.activities !== undefined) {
      this.activities = data.activities;
    }
    if (data.premium_since !== undefined) {
      this.premiumSince = data.premium_since === null ? null : Date.parse(data.premium_since);
    }
    if (data.nick !== undefined) {
      this.nick = data.nick;
    }
    if (data.roles !== undefined) {
      this.roles = data.roles;
    }
    if (data.pending !== undefined) {
      this.pending = data.pending;
    }
    if (data.avatar !== undefined) {
      this.avatar = data.avatar;
    }
    if (data.avatar_decoration_data !== undefined) {
      this._avatarDecorationData = data.avatar_decoration_data;
    }
    if (data.banner !== undefined) {
      this._banner = data.banner;
    }
    if (data.collectibles !== undefined) {
      this._collectibles = data.collectibles;
    }
    if (data.communication_disabled_until !== undefined) {
      if (data.communication_disabled_until !== null) {
        this.communicationDisabledUntil = Date.parse(data.communication_disabled_until);
      } else {
        this.communicationDisabledUntil = data.communication_disabled_until;
      }
    }
    if (data.flags !== undefined) {
      this.flags = data.flags;
    }
    if (data.user !== undefined) {
      this.user.update(data.user);
    }
  }

  get accentColor() {
    return this.user.accentColor;
  }

  get animatedNameplateURL() {
    const collectibles = this.collectibles;
    if (!collectibles || !collectibles.nameplate) {
      return null;
    }
    return Endpoints.CDN_URL + Endpoints.USER_NAMEPLATE(collectibles.nameplate.asset, "asset.webm");
  }

  get avatarDecorationData() {
    return this._avatarDecorationData || this.user.avatarDecorationData;
  }

  get avatarDecorationURL() {
    if (!this._avatarDecorationData) {
      return this.user.avatarDecorationURL;
    }
    return this.guild._client._formatImage(Endpoints.USER_AVATAR_DECORATION(this._avatarDecorationData.asset), "png");
  }

  get avatarURL() {
    return this.avatar ? this.guild._client._formatImage(Endpoints.GUILD_AVATAR(this.guild.id, this.id, this.avatar)) : this.user.avatarURL;
  }

  get banner() {
    return this._banner || this.user.banner;
  }

  get bannerURL() {
    return this._banner ? this.guild._client._formatImage(Endpoints.GUILD_MEMBER_BANNER(this.guild.id, this.id, this._banner)) : this.user.bannerURL;
  }

  get bot() {
    return this.user.bot;
  }

  get collectibles() {
    return this._collectibles || this.user.collectibles;
  }

  get createdAt() {
    return this.user.createdAt;
  }

  get defaultAvatar() {
    return this.user.defaultAvatar;
  }

  get defaultAvatarURL() {
    return this.user.defaultAvatarURL;
  }

  get discriminator() {
    return this.user.discriminator;
  }

  get globalName() {
    return this.user.globalName;
  }

  get mention() {
    return `<@!${this.id}>`;
  }

  get permission() {
    emitDeprecation("MEMBER_PERMISSION");
    this.guild._client.emit("warn", "[DEPRECATED] Member#permission is deprecated. Use Member#permissions instead");
    return this.permissions;
  }

  get permissions() {
    return this.guild.permissionsOf(this);
  }

  get staticAvatarURL() {
    return this.user.staticAvatarURL;
  }

  get staticNameplateURL() {
    const collectibles = this.collectibles;
    if (!collectibles || !collectibles.nameplate) {
      return null;
    }
    return Endpoints.CDN_URL + Endpoints.USER_NAMEPLATE(collectibles.nameplate.asset, "static.png");
  }

  get username() {
    return this.user.username;
  }

  get voiceState() {
    if (this.guild && this.guild.voiceStates.has(this.id)) {
      return this.guild.voiceStates.get(this.id);
    } else {
      return new VoiceState({
        id: this.id,
      });
    }
  }

  get game() {
    return this.activities && this.activities.length > 0 ? this.activities[0] : null;
  }

  /**
   * Add a role to the guild member
   * @arg {String} roleID The ID of the role
   * @arg {String} [reason] The reason to be displayed in audit logs
   * @returns {Promise}
   */
  addRole(roleID, reason) {
    return this.guild._client.addGuildMemberRole.call(this.guild._client, this.guild.id, this.id, roleID, reason);
  }

  /**
   * Ban the user from the guild
   * @arg {Number} [options.deleteMessageDays=0] [DEPRECATED] Number of days to delete messages for, between 0-7 inclusive
   * @arg {Number} [options.deleteMessageSeconds=0] Number of seconds to delete messages for, between 0 and 604,800 inclusive
   * @arg {String} [options.reason] The reason to be displayed in audit logs
   * @arg {String} [reason] [DEPRECATED] The reason to be displayed in audit logs
   * @returns {Promise}
   */
  ban(options, reason) {
    return this.guild._client.banGuildMember.call(this.guild._client, this.guild.id, this.id, options, reason);
  }

  /**
   * Get the member's avatar with the given format and size
   * @arg {String} [format] The filetype of the avatar ("jpg", "jpeg", "png", "gif", or "webp")
   * @arg {Number} [size] The size of the avatar (any power of two between 16 and 4096)
   * @returns {String}
   */
  dynamicAvatarURL(format, size) {
    if (!this.avatar) {
      return this.user.dynamicAvatarURL(format, size);
    }
    return this.guild._client._formatImage(Endpoints.GUILD_AVATAR(this.guild.id, this.id, this.avatar), format, size);
  }

  /**
   * Get the member's banner with the given format and size. Falls back to the user's banner if the member has no guild banner
   * @arg {String} [format] The filetype of the banner ("jpg", "jpeg", "png", "gif", or "webp")
   * @arg {Number} [size] The size of the banner (any power of two between 16 and 4096)
   * @returns {String?}
   */
  dynamicBannerURL(format, size) {
    if (!this._banner) {
      return this.user.dynamicBannerURL(format, size);
    }
    return this.guild._client._formatImage(Endpoints.GUILD_MEMBER_BANNER(this.guild.id, this.id, this._banner), format, size);
  }

  /**
   * Edit the guild member
   * @arg {Object} options The properties to edit
   * @arg {String?} [options.avatar] The new avatar for the bot user for this guild, as a base64 data URI. Only available when editing the current bot user. Note: base64 strings alone are not base64 data URI strings
   * @arg {String?} [options.banner] The new banner for the bot user for this guild, as a base64 data URI. Only available when editing the current bot user. Note: base64 strings alone are not base64 data URI strings
   * @arg {String?} [options.bio] The new bio for the bot user for this guild. Only available when editing the current bot user
   * @arg {String?} [options.channelID] The ID of the voice channel to move the member to (must be in voice). Set to `null` to disconnect the member
   * @arg {Date?} [options.communicationDisabledUntil] When the user's timeout should expire. Set to `null` to instantly remove timeout
   * @arg {Boolean} [options.deaf] Server deafen the user
   * @arg {Number} [options.flags] The user's flags - `OR` the `BYPASSES_VERIFICATION` flag (4) to make the member exempt from verification requirements, `NAND` the flag to make the member not exempt
   * @arg {Boolean} [options.mute] Server mute the user
   * @arg {String} [options.nick] Set the user's server nickname, "" to remove
   * @arg {Array<String>} [options.roles] The array of role IDs the user should have
   * @arg {String} [reason] The reason to be displayed in audit logs
   * @returns {Promise}
   */
  edit(options, reason) {
    return this.guild._client.editGuildMember.call(this.guild._client, this.guild.id, this.id, options, reason);
  }

  /**
   * Kick the member from the guild
   * @arg {String} [reason] The reason to be displayed in audit logs
   * @returns {Promise}
   */
  kick(reason) {
    return this.guild._client.kickGuildMember.call(this.guild._client, this.guild.id, this.id, reason);
  }

  /**
   * Remove a role from the guild member
   * @arg {String} roleID The ID of the role
   * @arg {String} [reason] The reason to be displayed in audit logs
   * @returns {Promise}
   */
  removeRole(roleID, reason) {
    return this.guild._client.removeGuildMemberRole.call(this.guild._client, this.guild.id, this.id, roleID, reason);
  }

  /**
   * Unban the user from the guild
   * @arg {String} [reason] The reason to be displayed in audit logs
   * @returns {Promise}
   */
  unban(reason) {
    return this.guild._client.unbanGuildMember.call(this.guild._client, this.guild.id, this.id, reason);
  }

  toJSON(props = []) {
    return super.toJSON([
      "activities",
      "avatar",
      "banner",
      "communicationDisabledUntil",
      "joinedAt",
      "nick",
      "pending",
      "premiumSince",
      "roles",
      "status",
      "user",
      "voiceState",
      ...props,
    ]);
  }
}

module.exports = Member;
