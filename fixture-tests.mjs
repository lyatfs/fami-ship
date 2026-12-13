import assert from 'node:assert/strict';
import demo from './public/data/demo.json' with { type: 'json' };
import { extendSampleData } from './src/domain/data.js';
import { createSeed } from './src/domain/fixtures/test-seed.js';
import { code } from './src/domain/actionSupport.js';

function ids(list, key) {
  const values = list.map((row) => row[key]);
  const set = new Set(values);
  assert.equal(set.size, list.length, `Trùng ${key}`);
  return set;
}

function references(rows, key, target) {
  for (const row of rows) {
    assert(target.has(row[key]), `Thiếu ${key}: ${row[key]}`);
  }
}

const shipments = ids(demo.shipments, 'shipmentcode');
const parcels = ids(demo.parcels, 'parcelcode');
const tasks = ids(demo.deliveryTasks, 'deliverytaskcode');
const attempts = ids(demo.deliveryAttempts, 'deliveryattemptcode');
const cod = ids(demo.codTransactions, 'codtransactioncode');
assert.equal(shipments.size, 210);
assert.equal(parcels.size, 220);
assert.equal(ids(demo.tracking, 'trackingeventcode').size, 770);
assert.equal(ids(demo.cashHandovers, 'cashhandovercode').size, 20);
assert.equal(ids(demo.settlements, 'settlementcode').size, 20);

references(demo.parcels, 'shipmentcode', shipments);
references(demo.tracking, 'parcelcode', parcels);
references(demo.deliveryTasks, 'parcelcode', parcels);
references(demo.deliveryAttempts, 'deliverytaskcode', tasks);
references(demo.codTransactions, 'shipmentcode', shipments);
references(demo.codTransactions, 'deliveryattemptcode', attempts);
references(demo.cashHandovers.flatMap(({ details }) => details), 'codtransactioncode', cod);
references(demo.settlements.flatMap(({ details }) => details), 'shipmentcode', shipments);
references(
  demo.settlements.flatMap(({ details }) => details).filter((row) => row.codtransactioncode),
  'codtransactioncode',
  cod,
);

const existing = createSeed();
existing.shipments[0].receivername = 'Dữ liệu đã chỉnh';
existing.users[0].fullname = 'Tài khoản đã chỉnh';
const extended = extendSampleData(existing, demo);
assert.equal(extended.shipments.length, 210);
assert.equal(extended.shipments[0].receivername, 'Dữ liệu đã chỉnh');
assert.equal(extended.users[0].fullname, 'Tài khoản đã chỉnh');
assert.equal(extendSampleData(extended, demo), extended);
assert.equal(existing.shipments.length, 21);
assert.equal(code(demo.cashHandovers, 'cashhandovercode', 'NT'), 'NT003');
assert.equal(
  code([{ id: 'TE999' }, { id: 'TE1000' }], 'id', 'TE'),
  'TE1001',
);

console.log('JSON fixture checks passed: references, unique IDs, counts and safe sample extension.');
