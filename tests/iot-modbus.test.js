const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('net');
const {
  buildReadRequest, frameLength, parseReadResponse, ModbusError, ModbusTcpClient
} = require('../iot-bridge/modbus');

function okResponse(req, values) {
  const buf = Buffer.alloc(9 + values.length * 2);
  buf.writeUInt16BE(req.readUInt16BE(0), 0);
  buf.writeUInt16BE(0, 2);
  buf.writeUInt16BE(3 + values.length * 2, 4);
  buf.writeUInt8(req.readUInt8(6), 6);
  buf.writeUInt8(req.readUInt8(7), 7);
  buf.writeUInt8(values.length * 2, 8);
  values.forEach((v, i) => buf.writeUInt16BE(v, 9 + i * 2));
  return buf;
}

function exceptionResponse(req, code) {
  const buf = Buffer.alloc(9);
  buf.writeUInt16BE(req.readUInt16BE(0), 0);
  buf.writeUInt16BE(0, 2);
  buf.writeUInt16BE(3, 4);
  buf.writeUInt8(req.readUInt8(6), 6);
  buf.writeUInt8(req.readUInt8(7) | 0x80, 7);
  buf.writeUInt8(code, 8);
  return buf;
}

function startGateway(onRequest) {
  const server = net.createServer((sock) => sock.on('data', (d) => onRequest(sock, d)));
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

test('buildReadRequest encodes FC03 frame', () => {
  const buf = buildReadRequest({ txId: 7, unitId: 1, fc: 3, start: 0, count: 2 });
  assert.deepEqual([...buf], [0, 7, 0, 0, 0, 6, 1, 3, 0, 0, 0, 2]);
});

test('buildReadRequest rejects unsupported function and count', () => {
  assert.throws(() => buildReadRequest({ txId: 1, unitId: 1, fc: 6, start: 0, count: 1 }), RangeError);
  assert.throws(() => buildReadRequest({ txId: 1, unitId: 1, fc: 3, start: 0, count: 0 }), RangeError);
});

test('frameLength waits for a complete frame', () => {
  const req = buildReadRequest({ txId: 1, unitId: 1, fc: 3, start: 0, count: 2 });
  const res = okResponse(req, [253, 621]);
  assert.equal(frameLength(res.subarray(0, 5)), 0);
  assert.equal(frameLength(res.subarray(0, 10)), 0);
  assert.equal(frameLength(res), res.length);
});

test('parseReadResponse returns register values', () => {
  const req = buildReadRequest({ txId: 9, unitId: 2, fc: 4, start: 0, count: 2 });
  const parsed = parseReadResponse(okResponse(req, [253, 621]));
  assert.deepEqual(parsed, { txId: 9, unitId: 2, fc: 4, values: [253, 621] });
});

test('parseReadResponse throws ModbusError on exception frame', () => {
  const req = buildReadRequest({ txId: 1, unitId: 5, fc: 3, start: 0, count: 1 });
  assert.throws(() => parseReadResponse(exceptionResponse(req, 11)), (err) => err instanceof ModbusError && err.code === 11);
});

test('client reads registers even when the reply arrives in pieces', async () => {
  const server = await startGateway((sock, req) => {
    const res = okResponse(req, [253, 621]);
    sock.write(res.subarray(0, 4));
    setTimeout(() => sock.write(res.subarray(4)), 20);
  });
  const client = new ModbusTcpClient({ host: '127.0.0.1', port: server.address().port, timeoutMs: 500 });
  try {
    assert.deepEqual(await client.readRegisters({ unitId: 1, fc: 3, start: 0, count: 2 }), [253, 621]);
    assert.deepEqual(await client.readRegisters({ unitId: 1, fc: 3, start: 0, count: 2 }), [253, 621]);
  } finally {
    client.close();
    server.close();
  }
});

test('client rejects with timeout when the device is silent', async () => {
  const server = await startGateway(() => {});
  const client = new ModbusTcpClient({ host: '127.0.0.1', port: server.address().port, timeoutMs: 150 });
  try {
    await assert.rejects(client.readRegisters({ unitId: 3, fc: 3, start: 0, count: 1 }), /Timeout/);
  } finally {
    client.close();
    server.close();
  }
});

test('client surfaces Modbus exceptions', async () => {
  const server = await startGateway((sock, req) => sock.write(exceptionResponse(req, 2)));
  const client = new ModbusTcpClient({ host: '127.0.0.1', port: server.address().port, timeoutMs: 500 });
  try {
    await assert.rejects(client.readRegisters({ unitId: 1, fc: 3, start: 99, count: 1 }), (err) => err.code === 2);
  } finally {
    client.close();
    server.close();
  }
});

test('connect fails fast when nothing listens', async () => {
  const client = new ModbusTcpClient({ host: '127.0.0.1', port: 1, timeoutMs: 300 });
  await assert.rejects(client.connect());
});
