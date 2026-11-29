"use strict";

const Base = require("./Base");
const Collection = require("../util/Collection");
const LobbyMember = require("./LobbyMember");

/**
 * Represents a lobby, a group of users of an application who can chat together, for example in a game through the Discord Social SDK
 * @prop {String} applicationID The ID of the application that created the lobby
 * @prop {String} id The ID of the lobby
 * @prop {(TextChannel | NewsChannel | VoiceChannel | StageChannel | ForumChannel | MediaChannel | ThreadChannel)?} linkedChannel The guild channel linked to the lobby, if any
 * @prop {Collection<LobbyMember>} members The members of the lobby
 * @prop {Object<String, String>?} metadata The metadata of the lobby, as key/value pairs
 */
class Lobby extends Base {
  constructor(data, client) {
    super(data.id);
    this._client = client;
    this.applicationID = data.application_id;
    this.linkedChannel = data.linked_channel ? client.getChannel(data.linked_channel.id) || Channel.from(data.linked_channel, client) : null;
    this.members = new Collection(LobbyMember);
    if (data.members) {
      for (const member of data.members) {
        this.members.add(new LobbyMember(member, client, this.id));
      }
    }
    this.metadata = data.metadata !== undefined ? data.metadata : null;
  }

  /**
   * Add a user to this lobby, or update them if they are already a member
   * @arg {String} userID The ID of the user
   * @arg {Object} [options] The properties of the member. See `Client#addLobbyMember` for the full list of options
   * @returns {Promise<LobbyMember>}
   */
  addMember(userID, options) {
    return this._client.addLobbyMember.call(this._client, this.id, userID, options);
  }

  /**
   * Add, update or remove up to 25 members of this lobby
   * @arg {Array<Object>} members The members to add, update or remove. See `Client#bulkEditLobbyMembers` for the full list of options
   * @returns {Promise<Array<LobbyMember>>} The added and updated members
   */
  bulkEditMembers(members) {
    return this._client.bulkEditLobbyMembers.call(this._client, this.id, members);
  }

  /**
   * Create a single-use invite to the channel linked to this lobby for a member. The invite expires after one hour
   * @arg {String} userID The ID of the member
   * @returns {Promise<Object>} An object containing the invite `code`
   */
  createChannelInvite(userID) {
    return this._client.createLobbyChannelInvite.call(this._client, this.id, userID);
  }

  /**
   * Delete this lobby
   * @returns {Promise}
   */
  delete() {
    return this._client.deleteLobby.call(this._client, this.id);
  }

  /**
   * Edit this lobby
   * @arg {Object} options The properties to edit. See `Client#editLobby` for the full list of options
   * @returns {Promise<Lobby>}
   */
  edit(options) {
    return this._client.editLobby.call(this._client, this.id, options);
  }

  /**
   * Set the moderation metadata of a message of this lobby
   * @arg {String} messageID The ID of the message
   * @arg {Object<String, String>} metadata The moderation metadata, as key/value pairs. See `Client#editLobbyMessageModerationMetadata` for the limits
   * @returns {Promise}
   */
  editMessageModerationMetadata(messageID, metadata) {
    return this._client.editLobbyMessageModerationMetadata.call(this._client, this.id, messageID, metadata);
  }

  /**
   * Remove a member from this lobby
   * @arg {String} userID The ID of the member
   * @returns {Promise}
   */
  removeMember(userID) {
    return this._client.removeLobbyMember.call(this._client, this.id, userID);
  }

  toJSON(props = []) {
    return super.toJSON([
      "applicationID",
      "linkedChannel",
      "members",
      "metadata",
      ...props,
    ]);
  }
}

module.exports = Lobby;

// Circular import
const Channel = require("./Channel");
