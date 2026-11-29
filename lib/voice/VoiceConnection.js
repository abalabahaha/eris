"use strict";

const util = require("util");
const Base = require("../structures/Base");
const ChildProcess = require("child_process");
const { GatewayOPCodes, VOICE_VERSION, VoiceOPCodes } = require("../Constants");
const Dgram = require("dgram");
const Net = require("net");
const Piper = require("./Piper");
const VoiceDataStream = require("./VoiceDataStream");
const { createOpus } = require("../util/Opus");

const WebSocket = typeof window !== "undefined" ? require("../util/BrowserWebSocket") : require("ws");

let EventEmitter;
try {
  EventEmitter = require("eventemitter3");
} catch {
  EventEmitter = require("events").EventEmitter;
}

let NodeCrypto = null;
let Davey = null;
let Sodium = null;
let StableLib = null;
let aes256Available = false;
let librariesLoaded = false;

const ENCRYPTION_MODE_AES256 = "aead_aes256_gcm_rtpsize";
const ENCRYPTION_MODE_XCHACHA20 = "aead_xchacha20_poly1305_rtpsize";
const DAVE_MEDIA_TYPE_AUDIO = 0;
const DAVE_RECOVERY_INTERVAL = 10000;
const AUTH_TAG_SIZE = 16;
const IP_DISCOVERY_TIMEOUT = 10000;
const NONCE_SUFFIX_SIZE = 4;
const RTP_HEADER_SIZE = 12;
const SILENCE_FRAME = Buffer.from([0xF8, 0xFF, 0xFE]);
const UDP_KEEP_ALIVE = Buffer.from([0x80, 0xC8, 0x0, 0x0]);

function loadLibraries() {
  if (librariesLoaded) {
    return;
  }
  librariesLoaded = true;
  try {
    NodeCrypto = require("crypto");
    aes256Available = NodeCrypto.getCiphers().includes("aes-256-gcm");
  } catch {} // eslint-disable-line no-empty
  try {
    Sodium = require("sodium-native");
    if (typeof Sodium.crypto_aead_xchacha20poly1305_ietf_encrypt !== "function") {
      Sodium = null;
    }
  } catch {} // eslint-disable-line no-empty
  if (!Sodium) {
    try {
      StableLib = require("@stablelib/xchacha20poly1305");
    } catch {} // eslint-disable-line no-empty
  }
  try {
    Davey = require("@snazzah/davey");
  } catch {} // eslint-disable-line no-empty
}

// Sorted by preference
function getAvailableEncryptionModes() {
  const modes = [];
  if (aes256Available) {
    modes.push(ENCRYPTION_MODE_AES256);
  }
  if (Sodium || StableLib) {
    modes.push(ENCRYPTION_MODE_XCHACHA20);
  }
  return modes;
}

// DAVE encrypted frames end with the 0xFAFA magic marker
function isDaveFrame(frame) {
  return frame.length > 2 && frame[frame.length - 1] === 0xFA && frame[frame.length - 2] === 0xFA;
}

// Opus silence frames are never end-to-end encrypted
function isSilenceFrame(frame) {
  return frame.length === 3 && frame[0] === 0xF8 && frame[1] === 0xFF && frame[2] === 0xFE;
}

const converterCommand = {
  cmd: null,
  libopus: false,
};

converterCommand.pickCommand = function pickCommand() {
  let tenative;
  for (const command of ["./ffmpeg", "./avconv", "ffmpeg", "avconv"]) {
    const res = ChildProcess.spawnSync(command, ["-encoders"]);
    if (!res.error) {
      if (!res.stdout.toString().includes("libopus")) {
        tenative = command;
        continue;
      }
      converterCommand.cmd = command;
      converterCommand.libopus = true;
      return;
    }
  }
  if (tenative) {
    converterCommand.cmd = tenative;
    return;
  }
};

/**
 * Represents a voice connection
 * Transport encryption uses AES-256-GCM through Node.js' crypto module, or XChaCha20-Poly1305 through `sodium-native` or `@stablelib/xchacha20poly1305`.
 * End-to-end encryption (DAVE protocol, required by Discord for voice channels) needs the optional `@snazzah/davey` dependency
 * @extends EventEmitter
 * @prop {String} channelID The ID of the voice connection's current channel
 * @prop {Boolean} connecting Whether the voice connection is connecting
 * @prop {Object?} current The state of the currently playing stream
 * @prop {Object} current.options The custom options for the current stream
 * @prop {Array<String>?} current.options.encoderArgs Additional encoder parameters to pass to ffmpeg/avconv (after -i)
 * @prop {String?} current.options.format The format of the resource. If null, FFmpeg will attempt to guess and play the format. Available options: "dca", "ogg", "webm", "pcm", "opusPackets", null
 * @prop {Number?} current.options.frameDuration The resource opus frame duration (required for DCA/Ogg)
 * @prop {Number?} current.options.frameSize The resource opus frame size
 * @prop {Boolean?} current.options.inlineVolume Whether to enable on-the-fly volume changing. Note that enabling this leads to increased CPU usage
 * @prop {Array<String>?} current.options.inputArgs Additional input parameters to pass to ffmpeg/avconv (before -i)
 * @prop {Number?} current.options.sampleRate The resource audio sampling rate
 * @prop {Number?} current.options.voiceDataTimeout Timeout when waiting for voice data (-1 for no timeout)
 * @prop {Number} current.pausedTime How long the current stream has been paused for, in milliseconds
 * @prop {Number} current.pausedTimestamp The timestamp of the most recent pause
 * @prop {Number} current.playTime How long the current stream has been playing for, in milliseconds
 * @prop {Number} current.startTime The timestamp of the start of the current stream
 * @prop {Boolean} daveEnabled Whether the connection supports end-to-end encryption (DAVE protocol). Requires the `@snazzah/davey` package
 * @prop {Number} daveProtocolVersion The DAVE protocol version used by the call. `0` means the call is not end-to-end encrypted
 * @prop {Object?} daveSession The `@snazzah/davey` DAVE session, if the call is end-to-end encrypted
 * @prop {Number} decryptionFailureTolerance The number of consecutive end-to-end decryption failures from a single user after which the DAVE session is recovered (0 to never recover). Recoveries are at least 10 seconds apart, and skipped while packets from other users still decrypt
 * @prop {String} id The ID of the voice connection (guild ID)
 * @prop {String?} mode The transport encryption mode of the connection
 * @prop {Boolean} paused Whether the voice connection is paused
 * @prop {Boolean} playing Whether the voice connection is playing something
 * @prop {Boolean} ready Whether the voice connection is ready
 * @prop {Boolean} resuming Whether the voice connection is waiting for resuming
 * @prop {String?} voicePrivacyCode The voice privacy code of the call, if it is end-to-end encrypted. It matches the code displayed in the Discord client
 * @prop {Number} volume The current volume level of the connection
 * @prop {Number} wsSequence The sequence number of the last numbered message received from the voice gateway
 */
