"use strict";

const assert = require("assert");
const Client = require("../lib/Client");
const Shard = require("../lib/gateway/Shard");
const { GatewayOPCodes } = require("../lib/Constants");

for (const type of ["READY", "RESUMED"]) {
  const client = new Client("Bot test", { intents: [] });
  client.shards._readyPacketCB = () => {};
  const shard = new Shard(0, client);
  const sent = [];
  shard.sendWS = (op) => sent.push(op);
  shard.checkReady = shard.restartGuildCreateTimeout = () => {};
  shard.status = type === "READY" ? "identifying" : "resuming";

  shard.wsEvent({ t: type, d: {
    user: { id: "1", bot: true, username: "test" },
    guilds: [],
    private_channels: [],
    session_id: "session",
    resume_gateway_url: "wss://example.invalid",
    application: { id: "1", flags: 0 },
  } });
  assert.deepStrictEqual(sent, [GatewayOPCodes.HEARTBEAT], `${type} should send one heartbeat`);

  shard.onPacket({ op: GatewayOPCodes.HEARTBEAT_ACK });
  assert(Number.isFinite(shard.latency), `${type} latency should be finite after the ACK`);
}
console.log("heartbeat latency: ok");
process.exit(0);
