'use strict';
const net = require('net');

const EXCEPTION_TEXT = {
  1: 'illegal function',
  2: 'illegal data address',
  3: 'illegal data value',
  4: 'device failure',
  10: 'gateway path unavailable',
  11: 'gateway target did not respond'
};

class ModbusError extends Error {
  constructor(code, unitId) {
    super(`Modbus exception ${code} (${EXCEPTION_TEXT[code] || 'unknown'}) from unit ${unitId}`);
    this.name = 'ModbusError';
    this.code = code;
  }
}

function buildReadRequest({ txId, unitId, fc, start, count }) {
  if (fc !== 3 && fc !== 4) throw new RangeError(`Unsupported function code ${fc}`);
  if (!(Number.isInteger(count) && count >= 1 && count <= 125)) throw new RangeError('count must be 1..125');
  const buf = Buffer.alloc(12);
  buf.writeUInt16BE(txId & 0xffff, 0);
  buf.writeUInt16BE(0, 2);
  buf.writeUInt16BE(6, 4);
  buf.writeUInt8(unitId, 6);
  buf.writeUInt8(fc, 7);
  buf.writeUInt16BE(start, 8);
  buf.writeUInt16BE(count, 10);
  return buf;
}

// Length of the first complete frame in buf, or 0 while it is incomplete.
function frameLength(buf) {
  if (buf.length < 6) return 0;
  const total = 6 + buf.readUInt16BE(4);
  return buf.length >= total ? total : 0;
}

function parseReadResponse(frame) {
  const txId = frame.readUInt16BE(0);
  const unitId = frame.readUInt8(6);
  const fc = frame.readUInt8(7);
  if (fc & 0x80) throw new ModbusError(frame.readUInt8(8), unitId);
  const byteCount = frame.readUInt8(8);
  const values = [];
  for (let i = 0; i < byteCount / 2; i++) values.push(frame.readUInt16BE(9 + i * 2));
  return { txId, unitId, fc, values };
}

// One TCP connection to the gateway; requests go out one at a time (RS485 is half-duplex).
class ModbusTcpClient {
  constructor({ host, port = 502, timeoutMs = 1500 }) {
    this.host = host;
    this.port = port;
    this.timeoutMs = timeoutMs;
    this.socket = null;
    this.buffer = Buffer.alloc(0);
    this.pending = null;
    this.queue = Promise.resolve();
    this.txId = 0;
  }

  connect() {
    if (this.socket) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const socket = net.connect(this.port, this.host);
      const onError = (err) => {
        socket.destroy();
        reject(err);
      };
      socket.setTimeout(this.timeoutMs, () => socket.destroy(new Error(`Connect timeout ${this.host}:${this.port}`)));
      socket.once('error', onError);
      socket.once('connect', () => {
        socket.setTimeout(0);
        socket.removeListener('error', onError);
        socket.on('error', () => {}); // 'close' follows and does the cleanup
        socket.on('data', (chunk) => this._onData(chunk));
        socket.on('close', () => this._onClose());
        this.socket = socket;
        this.buffer = Buffer.alloc(0);
        resolve();
      });
    });
  }

  readRegisters({ unitId, fc = 3, start, count }) {
    const run = () => this._request({ unitId, fc, start, count });
    const result = this.queue.then(run, run);
    this.queue = result.catch(() => {});
    return result;
  }

  close() {
    if (this.socket) this.socket.destroy();
  }

  async _request(opts) {
    await this.connect();
    this.txId = (this.txId + 1) & 0xffff;
    const txId = this.txId;
    const frame = buildReadRequest({ txId, ...opts });
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending = null;
        reject(new Error(`Timeout waiting for unit ${opts.unitId}`));
      }, this.timeoutMs);
      this.pending = { txId, resolve, reject, timer };
      this.socket.write(frame);
    });
  }

  _onData(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    let len;
    while ((len = frameLength(this.buffer)) > 0) {
      const frame = this.buffer.subarray(0, len);
      this.buffer = this.buffer.subarray(len);
      const pending = this.pending;
      if (!pending || frame.readUInt16BE(0) !== pending.txId) continue; // late reply after a timeout
      clearTimeout(pending.timer);
      this.pending = null;
      try {
        pending.resolve(parseReadResponse(frame).values);
      } catch (err) {
        pending.reject(err);
      }
    }
  }

  _onClose() {
    this.socket = null;
    this.buffer = Buffer.alloc(0);
    if (this.pending) {
      clearTimeout(this.pending.timer);
      this.pending.reject(new Error('Gateway connection closed'));
      this.pending = null;
    }
  }
}

module.exports = { buildReadRequest, frameLength, parseReadResponse, ModbusError, ModbusTcpClient };