class VoiceConnection extends EventEmitter {
  constructor(id, options = {}) {
    super();

    if (typeof window !== "undefined") {
      throw new Error("Voice is not supported in browsers at this time");
    }

    loadLibraries();
    if (getAvailableEncryptionModes().length === 0) {
      throw new Error("No voice encryption available. Use a Node.js build supporting AES-256-GCM, or install sodium-native or @stablelib/xchacha20poly1305");
    }

    this.id = id;
    this.samplingRate = 48000;
    this.channels = 2;
    this.frameDuration = 20;
    this.frameSize = this.samplingRate * this.frameDuration / 1000;
    this.pcmSize = this.frameSize * this.channels * 2;
    this.bitrate = 64000;
    this.shared = !!options.shared;
    this.shard = options.shard || {};
    this.opusOnly = !!options.opusOnly;
    this.daveEnabled = options.daveEncryption !== false && !!Davey;
    this.decryptionFailureTolerance = options.decryptionFailureTolerance !== undefined ? options.decryptionFailureTolerance : 36;

    if (!this.opusOnly && !this.shared) {
      this.opus = {};
    }

    this.channelID = null;
    this.paused = true;
    this.speaking = false;
    this.sequence = 0;
    this.timestamp = 0;
    this.ssrcUserMap = {};
    this.connectionTimeout = null;
    this.connecting = false;
    this.reconnecting = false;
    this.resuming = false;
    this.ready = false;
    this.sessionID = null;
    this.token = null;
    this.wsSequence = -1;

    this.daveProtocolVersion = 0;
    this.daveSession = null;
    this._connectedUsers = new Set();
    this._daveDecryptionFailures = new Map();
    this._daveDowngraded = false;
    this._daveExternalSender = null;
    this._daveLastDecryption = 0;
    this._daveLastDecryptionUserID = null;
    this._daveLastRecovery = 0;
    this._davePendingTransitions = new Map();
    this._daveReinitializing = false;
    this._daveWarned = false;
    this._ipDiscoveryTimeout = null;
    this._lastTransitionID = null;
    this._nonce = 0;
    this._receiveNonce = null;
    this._receiveSocket = null;
    this._sendNonce = null;
    this._stablelib = null;
    this._userID = null;

    this.sendHeader = Buffer.alloc(RTP_HEADER_SIZE);
    this.sendHeader[0] = 0x80;
    this.sendHeader[1] = 0x78;

    if (!options.shared) {
      if (!converterCommand.cmd) {
        converterCommand.pickCommand();
      }

      this.piper = new Piper(converterCommand.cmd, () => createOpus(this.samplingRate, this.channels, this.bitrate));
      /**
       * Fired when the voice connection encounters an error. This event should be handled by users
       * @event VoiceConnection#error
       * @prop {Error} err The error object
       */
      this.piper.on("error", (e) => this.emit("error", e));
      if (!converterCommand.libopus) {
        this.piper.libopus = false;
      }
    }

    this._send = this._send.bind(this);
  }

  get voicePrivacyCode() {
    return (this.daveSession && this.daveSession.voicePrivacyCode) || null;
  }

  get volume() {
    return this.piper.volumeLevel;
  }

