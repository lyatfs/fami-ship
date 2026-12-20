import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { resetDb } from './helpers.js';
import { pool } from '../src/db.js';

const TABLES = ['shops', 'facilities', 'service_areas', 'routes', 'vehicles', 'users', 'roles', 'permissions', 'user_roles',
  'role_permissions', 'user_shops', 'user_facilities', 'user_service_areas', 'sessions', 'shipments', 'parcels', 'tracking_events',
  'pickup_tasks', 'pickup_task_parcels', 'trips', 'trip_parcels', 'warehouse_receipts', 'delivery_tasks', 'delivery_attempts',
  'return_requests', 'return_handovers', 'incidents', 'cod_transactions', 'cash_handovers', 'cash_handover_details', 'settlements',
  'settlement_details', 'settlement_locks', 'status_catalog', 'status_transitions', 'audit_logs', 'idempotency_keys'];

before(() => resetDb({ seed: false }));
after(() => pool.end());

async function pgCode(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await fn(client);
    return null;
  } catch (err) {
    return err.code;
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
}

// Minimal chain of rows a COD transaction or receipt depends on.
async function baseRows(c) {
  await c.query(`INSERT INTO shops (shopcode, shopname) VALUES ('S1','Shop')`);
  await c.query(`INSERT INTO facilities (facilitycode, facilityname, provincecode) VALUES ('F1','Kho','HN')`);
  await c.query(`INSERT INTO users (usercode, username, fullname, passwordhash, accountstatus) VALUES ('U1','u1','User','x','ACTIVE')`);
  for (const n of [1, 2]) {
    await c.query(`INSERT INTO shipments (shipmentcode, shopcode, createddate, sendername, senderphone, senderaddress, receivername, receiverphone, receiveraddress,
      pickupaddress, deliveryaddress, shippingfeepayer, codamount, declaredvalue, shipmentstatus)
      VALUES ($1,'S1',now(),'a','0900000000','a','b','0910000000','b','a','b','SHOP',100,100,'CREATED')`, [`VD${n}`]);
    await c.query(`INSERT INTO parcels (parcelcode, shipmentcode, parceldescription, weight, length, width, height, parcelcondition, parcelstatus)
      VALUES ($1,$2,'x',1,1,1,1,'NORMAL','DELIVERED')`, [`K${n}`, `VD${n}`]);
    await c.query(`INSERT INTO delivery_tasks (deliverytaskcode, parcelcode, shipperusercode, assignedbyusercode, assigneddate, deliveryorder, taskstatus)
      VALUES ($1,$2,'U1','U1',now(),1,'COMPLETED')`, [`GH${n}`, `K${n}`]);
    await c.query(`INSERT INTO delivery_attempts (deliveryattemptcode, deliverytaskcode, deliverytime, deliveryresult, amountcollected, collectionmethod)
      VALUES ($1,$2,now(),'SUCCESS',100,'CASH')`, [`LG${n}`, `GH${n}`]);
  }
}
const cod = (c, code, shipment, attempt, required = 100) => c.query(`INSERT INTO cod_transactions (codtransactioncode, shipmentcode, deliverytaskcode, deliveryattemptcode,
  amountrequired, amountcollected, collectionmethod, shipperusercode, collectionstatus) VALUES ($1,$2,'GH1',$3,$4,0,'CASH','U1','COLLECTED')`, [code, shipment, attempt, required]);

test('every planned table exists', async () => {
  const { rows } = await pool.query(`SELECT table_name FROM information_schema.tables WHERE table_schema='public'`);
  const have = new Set(rows.map(r => r.table_name));
  for (const t of TABLES) assert.ok(have.has(t), `missing table ${t}`);
});

test('COD amountrequired must be positive', async () => {
  assert.equal(await pgCode(async c => { await baseRows(c); await cod(c, 'COD1', 'VD1', 'LG1', 0); }), '23514');
});

test('warehouse receipt cannot have both pickup task and trip as source', async () => {
  const result = await pgCode(async c => {
    await baseRows(c);
    await c.query(`INSERT INTO facilities (facilitycode, facilityname, provincecode) VALUES ('F2','Kho 2','HCM')`);
    await c.query(`INSERT INTO routes (routecode, sourcefacilitycode, destinationfacilitycode) VALUES ('R1','F1','F2')`);
    await c.query(`INSERT INTO vehicles (vehiclecode, vehicletype, payloadcapacity, volumecapacity, vehiclestatus) VALUES ('X1','Xe',1000,10,'AVAILABLE')`);
    await c.query(`INSERT INTO trips (tripcode, routecode, vehiclecode, scheduleddeparture, tripstatus) VALUES ('CH1','R1','X1',now(),'ARRIVED')`);
    await c.query(`INSERT INTO pickup_tasks (pickuptaskcode, shipmentcode, assignedusercode, sourcefacilitycode, scheduledpickuptime, taskstatus, handoverstatus)
      VALUES ('LH1','VD1','U1','F1',now(),'PICKED_UP','CONFIRMED')`);
    await c.query(`INSERT INTO warehouse_receipts (warehousereceiptcode, parcelcode, facilitycode, pickuptaskcode, tripcode, confirmedbyusercode, receivedat, parcelcondition, reconciliationresult)
      VALUES ('PN1','K1','F1','LH1','CH1','U1',now(),'NORMAL','MATCHED')`);
  });
  assert.equal(result, '23514');
});

test('only one COD transaction per shipment', async () => {
  assert.equal(await pgCode(async c => { await baseRows(c); await cod(c, 'COD1', 'VD1', 'LG1'); await cod(c, 'COD2', 'VD1', 'LG2'); }), '23505');
});
