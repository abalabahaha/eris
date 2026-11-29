"use strict";

const Base = require("./Base");
const Endpoints = require("../rest/Endpoints");

/**
 * Represents a user
 * @prop {Number?} accentColor The user's banner color, or null if no banner color (REST only)
 * @prop {String?} animatedNameplateURL The URL of the user's nameplate asset (always a WEBM)
 * @prop {String?} avatar The hash of the user's avatar, or null if no avatar
 * @prop {Object?} avatarDecorationData The data of the user's avatar decoration, including the asset and sku ID, or null if no avatar decoration
 * @prop {String?} avatarDecorationURL The URL of the user's avatar decoration
 * @prop {String} avatarURL The URL of the user's avatar which can be either a JPG or GIF
 * @prop {String?} banner The hash of the user's banner, or null if no banner (REST only)
 * @prop {String?} bannerURL The URL of the user's banner
 * @prop {Boolean} bot Whether the user is an OAuth bot or not
 * @prop {Object?} collectibles The data for the user's collectibles, including their nameplate, or null if no collectibles. See [the official Discord API documentation entry](https://discord.com/developers/docs/resources/user#collectibles) for object structure
 * @prop {Number} createdAt Timestamp of the user's creation
 * @prop {String} defaultAvatar The hash for the default avatar of a user if there is no avatar set
 * @prop {String} defaultAvatarURL The URL of the user's default avatar
 * @prop {String} discriminator The discriminator of the user. If they've migrated to the new username system, this will be "0"
 * @prop {String?} globalName The user's display name, if it is set. For bots, this is the application name
 * @prop {String?} guildTagBadgeURL The URL of the badge of the user's primary guild tag
 * @prop {String} id The ID of the user
 * @prop {String} mention A string that mentions the user
 * @prop {Object?} primaryGuild The user's primary guild (guild tag), or null if not set
 * @prop {String?} primaryGuild.badge The hash of the guild tag badge
 * @prop {Boolean?} primaryGuild.identityEnabled Whether the user is displaying the primary guild's tag. `null` if the identity was cleared by the system
 * @prop {String?} primaryGuild.identityGuildID The ID of the user's primary guild
 * @prop {String?} primaryGuild.tag The text of the guild tag (up to 4 characters)
 * @prop {Number?} publicFlags Publicly visible flags for this user
 * @prop {String} staticAvatarURL The URL of the user's avatar (always a JPG)
 * @prop {String?} staticNameplateURL The static URL of the user's nameplate asset (always a PNG)
 * @prop {Boolean} system Whether the user is an official Discord system user (e.g. urgent messages)
 * @prop {String} username The username of the user
 */
class User extends Base {
  constructor(data, client) {
    super(data.id);
    if (!client) {
      this._missingClientError = new Error("Missing client in constructor"); // Preserve constructor callstack
    }
    this._client = client;
    this.bot = !!data.bot;
    this.system = !!data.system;
    this.update(data);
  }

  update(data) {
    if (data.avatar !== undefined) {
      this.avatar = data.avatar;
    }
    if (data.username !== undefined) {
      this.username = data.username;
    }
    if (data.global_name !== undefined) {
      this.globalName = data.global_name;
    }
    if (data.discriminator !== undefined) {
      this.discriminator = data.discriminator;
    }
    if (data.public_flags !== undefined) {
      this.publicFlags = data.public_flags;
    }
    if (data.banner !== undefined) {
      this.banner = data.banner;
    }
    if (data.accent_color !== undefined) {
      this.accentColor = data.accent_color;
    }
    if (data.avatar_decoration_data !== undefined) {
      this.avatarDecorationData = data.avatar_decoration_data;
    }
    if (data.collectibles !== undefined) {
      this.collectibles = data.collectibles;
    }
    if (data.primary_guild !== undefined) {
      this.primaryGuild = data.primary_guild
        ? {
            badge: data.primary_guild.badge,
            identityEnabled: data.primary_guild.identity_enabled,
            identityGuildID: data.primary_guild.identity_guild_id,
            tag: data.primary_guild.tag,
          }
        : null;
    }
  }

  get animatedNameplateURL() {
    if (!this.collectibles || !this.collectibles.nameplate) {
      return null;
    }
    return Endpoints.CDN_URL + Endpoints.USER_NAMEPLATE(this.collectibles.nameplate.asset, "asset.webm");
  }

  get avatarDecorationURL() {
    if (!this.avatarDecorationData) {
      return null;
    }
    if (this._missingClientError) {
      throw this._missingClientError;
    }
    return this._client._formatImage(Endpoints.USER_AVATAR_DECORATION(this.avatarDecorationData.asset), "png");
  }

  get avatarURL() {
    if (this._missingClientError) {
      throw this._missingClientError;
    }
    return this.avatar ? this._client._formatImage(Endpoints.USER_AVATAR(this.id, this.avatar)) : this.defaultAvatarURL;
  }

  get bannerURL() {
    if (!this.banner) {
      return null;
    }
    if (this._missingClientError) {
      throw this._missingClientError;
    }
    return this._client._formatImage(Endpoints.BANNER(this.id, this.banner));
  }

  get defaultAvatar() {
    return this.discriminator === "0" ? Base.getDiscordEpoch(this.id) % 6 : this.discriminator % 5;
  }

  get defaultAvatarURL() {
    return `${Endpoints.CDN_URL}${Endpoints.DEFAULT_USER_AVATAR(this.defaultAvatar)}.png`;
  }