  connect(data) {
    this.connecting = true;
    if (this.ws && this.ws.readyState !== WebSocket.CLOSED) {
      this.disconnect(undefined, true);
      setTimeout(() => {
        if (!this.connecting && !this.ready) {
          this.connect(data);
        }
      }, 500).unref();
      return;
    }
    clearTimeout(this.connectionTimeout);
    this.connectionTimeout = setTimeout(() => {
      if (this.connecting) {
        this.disconnect(new Error("Voice connection timeout"));
      }
      this.connectionTimeout = null;
    }, this.shard.client ? this.shard.client.options.connectionTimeout : 30000).unref();
    if (!data.endpoint) {
      return; // Endpoint null, wait next update.
    }
    if (!data.token || !data.session_id || !data.user_id) {
      this.disconnect(new Error("Malformed voice server update: " + JSON.stringify(data)));
      return;
    }
    this.channelID = data.channel_id;
    this._userID = data.user_id;
    const lastEndpoint = this.endpoint ? this.endpoint.hostname : null;
    this.endpoint = new URL(`wss://${data.endpoint}`);
    if (this.endpoint.port === "80") {
      this.endpoint.port = "";
    }
    this.endpoint.searchParams.set("v", VOICE_VERSION);
    this.resuming = this.reconnecting && !!this.udpSocket && data.session_id === this.sessionID && data.token === this.token && lastEndpoint === this.endpoint.hostname;
    const ws = this.ws = new WebSocket(this.endpoint.href);
    /**
     * Fired when stuff happens and gives more info
     * @event VoiceConnection#debug
     * @prop {String} message The debug message
     */
    this.emit("debug", "Connection: " + JSON.stringify(data));
    ws.on("open", () => {
      if (this.ws !== ws) {
        return;
      }
      /**
       * Fired when the voice connection connects
       * @event VoiceConnection#connect
       */
      this.emit("connect");
      if (this.connectionTimeout) {
        clearTimeout(this.connectionTimeout);
        this.connectionTimeout = null;
      }
      if (this.resuming) {
        this.emit("debug", `Resuming session (sequence ${this.wsSequence})`);
        this.sendWS(VoiceOPCodes.RESUME, {
          server_id: this.id,
          session_id: data.session_id,
          token: data.token,
          seq_ack: this.wsSequence,
        });
      } else {
        this._closeUDP();
        this._connectedUsers.clear();
        this._daveDecryptionFailures.clear();
        this.wsSequence = -1;
        if (!this.daveEnabled && !this._daveWarned) {
          this._daveWarned = true;
          /**
           * Fired to warn of something weird but non-breaking happening
           * @event VoiceConnection#warn
           * @prop {String} message The warning message
           */
          this.emit("warn", "End-to-end encryption (DAVE protocol) is not available" + (Davey ? "" : ", install @snazzah/davey to enable it") + ". Discord will refuse the connection for channels requiring it");
        }
        this.sendWS(VoiceOPCodes.IDENTIFY, {
          server_id: this.id,
          user_id: data.user_id,
          session_id: data.session_id,
          token: data.token,
          max_dave_protocol_version: this.daveEnabled ? Davey.DAVE_PROTOCOL_VERSION : 0,
        });
      }
    });
    ws.on("message", (m, isBinary) => {
      if (this.ws !== ws) {
        return;
      }
      if (isBinary) {
        if (m instanceof ArrayBuffer) {
          m = Buffer.from(m);
        } else if (Array.isArray(m)) {
          m = Buffer.concat(m);
        }
        return this._handleBinaryMessage(m);
      }
      const packet = JSON.parse(m);
      if (this.listeners("debug").length > 0) {
        this.emit("debug", "Rec: " + JSON.stringify(packet));
      }
      if (packet.seq !== undefined) {
        this.wsSequence = packet.seq;
      }
      switch (packet.op) {
        case VoiceOPCodes.READY: {
          this.ssrc = packet.d.ssrc;
          this.sendHeader.writeUInt32BE(this.ssrc, 8);

          this.modes = packet.d.modes;
          const mode = getAvailableEncryptionModes().find((mode) => packet.d.modes.includes(mode));
          if (!mode) {
            this.disconnect(new Error("No supported voice encryption mode found. Available modes: " + packet.d.modes.join(", ")));
            return;
          }

          this.udpIP = packet.d.ip;
          this.udpPort = packet.d.port;
          this.sessionID = data.session_id;
          this.token = data.token;

          this.emit("debug", "Connecting to UDP: " + this.udpIP + ":" + this.udpPort);

          const udpSocket = this.udpSocket = Dgram.createSocket(Net.isIPv6(this.udpIP) ? "udp6" : "udp4");
          udpSocket.on("error", (err, msg) => {
            if (this.udpSocket !== udpSocket) {
              return;
            }
            this.emit("error", err);
            if (msg) {
              this.emit("debug", "Voice UDP error: " + msg);
            }
            if (this.ready || this.connecting) {
              this.disconnect(err);
            }
          });
          udpSocket.once("message", (packet) => {
            if (this.udpSocket !== udpSocket) {
              return;
            }
            clearTimeout(this._ipDiscoveryTimeout);
            this._ipDiscoveryTimeout = null;
            let i = 8;
            while (packet[i] !== 0) {
              i++;
            }
            const localIP = packet.toString("ascii", 8, i);
            const localPort = packet.readUInt16BE(packet.length - 2);
            this.emit("debug", `Discovered IP: ${localIP}:${localPort} (${packet.toString("hex")})`);

            this.sendWS(VoiceOPCodes.SELECT_PROTOCOL, {
              protocol: "udp",
              data: {
                address: localIP,
                port: localPort,
                mode: mode,
              },
            });
          });
          udpSocket.on("close", (err) => {
            if (this.udpSocket !== udpSocket) {
              return;
            }
            if (err) {
              this.emit("warn", "Voice UDP close: " + err);
            }
            if (this.ready || this.connecting) {
              this.disconnect(err);
            }
          });
          clearTimeout(this._ipDiscoveryTimeout);
          this._ipDiscoveryTimeout = setTimeout(() => {
            this._ipDiscoveryTimeout = null;
            if (this.udpSocket === udpSocket && !this.ready) {
              this.disconnect(new Error("Voice IP discovery timeout"));
            }
          }, IP_DISCOVERY_TIMEOUT).unref();
          const udpMessage = Buffer.alloc(74);
          udpMessage.writeUInt16BE(0x1, 0);
          udpMessage.writeUInt16BE(70, 2);
          udpMessage.writeUInt32BE(this.ssrc, 4);
          this.sendUDPPacket(udpMessage);
          break;
        }
        case VoiceOPCodes.RESUMED: {
          this.connecting = false;
          this.reconnecting = false;
          this.resuming = false;
          this.ready = true;
          /**
           * Fired when the voice connection resumes its session
           * @event VoiceConnection#resumed
           */
          this.emit("resumed");
          this.resume();
          break;
        }
        case VoiceOPCodes.SESSION_DESCRIPTION: {
          this.mode = packet.d.mode;
          this.secret = Buffer.from(packet.d.secret_key);
          const nonceSize = this.mode === ENCRYPTION_MODE_AES256 ? 12 : 24;
          this._nonce = 0;
          this._receiveNonce = Buffer.alloc(nonceSize);
          this._sendNonce = Buffer.alloc(nonceSize);
          this._stablelib = this.mode === ENCRYPTION_MODE_XCHACHA20 && !Sodium ? new StableLib.XChaCha20Poly1305(this.secret) : null;
          this.daveProtocolVersion = packet.d.dave_protocol_version || 0;
          this._daveDowngraded = this.daveProtocolVersion === 0;
          this.connecting = false;
          this.reconnecting = false;
          this.resuming = false;
          this.ready = true;
          this._reinitDaveSession();
          // Send audio to properly establish the socket (e.g. for voice receive)
          this.sendAudioFrame(SILENCE_FRAME, this.frameSize);
          /**
           * Fired when the voice connection turns ready
           * @event VoiceConnection#ready
           */
          this.emit("ready");
          this.resume();
          if (this.receiveStreamOpus || this.receiveStreamPCM) {
            this.registerReceiveEventHandler();
          }
          break;
        }
        case VoiceOPCodes.HEARTBEAT_ACK: {
          /**
           * Fired when the voice connection receives a pong
           * @event VoiceConnection#pong
           * @prop {Number} latency The current latency in milliseconds
           */
          this.emit("pong", Date.now() - (packet.d && typeof packet.d === "object" ? packet.d.t : packet.d));
          break;
        }
        case VoiceOPCodes.SPEAKING: {
          this.ssrcUserMap[packet.d.ssrc] = packet.d.user_id;
          /**
           * Fired when a user begins speaking
           * @event VoiceConnection#speakingStart
           * @prop {String} userID The ID of the user that began speaking
           */
          /**
           * Fired when a user stops speaking
           * @event VoiceConnection#speakingStop
           * @prop {String} userID The ID of the user that stopped speaking
           */
          this.emit(packet.d.speaking ? "speakingStart" : "speakingStop", packet.d.user_id);
          break;
        }
        case VoiceOPCodes.HELLO: {
          if (this.heartbeatInterval) {
            clearInterval(this.heartbeatInterval);
          }
          this.heartbeatInterval = setInterval(() => {
            this.heartbeat();
          }, packet.d.heartbeat_interval);

          this.heartbeat();
          break;
        }
        case VoiceOPCodes.CLIENTS_CONNECT: {
          for (const userID of packet.d.user_ids) {
            this._connectedUsers.add(userID);
          }
          /**
           * Fired when one or more clients connect to the voice channel
           * @event VoiceConnection#usersConnect
           * @prop {String[]} userIDs The IDs of the users that connected
           */
          this.emit("usersConnect", packet.d.user_ids);
          break;
        }
        case VoiceOPCodes.CLIENT_DISCONNECT: {
          if (this.opus) {
            // opusscript requires manual cleanup
            if (this.opus[packet.d.user_id] && this.opus[packet.d.user_id].delete) {
              this.opus[packet.d.user_id].delete();
            }

            delete this.opus[packet.d.user_id];
          }

          this._connectedUsers.delete(packet.d.user_id);
          this._daveDecryptionFailures.delete(packet.d.user_id);
          for (const ssrc in this.ssrcUserMap) {
            if (this.ssrcUserMap[ssrc] === packet.d.user_id) {
              delete this.ssrcUserMap[ssrc];
            }
          }

          /**
           * Fired when a user disconnects from the voice server
           * @event VoiceConnection#userDisconnect
           * @prop {String} userID The ID of the user that disconnected
           */
          this.emit("userDisconnect", packet.d.user_id);
          break;
        }
        case VoiceOPCodes.DAVE_PREPARE_TRANSITION: {
          this.emit("debug", `Preparing DAVE transition ${packet.d.transition_id} (protocol version ${packet.d.protocol_version})`);
          this._davePendingTransitions.set(packet.d.transition_id, packet.d.protocol_version);
          if (this.daveSession) {
            this.daveSession.prepareTransition(packet.d.transition_id, packet.d.protocol_version);
            // Downgrading to transport-only encryption, unencrypted frames can be received right away
            if (packet.d.protocol_version === 0) {
              this.daveSession.setPassthroughMode(true);
            }
          }
          // Transition ID 0 is a (re)initialization and is executed immediately
          if (packet.d.transition_id === 0) {
            this._executeDaveTransition(0);
          } else {
            this.sendWS(VoiceOPCodes.DAVE_TRANSITION_READY, {
              transition_id: packet.d.transition_id,
            });
          }
          break;
        }
        case VoiceOPCodes.DAVE_EXECUTE_TRANSITION: {
          this._executeDaveTransition(packet.d.transition_id);
          break;
        }
        case VoiceOPCodes.DAVE_PREPARE_EPOCH: {
          this.emit("debug", `Preparing DAVE epoch ${packet.d.epoch} (protocol version ${packet.d.protocol_version})`);
          // Epoch 1 means a new MLS group is being created
          if (packet.d.epoch === 1) {
            this.daveProtocolVersion = packet.d.protocol_version;
            this._reinitDaveSession();
          }
          break;
        }
        default: {
          this.emit("unknown", packet);
          break;
        }
      }
    });
    ws.on("error", (err) => {
      if (this.ws !== ws) {
        return;
      }
      this.emit("error", err);
    });
    ws.on("close", (code, reason) => {
      if (this.ws !== ws) {
        return;
      }
      let err = !code || code === 1000 ? null : new Error(code + ": " + reason);
      this.emit("warn", `Voice WS close ${code}: ${reason}`);
      if (this.connecting || this.ready) {
        let reconnecting = true;
        const resumable = !code || code < 4000 || code === 4015;
        if (code === 1000 || code === 4004 || code === 4006 || code === 4016 || code === 4021) {
          reconnecting = false;
        } else if (code === 4017) {
          reconnecting = false;
          err = new Error(code + ": " + reason + (this.daveEnabled ? "" : Davey ? " (end-to-end encryption is disabled by the daveEncryption option)" : " (end-to-end encryption requires the @snazzah/davey package)"));
        } else if (code === 4014 || code === 4022) {
          if (this.channelID) {
            data.endpoint = null;
            err = null;
          } else {
            reconnecting = false;
          }
        } else if (resumable) {
          err = null; // Already reported by the warn event, the session is resumed
        }
        this.disconnect(err, reconnecting);
        if (reconnecting) {
          if (!resumable) {
            // The session can't be resumed
            this.sessionID = null;
            this.token = null;
            this.wsSequence = -1;
            this._closeUDP();
          }
          setTimeout(() => {
            if (!this.connecting && !this.ready) {
              this.connect(data);
            }
          }, 500).unref();
        }
      }
    });
  }

