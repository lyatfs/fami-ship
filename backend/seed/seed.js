import bcrypt from 'bcryptjs';
import { createSeed, DEMO_USERS, SHOPS, FACILITIES, ROUTES, VEHICLES, ROLE_NAMES } from './demo-data.js';
import { STATUS_CATALOG, STATUS_TRANSITIONS } from './statuses.js';
import { PAGE_ACCESS, PAGE_TITLES, pagePermission } from '../src/lib/access.js';
import { deriveShipmentStatus } from '../src/lib/events.js';
import { settlementTotals, includedAmount } from '../src/lib/settlement.js';

export const SERVICE_AREAS = [
  { serviceareacode: 'HN', provincecode: 'HN', provincename: 'Hà Nội', facilitycode: 'HN01' },
  { serviceareacode: 'DN', provincecode: 'DN', provincename: 'Đà Nẵng', facilitycode: 'DN01' },
  { serviceareacode: 'HCM', provincecode: 'HCM', provincename: 'TP. Hồ Chí Minh', facilitycode: 'HCM01' },
  { serviceareacode: 'CT', provincecode: 'CT', provincename: 'Cần Thơ', facilitycode: 'CT01' },
];

const SHIPMENT_COLUMNS = ['shipmentcode', 'shopcode', 'createddate', 'ordersource', 'externalordercode', 'servicetype', 'sendercode', 'sendername',
  'senderphone', 'senderprovincecode', 'senderdistrictcode', 'senderaddress', 'receivercode', 'receivername', 'receiverphone', 'receiverprovincecode',
  'receiverdistrictcode', 'receiveraddress', 'pickupaddress', 'deliveryaddress', 'pickupprovincecode', 'pickupdistrictcode', 'deliveryprovincecode',
  'deliverydistrictcode', 'shippingfeepayer', 'codamount', 'declaredvalue', 'estimatedshippingfee', 'actualshippingfee', 'shipmentstatus'];

