"use strict";

const Base = require("./Base");

/**
 * Represents a SKU (premium offering of an application)
 * @prop {String} applicationID The ID of the parent application
 * @prop {Number} flags The SKU flags combined as a bitfield. See [the official Discord API documentation entry](https://discord.com/developers/docs/resources/sku#sku-object-sku-flags) for a list of flags
 * @prop {String} id The ID of the SKU
 * @prop {String} name The customer-facing name of the SKU
 * @prop {String} slug The system-generated URL slug based on the SKU's name
 * @prop {Number} type The type of the SKU. See [the official Discord API documentation entry](https://discord.com/developers/docs/resources/sku#sku-object-sku-types) for a list of types
 */
class SKU extends Base {
  constructor(data, client) {
    super(data.id);
    this._client = client;
    this.applicationID = data.application_id;
    this.flags = data.flags;
    this.name = data.name;
    this.slug = data.slug;
    this.type = data.type;
  }

  /**
   * Create a test entitlement for this SKU
   * @arg {String} ownerID The ID of the guild or user to grant the entitlement to
   * @arg {Number} ownerType The type of the owner. `1` for a guild, `2` for a user
   * @returns {Promise<Entitlement>}
   */
  createTestEntitlement(ownerID, ownerType) {
    return this._client.createTestEntitlement.call(this._client, {
      ownerID: ownerID,
      ownerType: ownerType,
      skuID: this.id,
    });
  }

  /**
   * Get the entitlements for this SKU
   * @arg {Object} [options] Options for the request. See `Client#getEntitlements` for the full list of options (`skuIDs` is ignored)
   * @returns {Promise<Array<Entitlement>>}
   */
  getEntitlements(options = {}) {
    return this._client.getEntitlements.call(this._client, Object.assign({}, options, {
      skuIDs: [this.id],
    }));
  }

  /**
   * Get a subscription to this SKU
   * @arg {String} subscriptionID The ID of the subscription
   * @returns {Promise<Subscription>}
   */
  getSKUSubscription(subscriptionID) {
    return this._client.getSKUSubscription.call(this._client, this.id, subscriptionID);
  }

  /**
   * Get the subscriptions to this SKU
   * @arg {Object} options Options for the request. See `Client#getSKUSubscriptions` for the full list of options
   * @returns {Promise<Array<Subscription>>}
   */
  getSKUSubscriptions(options) {
    return this._client.getSKUSubscriptions.call(this._client, this.id, options);
  }

  toJSON(props = []) {
    return super.toJSON([
      "applicationID",
      "flags",
      "name",
      "slug",
      "type",
      ...props,
    ]);
  }
}

module.exports = SKU;