  disconnect(error, reconnecting) {
    this.connecting = false;
    this.reconnecting = reconnecting;
    this.resuming = false;
    this.ready = false;

    if (this.connectionTimeout) {
      clearTimeout(this.connectionTimeout);
      this.connectionTimeout = null;
    }
    if (this._ipDiscoveryTimeout) {
      clearTimeout(this._ipDiscoveryTimeout);
      this._ipDiscoveryTimeout = null;
    }

    try {
      if (reconnecting) {
        this.pause();
      } else {
        this.stopPlaying();
      }
    } catch (err) {
      this.emit("error", err);
    }
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
    if (!reconnecting) {
      this.speaking = false;
      this.timestamp = 0;
      this.sequence = 0;
      this._closeUDP();
    }
    if (this.ws) {
      const ws = this.ws;
      this.ws = null;
      try {
        if (reconnecting) {
          if (ws.readyState === WebSocket.OPEN) {
            ws.close(4901, "Eris: reconnect");
          } else {
            this.emit("debug", `Terminating websocket (state: ${ws.readyState})`);
            ws.terminate();
          }
        } else {
          ws.close(1000, "Eris: normal");
        }
      } catch (err) {
        this.emit("error", err);
      }
    }
    if (reconnecting) {
      if (error) {
        this.emit("error", error);
      }
    } else {
      this.channelID = null;
      this.sessionID = null;
      this.token = null;
      this.wsSequence = -1;
      this.daveProtocolVersion = 0;
      this.daveSession = null;
      this._connectedUsers.clear();
      this._daveDecryptionFailures.clear();
      this._daveExternalSender = null;
      this._daveLastDecryption = 0;
      this._daveLastDecryptionUserID = null;
      this._daveLastRecovery = 0;
      this._davePendingTransitions.clear();
      this._lastTransitionID = null;
      this._stablelib = null;
      this.updateVoiceState();
      /**
       * Fired when the voice connection disconnects
       * @event VoiceConnection#disconnect
       * @prop {Error?} error The error, if any
       */
      this.emit("disconnect", error);
    }
  }

  /**
   * Get the verification code of a user in the end-to-end encrypted call. It matches the code displayed in the Discord client
   * @arg {String} userID The ID of the user
   * @returns {Promise<String>}
   */
  getVerificationCode(userID) {
    if (!this.daveSession) {
      return Promise.reject(new Error("The call is not end-to-end encrypted"));
    }
    return this.daveSession.getVerificationCode(userID);
  }

  heartbeat() {
    this.sendWS(VoiceOPCodes.HEARTBEAT, {
      t: Date.now(),
      seq_ack: this.wsSequence,
    });
    if (this.udpSocket) {
      // NAT/connection table keep-alive
      this.sendUDPPacket(UDP_KEEP_ALIVE);
    }
  }