  get guildTagBadgeURL() {
    if (!this.primaryGuild || !this.primaryGuild.badge || !this.primaryGuild.identityGuildID) {
      return null;
    }
    if (this._missingClientError) {
      throw this._missingClientError;
    }
    return this._client._formatImage(Endpoints.GUILD_TAG_BADGE(this.primaryGuild.identityGuildID, this.primaryGuild.badge), "png");
  }

  get mention() {
    return `<@${this.id}>`;
  }

  get staticAvatarURL() {
    if (this._missingClientError) {
      throw this._missingClientError;
    }
    return this.avatar ? this._client._formatImage(Endpoints.USER_AVATAR(this.id, this.avatar), "jpg") : this.defaultAvatarURL;
  }

  get staticNameplateURL() {
    if (!this.collectibles || !this.collectibles.nameplate) {
      return null;
    }
    return Endpoints.CDN_URL + Endpoints.USER_NAMEPLATE(this.collectibles.nameplate.asset, "static.png");
  }

  /**
   * Create a test entitlement for this user
   * @arg {String} skuID The ID of the SKU to grant to the user
   * @returns {Promise<Entitlement>}
   */
  createTestEntitlement(skuID) {
    return this._client.createTestEntitlement.call(this._client, {
      ownerID: this.id,
      ownerType: 2,
      skuID: skuID,
    });
  }

  /**
   * Delete an application identity of this user, along with its profile data
   * @arg {String} providerType The type of the external account provider
   * @arg {String} providerIssuedUserID The ID of the user in the external system
   * @arg {String} [providerID] The ID used by the provider to tell identities with the same type and user ID apart
   * @returns {Promise}
   */
  deleteApplicationIdentity(providerType, providerIssuedUserID, providerID) {
    return this._client.deleteApplicationIdentity.call(this._client, this.id, providerType, providerIssuedUserID, providerID);
  }

  /**
   * Get the user's avatar with the given format and size
   * @arg {String} [format] The filetype of the avatar ("jpg", "jpeg", "png", "gif", or "webp")
   * @arg {Number} [size] The size of the avatar (any power of two between 16 and 4096)
   * @returns {String}
   */
  dynamicAvatarURL(format, size) {
    if (!this.avatar) {
      return this.defaultAvatarURL;
    }
    if (this._missingClientError) {
      throw this._missingClientError;
    }
    return this._client._formatImage(Endpoints.USER_AVATAR(this.id, this.avatar), format, size);
  }

  /**
   * Get the user's banner with the given format and size
   * @arg {String} [format] The filetype of the banner ("jpg", "jpeg", "png", "gif", or "webp")
   * @arg {Number} [size] The size of the banner (any power of two between 16 and 4096)
   * @returns {String?}
   */
  dynamicBannerURL(format, size) {
    if (!this.banner) {
      return null;
    }
    if (this._missingClientError) {
      throw this._missingClientError;
    }
    return this._client._formatImage(Endpoints.BANNER(this.id, this.banner), format, size);
  }

  /**
   * Get the guild tag badge of the user with the given format and size
   * @arg {String} [format] The filetype of the badge ("jpg", "jpeg", "png", or "webp")
   * @arg {Number} [size] The size of the badge (any power of two between 16 and 4096)
   * @returns {String?}
   */
  dynamicGuildTagBadgeURL(format, size) {
    if (!this.primaryGuild || !this.primaryGuild.badge || !this.primaryGuild.identityGuildID) {
      return null;
    }
    if (this._missingClientError) {
      throw this._missingClientError;
    }
    return this._client._formatImage(Endpoints.GUILD_TAG_BADGE(this.primaryGuild.identityGuildID, this.primaryGuild.badge), format, size);
  }

  /**
   * Edit the game profile of this user, shown in the game stats widgets of their Discord profile
   * @arg {String} providerIssuedUserID The ID of the user in your system
   * @arg {Object} options The properties to edit. See `Client#editApplicationIdentityProfile` for the full list of options
   * @returns {Promise<Object?>}
   */
  editApplicationIdentityProfile(providerIssuedUserID, options) {
    return this._client.editApplicationIdentityProfile.call(this._client, this.id, providerIssuedUserID, options);
  }

  /**
   * Get the application identities of this user, without their profile data
   * @returns {Promise<Array<Object>>}
   */
  getApplicationIdentities() {
    return this._client.getUserApplicationIdentities.call(this._client, this.id);
  }

  /**
   * Get the game profile of this user, shown in the game stats widgets of their Discord profile
   * @arg {String} providerIssuedUserID The ID of the user in your system
   * @returns {Promise<Object>}
   */
  getApplicationIdentityProfile(providerIssuedUserID) {
    return this._client.getApplicationIdentityProfile.call(this._client, this.id, providerIssuedUserID);
  }

  /**
   * Get a DM channel with the user, or create one if it does not exist
   * @returns {Promise<DMChannel>}
   */
  getDMChannel() {
    return this._client.getDMChannel.call(this._client, this.id);
  }

  /**
   * Get the entitlements of this user
   * @arg {Object} [options] Options for the request. See `Client#getEntitlements` for the full list of options (`userID` is ignored)
   * @returns {Promise<Array<Entitlement>>}
   */
  getEntitlements(options = {}) {
    return this._client.getEntitlements.call(this._client, Object.assign({}, options, {
      userID: this.id,
    }));
  }

  toJSON(props = []) {
    return super.toJSON([
      "accentColor",
      "avatar",
      "avatarDecorationData",
      "banner",
      "bot",
      "collectibles",
      "discriminator",
      "globalName",
      "primaryGuild",
      "publicFlags",
      "system",
      "username",
      ...props,
    ]);
  }
}

module.exports = User;
