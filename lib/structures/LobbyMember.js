"use strict";

const Base = require("./Base");

/**
 * Represents a lobby member
 * @prop {String?} additionalName An additional display name of the member, such as an in-game character name
 * @prop {Number} flags The lobby member flags of the member. See `Constants.LobbyMemberFlags`
 * @prop {String} id The ID of the user
 * @prop {String} lobbyID The ID of the lobby
 * @prop {Object<String, String>?} metadata The metadata of the member, as key/value pairs
 */
class LobbyMember extends Base {
  constructor(data, client, lobbyID) {
    super(data.id);
    this._client = client;
    this.lobbyID = lobbyID;
    this.additionalName = data.additional_name !== undefined ? data.additional_name : null;
    this.flags = data.flags || 0;
    this.metadata = data.metadata !== undefined ? data.metadata : null;
  }

  /**
   * Create a single-use invite to the channel linked to the lobby for this member. The invite expires after one hour
   * @returns {Promise<Object>} An object containing the invite `code`
   */
  createChannelInvite() {
    return this._client.createLobbyChannelInvite.call(this._client, this.lobbyID, this.id);
  }

  /**
   * Edit this member
   * @arg {Object} options The properties to edit. See `Client#addLobbyMember` for the full list of options
   * @returns {Promise<LobbyMember>}
   */
  edit(options) {
    return this._client.addLobbyMember.call(this._client, this.lobbyID, this.id, options);
  }

  /**
   * Remove this member from the lobby
   * @returns {Promise}
   */
  remove() {
    return this._client.removeLobbyMember.call(this._client, this.lobbyID, this.id);
  }

  toJSON(props = []) {
    return super.toJSON([
      "additionalName",
      "flags",
      "lobbyID",
      "metadata",
      ...props,
    ]);
  }
}

module.exports = LobbyMember;