  /**
   * Pause sending audio (if playing)
   */
  pause() {
    this.paused = true;
    this.setSpeaking(0);
    if (this.current) {
      if (!this.current.pausedTimestamp) {
        this.current.pausedTimestamp = Date.now();
      }
      if (this.current.timeout) {
        clearTimeout(this.current.timeout);
        this.current.timeout = null;
      }
    }
  }

  /**
   * Play an audio or video resource. If playing from a non-opus resource, FFMPEG should be compiled with --enable-libopus for best performance. If playing from HTTPS, FFMPEG must be compiled with --enable-openssl
   * @arg {ReadableStream | String} resource The audio or video resource, either a ReadableStream, URL, or file path
   * @arg {Object} [options] Music options
   * @arg {Array<String>} [options.encoderArgs] Additional encoder parameters to pass to ffmpeg/avconv (after -i)
   * @arg {String} [options.format] The format of the resource. If null, FFmpeg will attempt to guess and play the format. Available options: "dca", "ogg", "webm", "pcm", null
   * @arg {Number} [options.frameDuration=20] The resource opus frame duration (required for DCA/Ogg)
   * @arg {Number} [options.frameSize=2880] The resource opus frame size
   * @arg {Boolean} [options.inlineVolume=false] Whether to enable on-the-fly volume changing. Note that enabling this leads to increased CPU usage
   * @arg {Array<String>} [options.inputArgs] Additional input parameters to pass to ffmpeg/avconv (before -i)
   * @arg {Number} [options.pcmSize=options.frameSize*2*this.channels] The PCM size if the "pcm" format is used
   * @arg {Number} [options.samplingRate=48000] The resource audio sampling rate
   * @arg {Number} [options.voiceDataTimeout=2000] Timeout when waiting for voice data (-1 for no timeout)
   */
  play(source, options = {}) {
    if (this.shared) {
      throw new Error("Cannot play stream on shared voice connection");
    }
    if (!this.ready) {
      throw new Error("Not ready yet");
    }

    options.format = options.format || null;
    options.voiceDataTimeout = !isNaN(options.voiceDataTimeout) ? options.voiceDataTimeout : 2000;
    options.inlineVolume = !!options.inlineVolume;
    options.inputArgs = options.inputArgs || [];
    options.encoderArgs = options.encoderArgs || [];

    options.samplingRate = options.samplingRate || this.samplingRate;
    options.frameDuration = options.frameDuration || this.frameDuration;
    options.frameSize = options.frameSize || options.samplingRate * options.frameDuration / 1000;
    options.pcmSize = options.pcmSize || options.frameSize * 2 * this.channels;

    if (!this.piper.encode(source, options)) {
      this.emit("error", new Error("Unable to encode source"));
      return;
    }

    this.ended = false;
    this.current = {
      startTime: 0, // later
      playTime: 0,
      pausedTimestamp: 0,
      pausedTime: 0,
      bufferingTicks: 0,
      options: options,
      timeout: null,
      buffer: null,
    };

    this.playing = true;

    /**
     * Fired when the voice connection starts playing a stream
     * @event VoiceConnection#start
     */
    this.emit("start");

    this._send();
  }

  /**
   * Generate a receive stream for the voice connection.
   * @arg {String} [type="pcm"] The desired voice data type, either "opus" or "pcm"
   * @returns {VoiceDataStream}
   */
  receive(type) {
    if (type === "pcm") {
      if (!this.receiveStreamPCM) {
        this.receiveStreamPCM = new VoiceDataStream(type);
        if (!this.receiveStreamOpus) {
          this.registerReceiveEventHandler();
        }
      }
    } else if (type === "opus") {
      if (!this.receiveStreamOpus) {
        this.receiveStreamOpus = new VoiceDataStream(type);
        if (!this.receiveStreamPCM) {
          this.registerReceiveEventHandler();
        }
      }
    } else {
      throw new Error(`Unsupported voice data type: ${type}`);
    }
    return type === "pcm" ? this.receiveStreamPCM : this.receiveStreamOpus;
  }

  registerReceiveEventHandler() {
    const udpSocket = this.udpSocket;
    if (!udpSocket || this._receiveSocket === udpSocket) {
      return;
    }
    this._receiveSocket = udpSocket;
    udpSocket.on("message", (msg) => {
      if (this.udpSocket === udpSocket) {
        this._onUDPMessage(msg);
      }
    });
  }

  /**
   * Resume sending audio (if paused)
   */
  resume() {
    this.paused = false;
    if (this.current) {
      this.setSpeaking(1);
      if (this.current.pausedTimestamp) {
        this.current.pausedTime += Date.now() - this.current.pausedTimestamp;
        this.current.pausedTimestamp = 0;
      }
      this._send();
    } else {
      this.setSpeaking(0);
    }
  }

  /**
   * Send a packet containing an Opus audio frame
   * @arg {Buffer} frame The Opus audio frame
   * @arg {Number} [frameSize] The size (in samples) of the Opus audio frame
   */
  sendAudioFrame(frame, frameSize = this.frameSize) {
    this.timestamp = (this.timestamp + frameSize) >>> 0;
    this.sequence = (this.sequence + 1) & 0xFFFF;

    return this._sendAudioFrame(frame);
  }

  /**
   * Send a packet through the connection's UDP socket. The packet is dropped if the socket isn't established
   * @arg {Buffer} packet The packet data
   */
  sendUDPPacket(packet) {
    if (this.udpSocket) {
      try {
        this.udpSocket.send(packet, 0, packet.length, this.udpPort, this.udpIP);
      } catch (e) {
        this.emit("error", e);
      }
    }
  }

