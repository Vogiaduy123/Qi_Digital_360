// Usage:
//   node iot-bridge/probe.js read <host> <unitId> [start=0] [count=10] [fc=3] [port=502]
//   node iot-bridge/probe.js scan <host> [fromId=1] [toId=20] [port=502]
'use strict';
const { ModbusTcpClient } = require('./modbus');

async function read([host, unitId, start = '0', count = '10', fc = '3', port = '502']) {
  const client = new ModbusTcpClient({ host, port: Number(port), timeoutMs: 1500 });
  try {
    const values = await client.readRegisters({ unitId: Number(unitId), fc: Number(fc), start: Number(start), count: Number(count) });
    values.forEach((v, i) => {
      const signed = v > 0x7fff ? v - 0x10000 : v;
      console.log(`reg ${Number(start) + i}: ${v}  signed=${signed}  /10=${v / 10}  /100=${v / 100}`);
    });
  } finally {
    client.close();
  }
}

async function scan([host, from = '1', to = '20', port = '502']) {
  const client = new ModbusTcpClient({ host, port: Number(port), timeoutMs: 800 });
  try {
    for (let id = Number(from); id <= Number(to); id++) {
      for (const fc of [3, 4]) {
        try {
          const values = await client.readRegisters({ unitId: id, fc, start: 0, count: 2 });
          console.log(`unit ${id} FC${String(fc).padStart(2, '0')}: answered ${JSON.stringify(values)}`);
        } catch (err) {
          if (err.code === 1 || err.code === 2 || err.code === 3) console.log(`unit ${id} FC${String(fc).padStart(2, '0')}: present (exception ${err.code})`);
        }
      }
    }
  } finally {
    client.close();
  }
}

const [cmd, ...args] = process.argv.slice(2);
const run = cmd === 'read' ? read : cmd === 'scan' ? scan : null;
if (!run || !args[0]) {
  console.log('Usage: node iot-bridge/probe.js read <host> <unitId> [start] [count] [fc] [port]');
  console.log('       node iot-bridge/probe.js scan <host> [fromId] [toId] [port]');
  process.exit(1);
}
run(args).catch((err) => {
  console.error(err.message);
  process.exit(1);
});