async function insert(client, table, row, columns = Object.keys(row)) {
  const values = columns.map(c => row[c] === undefined ? null : row[c]);
  const marks = columns.map((_, i) => `$${i + 1}`).join(', ');
  await client.query(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${marks})`, values);
}
const pick = (row, columns) => Object.fromEntries(columns.map(c => [c, row[c] ?? null]));

export async function seed(client) {
  const s = createSeed();
  await client.query('BEGIN');
  try {
    for (const row of SHOPS) await insert(client, 'shops', {
      ...row, contactname: row.shopname, contactphone: '0900000' + row.shopcode.slice(-3),
      defaultpickupaddress: 'Địa chỉ mẫu, Ba Đình, Hà Nội',
    });
    for (const row of FACILITIES) await insert(client, 'facilities', row);
    for (const row of SERVICE_AREAS) await insert(client, 'service_areas', row);
    for (const row of ROUTES) await insert(client, 'routes', row);
    for (const row of VEHICLES) await insert(client, 'vehicles', row);

    for (const [rolecode, rolename] of Object.entries(ROLE_NAMES)) await insert(client, 'roles', { rolecode, rolename });
    for (const page of Object.keys(PAGE_ACCESS)) await insert(client, 'permissions', { permissioncode: pagePermission(page), permissionname: PAGE_TITLES[page] });
    for (const [page, roles] of Object.entries(PAGE_ACCESS)) for (const rolecode of roles) await insert(client, 'role_permissions', { rolecode, permissioncode: pagePermission(page) });

    const passwordhash = await bcrypt.hash('demo123', 10);
    for (const u of DEMO_USERS) {
      await insert(client, 'users', { usercode: u.usercode, username: u.username, fullname: u.fullname, passwordhash, accountstatus: u.accountstatus });
      await insert(client, 'user_roles', { usercode: u.usercode, rolecode: u.role });
      for (const shopcode of u.shops) await insert(client, 'user_shops', { usercode: u.usercode, shopcode });
      for (const facilitycode of u.facilities) await insert(client, 'user_facilities', { usercode: u.usercode, facilitycode });
      for (const serviceareacode of u.areas) await insert(client, 'user_service_areas', { usercode: u.usercode, serviceareacode });
    }

    for (const sh of s.shipments) {
      const shipmentstatus = deriveShipmentStatus(s.parcels.filter(p => p.shipmentcode === sh.shipmentcode).map(p => p.parcelstatus));
      await insert(client, 'shipments', pick({ ...sh, shipmentstatus }, SHIPMENT_COLUMNS));
    }
    for (const p of s.parcels) await insert(client, 'parcels', pick(p, ['parcelcode', 'shipmentcode', 'parceldescription', 'weight', 'length', 'width', 'height',
      'parcelcondition', 'parcelstatus', 'currentfacilitycode', 'finalfacilitycode', 'actualweight']));
    for (const e of s.tracking) await insert(client, 'tracking_events', pick(e, ['trackingeventcode', 'shipmentcode', 'parcelcode', 'eventtype', 'previousstatus',
      'newstatus', 'occurredat', 'performedbyusercode', 'facilitycode', 'tripcode', 'ispublic', 'note']));
    for (const t of s.pickupTasks) {
      await insert(client, 'pickup_tasks', pick(t, ['pickuptaskcode', 'shipmentcode', 'assignedusercode', 'sourcefacilitycode', 'scheduledpickuptime',
        'actualpickuptime', 'pickupresult', 'taskstatus', 'handoverstatus']));
      for (const parcelcode of t.parcelcodes) await insert(client, 'pickup_task_parcels', { pickuptaskcode: t.pickuptaskcode, parcelcode, pickupresult: t.pickupresult });
    }
    for (const t of s.trips) {
      await insert(client, 'trips', pick(t, ['tripcode', 'routecode', 'vehiclecode', 'scheduleddeparture', 'scheduledarrival', 'actualdeparture', 'actualarrival', 'tripstatus']));
      for (const [position, tp] of t.parcels.entries()) await insert(client, 'trip_parcels', { tripcode: t.tripcode, parcelcode: tp.parcelcode,
        parceltripstatus: tp.parceltripstatus, loadingtime: tp.loadingtime ?? null, unloadingtime: tp.unloadingtime ?? null, position });
    }
    for (const r of s.receipts) await insert(client, 'warehouse_receipts', pick(r, ['warehousereceiptcode', 'parcelcode', 'facilitycode', 'pickuptaskcode',
      'tripcode', 'confirmedbyusercode', 'receivedat', 'parcelcondition', 'reconciliationresult', 'discrepancydescription']));
    for (const t of s.deliveryTasks) await insert(client, 'delivery_tasks', pick(t, ['deliverytaskcode', 'parcelcode', 'shipperusercode', 'assignedbyusercode',
      'assigneddate', 'deliveryorder', 'taskstatus']));
    for (const a of s.deliveryAttempts) await insert(client, 'delivery_attempts', pick(a, ['deliveryattemptcode', 'deliverytaskcode', 'deliverytime',
      'deliveryresult', 'failurereason', 'deliveryproof', 'note', 'amountcollected', 'collectionmethod', 'collectedat']));
    for (const r of s.returns) await insert(client, 'return_requests', pick(r, ['returnrequestcode', 'shipmentcode', 'parcelcode', 'deliveryattemptcode',
      'returnreason', 'returnfacilitycode', 'returnrecipienttype', 'returnaddress', 'returnfee', 'returnfeepayer', 'createdat', 'createdbyusercode',
      'approvedbyusercode', 'approvedat', 'returnstatus']));
    for (const h of s.returnHandovers) await insert(client, 'return_handovers', pick(h, ['returnhandovercode', 'returnrequestcode', 'facilitycode',
      'recipienttype', 'receivedbyname', 'receivedbyphone', 'handedoverbyusercode', 'handedoverat', 'handoverproof', 'handoverstatus']));
    for (const i of s.incidents) await insert(client, 'incidents', pick(i, ['incidentcode', 'parcelcode', 'incidenttype', 'description', 'reportedbyusercode',
      'reportedat', 'assignedusercode', 'incidentstatus', 'resolution', 'blocksflow']));
    for (const c of s.codTransactions) await insert(client, 'cod_transactions', c);
    for (const h of s.cashHandovers) {
      await insert(client, 'cash_handovers', { ...pick(h, ['cashhandovercode', 'shipperusercode', 'amountrequired', 'amountsubmitted', 'discrepancyamount',
        'submittedat', 'confirmedbyusercode', 'handoverstatus']), confirmedat: h.confirmedbyusercode ? h.submittedat : null });
      for (const d of h.details) await insert(client, 'cash_handover_details', { cashhandovercode: h.cashhandovercode, ...d });
    }
    for (const st of s.settlements) {
      await insert(client, 'settlements', { ...pick(st, ['settlementcode', 'shopcode', 'settlementperiod', 'settlementstatus', 'approvedbyusercode', 'amountpaid']),
        ...settlementTotals(st.details) });
      for (const d of st.details) await insert(client, 'settlement_details', { settlementcode: st.settlementcode, ...d, includedamount: includedAmount(d) });
      if (['APPROVED', 'PAID'].includes(st.settlementstatus)) for (const d of st.details) await insert(client, 'settlement_locks', { shipmentcode: d.shipmentcode, settlementcode: st.settlementcode });
    }

    for (const row of STATUS_CATALOG) await insert(client, 'status_catalog', row);
    for (const row of STATUS_TRANSITIONS) await insert(client, 'status_transitions', row);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  }
  const tables = ['shops', 'facilities', 'service_areas', 'routes', 'vehicles', 'users', 'shipments', 'parcels', 'tracking_events', 'pickup_tasks',
    'warehouse_receipts', 'trips', 'trip_parcels', 'delivery_tasks', 'delivery_attempts', 'return_requests', 'return_handovers', 'incidents',
    'cod_transactions', 'cash_handovers', 'settlements', 'status_catalog', 'status_transitions'];
  const counts = {};
  for (const t of tables) counts[t] = (await client.query(`SELECT count(*)::int AS n FROM ${t}`)).rows[0].n;
  return counts;
}