  sendWS(op, data) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      data = JSON.stringify({ op: op, d: data });
      this.ws.send(data);
      this.emit("debug", data);
    }
  }

  /**
   * Send a binary message through the voice gateway (used by the DAVE protocol)
   * @arg {Number} op The opcode of the message
   * @arg {Buffer} data The payload of the message
   */
  sendWSBinary(op, data) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      const packet = Buffer.allocUnsafe(data.length + 1);
      packet[0] = op;
      data.copy(packet, 1);
      this.ws.send(packet);
      this.emit("debug", `Sent binary opcode ${op} (${data.length} bytes)`);
    }
  }

  setSpeaking(value, delay = 0) {
    this.speaking = value === true ? 1 : value === false ? 0 : value;
    this.sendWS(VoiceOPCodes.SPEAKING, {
      speaking: value,
      delay: delay,
      ssrc: this.ssrc,
    });
  }

  /**
   * Modify the output volume of the current stream (if inlineVolume is enabled for the current stream)
   * @arg {Number} [volume=1.0] The desired volume. 0.0 is 0%, 1.0 is 100%, 2.0 is 200%, etc. It is not recommended to go above 2.0
   */
  setVolume(volume) {
    this.piper.setVolume(volume);
  }

  /**
   * Stop the bot from sending audio
   */
  stopPlaying() {
    if (this.ended) {
      return;
    }
    this.ended = true;
    if (this.current && this.current.timeout) {
      clearTimeout(this.current.timeout);
      this.current.timeout = null;
    }
    this.current = null;
    if (this.piper) {
      this.piper.stop();
      this.piper.resetPackets();
    }

    if (this.secret) {
      for (let i = 0; i < 5; i++) {
        this.sendAudioFrame(SILENCE_FRAME, this.frameSize);
      }
    }
    this.playing = false;
    this.setSpeaking(0);

    /**
     * Fired when the voice connection finishes playing a stream
     * @event VoiceConnection#end
     */
    this.emit("end");
  }

  /**
   * Switch the voice channel the bot is in. The channel to switch to must be in the same guild as the current voice channel
   * @arg {String} channelID The ID of the voice channel
   */
  switchChannel(channelID, reactive) {
    if (this.channelID === channelID) {
      return;
    }

    this.channelID = channelID;
    if (reactive) {
      if (this.reconnecting && !channelID) {
        this.disconnect();
      }
    } else {
      this.updateVoiceState();
    }
  }

  /**
   * Update the bot's voice state
   * @arg {Boolean} selfMute Whether the bot muted itself or not (audio receiving is unaffected)
   * @arg {Boolean} selfDeaf Whether the bot deafened itself or not (audio sending is unaffected)
   */
  updateVoiceState(selfMute, selfDeaf) {
    if (this.shard.sendWS) {
      this.shard.sendWS(GatewayOPCodes.VOICE_STATE_UPDATE, {
        guild_id: this.id === "call" ? null : this.id,
        channel_id: this.channelID || null,
        self_mute: !!selfMute,
        self_deaf: !!selfDeaf,
      });
    }
  }

  _closeUDP() {
    if (this.udpSocket) {
      const udpSocket = this.udpSocket;
      this.udpSocket = null;
      try {
        udpSocket.close();
      } catch (err) {
        if (err.message !== "Not running") {
          this.emit("error", err);
        }
      }
    }
  }

  _daveDecrypt(userID, data) {
    const session = this.daveSession;
    if (!session.ready) {
      if (this.daveProtocolVersion !== 0 && !this._daveDowngraded) {
        return null; // The session isn't established yet
      }
      return data;
    }
    if (!userID) {
      return null; // Unknown sender, can't be decrypted
    }
    try {
      if (this._isDaveActive() || session.canPassthrough(userID)) {
        data = session.decrypt(userID, DAVE_MEDIA_TYPE_AUDIO, data);
        if (this._daveDecryptionFailures.size !== 0) {
          // Only tracked while a user fails, so that the common case costs nothing
          this._daveDecryptionFailures.delete(userID);
          this._daveLastDecryption = Date.now();
          this._daveLastDecryptionUserID = userID;
        }
      } else if (isDaveFrame(data)) {
        return null;
      }
      return data;
    } catch (err) {
      if (!this._isDaveActive()) {
        this.emit("debug", `Failed to decrypt end-to-end encrypted packet from ${userID} (session downgraded)`);
      } else if (this._daveReinitializing || this._davePendingTransitions.size > 0) {
        this.emit("debug", `Failed to decrypt end-to-end encrypted packet from ${userID} (session transitioning)`);
      } else {
        // Failures are counted per user, so that the packets of one user can't reset the count of another
        const failures = (this._daveDecryptionFailures.get(userID) || 0) + 1;
        this._daveDecryptionFailures.set(userID, failures);
        this.emit("debug", `Failed to decrypt end-to-end encrypted packet from ${userID} (${failures} consecutive failures): ${err.message}`);
        if (this.decryptionFailureTolerance > 0 && this._lastTransitionID !== null && failures > this.decryptionFailureTolerance) {
          const now = Date.now();
          // Packets from other users still decrypting means the session is fine and only this user's packets are broken
          const othersDecrypt = this._daveLastDecryptionUserID !== userID && now - this._daveLastDecryption < DAVE_RECOVERY_INTERVAL;
          if (!othersDecrypt && now - this._daveLastRecovery >= DAVE_RECOVERY_INTERVAL) {
            this.emit("warn", `Failed to decrypt ${failures} consecutive end-to-end encrypted packets from ${userID}: ${err.message}`);
            this._daveLastRecovery = now;
            this._recoverFromInvalidTransition(this._lastTransitionID);
          }
        }
      }
      return null;
    }
  }

  _decryptPacket(msg, headerSize) {
    const end = msg.length - NONCE_SUFFIX_SIZE;
    if (end - headerSize < AUTH_TAG_SIZE) {
      return null;
    }
    const nonce = this._receiveNonce;
    msg.copy(nonce, 0, end);
    try {
      if (this.mode === ENCRYPTION_MODE_AES256) {
        const decipher = NodeCrypto.createDecipheriv("aes-256-gcm", this.secret, nonce);
        decipher.setAAD(msg.subarray(0, headerSize));
        decipher.setAuthTag(msg.subarray(end - AUTH_TAG_SIZE, end));
        const data = decipher.update(msg.subarray(headerSize, end - AUTH_TAG_SIZE));
        decipher.final();
        return data;
      }
      if (Sodium) {
        const data = Buffer.allocUnsafe(end - headerSize - AUTH_TAG_SIZE);
        Sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(data, null, msg.subarray(headerSize, end), msg.subarray(0, headerSize), nonce, this.secret);
        return data;
      }
      const data = this._stablelib.open(nonce, msg.subarray(headerSize, end), msg.subarray(0, headerSize));
      return data && Buffer.from(data.buffer, data.byteOffset, data.byteLength);
    } catch {
      return null;
    }
  }

  _destroy() {
    if (this.opus) {
      for (const key in this.opus) {
        if (this.opus[key].delete) {
          this.opus[key].delete();
        }
        delete this.opus[key];
      }
    }
    delete this.piper;
    if (this.receiveStreamOpus) {
      this.receiveStreamOpus.removeAllListeners();
      this.receiveStreamOpus = null;
    }
    if (this.receiveStreamPCM) {
      this.receiveStreamPCM.removeAllListeners();
      this.receiveStreamPCM = null;
    }
  }

  _executeDaveTransition(transitionID) {
    if (!this._davePendingTransitions.has(transitionID)) {
      this.emit("warn", `Received DAVE execute transition ${transitionID}, but it was not prepared`);
      return false;
    }
    // Transition 0 is executed by the DAVE session itself
    if (transitionID !== 0 && this.daveSession) {
      let executed = false;
      try {
        executed = this.daveSession.executeTransition(transitionID);
      } catch (err) {
        this.emit("warn", `Failed to execute DAVE transition ${transitionID}: ${err.message}`);
      }
      if (!executed) {
        this._davePendingTransitions.delete(transitionID);
        return false;
      }
    }

    const oldVersion = this.daveProtocolVersion;
    this.daveProtocolVersion = this._davePendingTransitions.get(transitionID);
    this._davePendingTransitions.delete(transitionID);
    if (oldVersion !== this.daveProtocolVersion && this.daveProtocolVersion === 0) {
      this._daveDowngraded = true;
      this.emit("debug", "DAVE protocol downgraded");
    } else if (transitionID > 0 && this._daveDowngraded) {
      this._daveDowngraded = false;
      if (this.daveSession) {
        this.daveSession.setPassthroughMode(false, 10);
      }
      this.emit("debug", "DAVE protocol upgraded");
    }
    this._daveReinitializing = false;
    this._lastTransitionID = transitionID;
    this.emit("debug", `DAVE transition ${transitionID} executed (protocol version ${oldVersion} -> ${this.daveProtocolVersion})`);
    /**
     * Fired when the end-to-end encryption of the call transitions to a new state (new participants, protocol version change...)
     * @event VoiceConnection#daveTransition
     * @prop {Number} transitionID The ID of the transition
     * @prop {Number} protocolVersion The DAVE protocol version of the call after the transition. `0` means the call is not end-to-end encrypted anymore
     */
    this.emit("daveTransition", transitionID, this.daveProtocolVersion);
    return true;
  }

  _handleBinaryMessage(message) {
    if (message.length < 3) {
      return;
    }
    // Server binary messages: sequence (uint16) | opcode (uint8) | payload
    this.wsSequence = message.readUInt16BE(0);
    const op = message[2];
    if (this.listeners("debug").length > 0) {
      this.emit("debug", `Rec binary opcode ${op} (${message.length - 3} bytes)`);
    }
    if (op === VoiceOPCodes.DAVE_MLS_EXTERNAL_SENDER) {
      this._daveExternalSender = message.subarray(3);
      if (this.daveSession) {
        try {
          this.daveSession.setExternalSender(this._daveExternalSender);
          this.emit("debug", "Set DAVE MLS external sender");
        } catch (err) {
          this.emit("warn", `Failed to set DAVE MLS external sender: ${err.message}`);
        }
      }
      return;
    }
    if (!this.daveSession) {
      return;
    }
    switch (op) {
      case VoiceOPCodes.DAVE_MLS_PROPOSALS: {
        try {
          const result = this.daveSession.processProposals(message[3], message.subarray(4), this._recognizedUsers());
          if (result.commit) {
            this.sendWSBinary(VoiceOPCodes.DAVE_MLS_COMMIT_WELCOME, result.welcome ? Buffer.concat([result.commit, result.welcome]) : result.commit);
          }
        } catch (err) {
          this.emit("warn", `Failed to process DAVE MLS proposals: ${err.message}`);
          if (this._lastTransitionID !== null) {
            if (!this._daveReinitializing) {
              this._recoverFromInvalidTransition(this._lastTransitionID);
            }
          } else {
            this.disconnect(new Error("Failed to process DAVE MLS proposals"));
          }
        }
        break;
      }
      case VoiceOPCodes.DAVE_MLS_ANNOUNCE_COMMIT_TRANSITION:
      case VoiceOPCodes.DAVE_MLS_WELCOME: {
        const transitionID = message.readUInt16BE(3);
        try {
          if (op === VoiceOPCodes.DAVE_MLS_WELCOME) {
            this.daveSession.processWelcome(message.subarray(5), this._recognizedUsers());
          } else if (!this.daveSession.processCommit(message.subarray(5))) {
            this.emit("debug", `DAVE MLS commit ignored (transition ${transitionID})`);
            break;
          }
          this.daveSession.prepareTransition(transitionID, this.daveSession.protocolVersion);
          this._davePendingTransitions.set(transitionID, this.daveSession.protocolVersion);
          // Transition ID 0 is a (re)initialization and is executed immediately
          if (transitionID === 0) {
            this._executeDaveTransition(0);
          } else {
            this.sendWS(VoiceOPCodes.DAVE_TRANSITION_READY, {
              transition_id: transitionID,
            });
          }
        } catch (err) {
          this.emit("warn", `Failed to process DAVE MLS ${op === VoiceOPCodes.DAVE_MLS_WELCOME ? "welcome" : "commit"} (transition ${transitionID}): ${err.message}`);
          this._recoverFromInvalidTransition(transitionID);
        }
        break;
      }
    }
  }

  _isDaveActive() {
    return this.daveProtocolVersion !== 0 && !this._daveDowngraded && !!this.daveSession && this.daveSession.ready;
  }

  _onUDPMessage(msg) {
    // RTP version 2 and Opus payload type only
    if (!this._receiveNonce || msg.length < RTP_HEADER_SIZE + AUTH_TAG_SIZE + NONCE_SUFFIX_SIZE || msg[1] !== 0x78 || (msg[0] >> 6) !== 2) {
      return;
    }
    const hasPadding = !!(msg[0] & 0b100000);
    const hasExtension = !!(msg[0] & 0b10000);
    // With rtpsize modes, the header, the CSRCs and the extension header are unencrypted, and the extension data is encrypted
    const headerSize = RTP_HEADER_SIZE + (msg[0] & 0b1111) * 4 + (hasExtension ? 4 : 0);
    let data = this._decryptPacket(msg, headerSize);
    if (!data) {
      this.emit("warn", "Failed to decrypt received packet");
      return;
    }
    if (hasPadding && data.length > 0 && data[data.length - 1] <= data.length) {
      data = data.subarray(0, data.length - data[data.length - 1]);
    }
    if (hasExtension) { // RFC3550 5.3.1: RTP Header Extension, length in 32-bit words
      data = data.subarray(msg.readUInt16BE(headerSize - 2) * 4);
    }
    if (data.length === 0) {
      return;
    }

    const userID = this.ssrcUserMap[msg.readUInt32BE(8)];
    if (this.daveSession && !isSilenceFrame(data)) {
      data = this._daveDecrypt(userID, data);
      if (!data) {
        return;
      }
    }
    const timestamp = msg.readUInt32BE(4);
    const sequence = msg.readUInt16BE(2);
    if (this.receiveStreamOpus) {
      /**
       * Fired when a voice data packet is received
       * @event VoiceDataStream#data
       * @prop {Buffer} data The voice data
       * @prop {String} userID The user who sent the voice packet
       * @prop {Number} timestamp The intended timestamp of the packet
       * @prop {Number} sequence The intended sequence number of the packet
       */
      this.receiveStreamOpus.emit("data", data, userID, timestamp, sequence);
    }
    if (this.receiveStreamPCM) {
      if (!this.opus[userID]) {
        this.opus[userID] = createOpus(this.samplingRate, this.channels, this.bitrate);
      }

      data = this.opus[userID].decode(data, this.frameSize);
      if (!data) {
        return this.emit("warn", "Failed to decode received packet");
      }
      this.receiveStreamPCM.emit("data", data, userID, timestamp, sequence);
    }
  }

  _recognizedUsers() {
    return Array.from(this._connectedUsers).concat(this._userID);
  }

  _recoverFromInvalidTransition(transitionID) {
    this.emit("warn", `Invalidating DAVE transition ${transitionID}`);
    this._daveReinitializing = true;
    this._daveDecryptionFailures.clear();
    this.sendWS(VoiceOPCodes.DAVE_MLS_INVALID_COMMIT_WELCOME, {
      transition_id: transitionID,
    });
    this._reinitDaveSession();
  }

  _reinitDaveSession() {
    // Resetting the session drops its prepared transitions
    this._davePendingTransitions.clear();
    if (this.daveProtocolVersion > 0 && this.daveEnabled) {
      if (this.daveSession) {
        this.daveSession.reinit(this.daveProtocolVersion, this._userID, this.channelID);
        this.emit("debug", `DAVE session reinitialized (protocol version ${this.daveProtocolVersion})`);
      } else {
        this.daveSession = new Davey.DAVESession(this.daveProtocolVersion, this._userID, this.channelID);
        this.emit("debug", `DAVE session initialized (protocol version ${this.daveProtocolVersion})`);
      }
      if (this._daveExternalSender) {
        try {
          this.daveSession.setExternalSender(this._daveExternalSender);
        } catch {} // eslint-disable-line no-empty
      }
      // When upgrading, unencrypted frames are still received until the transition is executed
      if (this._daveDowngraded) {
        this.daveSession.setPassthroughMode(true);
      }
      this.sendWSBinary(VoiceOPCodes.DAVE_MLS_KEY_PACKAGE, this.daveSession.getSerializedKeyPackage());
    } else if (this.daveSession) {
      this.daveSession.reset();
      this.daveSession.setPassthroughMode(true);
      this.emit("debug", "DAVE session reset");
    }
  }

  _send() {
    if (!this.piper.encoding && this.piper.dataPacketCount === 0) {
      return this.stopPlaying();
    }

    if ((this.current.buffer = this.piper.getDataPacket())) {
      if (this.current.startTime === 0) {
        this.current.startTime = Date.now();
      }
      if (this.current.bufferingTicks > 0) {
        this.current.bufferingTicks = 0;
        this.setSpeaking(1);
      }
    } else if (this.current.options.voiceDataTimeout === -1 || this.current.bufferingTicks < this.current.options.voiceDataTimeout / (4 * this.current.options.frameDuration)) { // wait for data
      if (++this.current.bufferingTicks === 1) {
        this.setSpeaking(0);
      }
      this.current.pausedTime += 4 * this.current.options.frameDuration;
      this.timestamp = (this.timestamp + 3 * this.current.options.frameSize) >>> 0;
      this.current.timeout = setTimeout(this._send, 4 * this.current.options.frameDuration);
      return;
    } else {
      return this.stopPlaying();
    }

    this.sendAudioFrame(this.current.buffer, this.current.options.frameSize);
    this.current.playTime += this.current.options.frameDuration;
    this.current.timeout = setTimeout(this._send, Math.max(0, this.current.startTime + this.current.pausedTime + this.current.playTime - Date.now()));
  }

  _sendAudioFrame(frame) {
    if (!this._sendNonce) {
      return;
    }
    if (this.daveProtocolVersion !== 0 && !this._daveDowngraded && this.daveSession && !isSilenceFrame(frame)) {
      // In an end-to-end encrypted call, frames are dropped until they can be encrypted (MLS group joined and transition executed) to never leak unencrypted audio
      if (!this.daveSession.ready || !this.daveSession.canEncrypt) {
        return;
      }
      try {
        frame = this.daveSession.encryptOpus(frame);
      } catch (err) {
        this.emit("warn", `Failed to end-to-end encrypt audio frame: ${err.message}`);
        return;
      }
    }

    const header = this.sendHeader;
    header.writeUInt16BE(this.sequence, 2);
    header.writeUInt32BE(this.timestamp, 4);
    this._nonce = (this._nonce + 1) >>> 0;
    this._sendNonce.writeUInt32BE(this._nonce, 0);

    // UDP sends are asynchronous, each packet needs its own buffer (small allocations are taken from Node's buffer pool)
    const packet = Buffer.allocUnsafe(RTP_HEADER_SIZE + frame.length + AUTH_TAG_SIZE + NONCE_SUFFIX_SIZE);
    header.copy(packet, 0);
    const end = RTP_HEADER_SIZE + frame.length + AUTH_TAG_SIZE;
    if (this.mode === ENCRYPTION_MODE_AES256) {
      const cipher = NodeCrypto.createCipheriv("aes-256-gcm", this.secret, this._sendNonce);
      cipher.setAAD(header);
      cipher.update(frame).copy(packet, RTP_HEADER_SIZE);
      cipher.final();
      cipher.getAuthTag().copy(packet, end - AUTH_TAG_SIZE);
    } else if (Sodium) {
      Sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(packet.subarray(RTP_HEADER_SIZE, end), frame, header, null, this._sendNonce, this.secret);
    } else {
      this._stablelib.seal(this._sendNonce, frame, header, packet.subarray(RTP_HEADER_SIZE, end));
    }
    this._sendNonce.copy(packet, end, 0, NONCE_SUFFIX_SIZE);
    return this.sendUDPPacket(packet);
  }

  /** @deprecated */
  _sendAudioPacket(audio) {
    return this._sendAudioFrame(audio);
  }

  [util.inspect.custom]() {
    return Base.prototype[util.inspect.custom].call(this);
  }

  toString() {
    return `[VoiceConnection ${this.channelID}]`;
  }

  toJSON(props = []) {
    return Base.prototype.toJSON.call(this, [
      "channelID",
      "connecting",
      "current",
      "daveProtocolVersion",
      "id",
      "mode",
      "paused",
      "playing",
      "ready",
      "volume",
      ...props,
    ]);
  }
}

VoiceConnection._converterCommand = converterCommand;

module.exports = VoiceConnection;
