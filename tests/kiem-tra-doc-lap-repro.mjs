// Chạy từ Code/fami-ship: node tests/kiem-tra-doc-lap-repro.mjs
// Kiểm thử hồi quy R01–R11: các assertion yêu cầu HÀNH VI ĐÚNG sau sửa.
// Giữ tên tệp để các liên kết trong báo cáo kiểm tra tiếp tục sử dụng được.
// Chỉ thao tác bản sao seed trong bộ nhớ, không ghi localStorage hay dữ liệu ứng dụng.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createSeed, ROLE_NAMES } from '../dist/data.js';
import * as core from '../dist/core.js';
import { dashboardData } from '../dist/dashboard.js';
import { serializeCSV } from '../dist/csv.js';

const source = readFileSync(new URL('../dist/app.js', import.meta.url), 'utf8').replace(/^import .*;\r?\n/gm, '').replace(/\binitialize\(\);\s*$/, '');
const node = { addEventListener(){},innerHTML: '', dataset: {}, querySelector: () => null };
const storage = { getItem: () => null, setItem() {}, removeItem() {} };
const context = vm.createContext({mountShipmentPet:()=>({update(){},attach(){},collapse(){}}), ...core, ROLE_NAMES, dashboardData, serializeCSV, console, structuredClone,
  setTimeout, clearTimeout, sessionStorage: storage, localStorage: storage, location: { hash: '#login' },
  document: { querySelector: () => node, addEventListener() {} }, window: { addEventListener() {} } });
vm.runInContext(source + '\nthis.reviewUI={set(s,u){state=s;user=u;accountUsers=s.users;clearList()},modalSpec,warehousePage,inventoryPage,shipmentsPage};', context);
const ui = context.reviewUI;
const as = (s, code) => s.users.find(u => u.usercode === code);
const act = (s, user, action, payload) => core.perform(s, user, action, payload).state;
const output = (id, observed) => console.log(JSON.stringify({ id, observed }));
function pendingReceipt() {
  let s = createSeed();
  s = act(s, as(s, 'U006'), 'createPickup', { shipmentcode: s.shipments[0].shipmentcode, assignedusercode: 'U003', sourcefacilitycode: 'HN01' });
  const pickuptaskcode = s.pickupTasks.at(-1).pickuptaskcode;
  s = act(s, as(s, 'U003'), 'pickupResult', { pickuptaskcode, pickupresult: 'SUCCESS' });
  s = act(s, as(s, 'U003'), 'pickupHandover', { pickuptaskcode });
  return act(s, as(s, 'U004'), 'receiptConfirm', { pickuptaskcode, facilitycode: 'HN01', parcelcode: s.parcels[0].parcelcode, reconciliationresult: 'PENDING_REVIEW', discrepancydescription: 'Chờ đối chiếu' });
}

// R01: Kho trung chuyển hoàn có phân loại và gán chặng tiếp qua UI.
{
  const s = createSeed(), p = s.parcels[0];
  Object.assign(p, { parcelstatus: 'RETURN_IN_TRANSIT', currentfacilitycode: 'DN01', finalfacilitycode: 'HCM01', actualweight: 1, actuallength: 10, actualwidth: 10, actualheight: 10 });
  delete p.nextroutecode;
  s.returns = [{ returnrequestcode: 'HH_REPRO', parcelcode: p.parcelcode, returnfacilitycode: 'HN01', returnstatus: 'IN_TRANSIT' }];
  s.receipts = [{ warehousereceiptcode: 'PN_REPRO', parcelcode: p.parcelcode, facilitycode: 'DN01', tripcode: 'CH_OLD', reconciliationresult: 'MATCHED', receivedat: new Date().toISOString() }];
  s.routes.push({ routecode: 'RTDNHN', sourcefacilitycode: 'DN01', destinationfacilitycode: 'HN01', routestatus: 'ACTIVE', estimatedtraveltime: 60 });
  s.trips = [{ tripcode: 'CH_NEXT', routecode: 'RTDNHN', vehiclecode: 'XE003', tripstatus: 'PLANNED', parcels: [] }];
  const wh = { ...as(s, 'U004'), facilities: ['DN01'] }, dp = { ...as(s, 'U006'), facilities: ['DN01'] };
  ui.set(s, wh);
  const html = ui.inventoryPage();
  assert.doesNotMatch(html, /data-run="releaseHeldParcel"/);
  assert.match(html, /data-modal="sortParcel"/);
  assert.throws(() => act(s, wh, 'releaseHeldParcel', { parcelcode: p.parcelcode }), /không ở kho đích/);
  ui.set(s, dp);
  assert(!ui.modalSpec('addTripParcel', 'CH_NEXT').fields.includes(`value="${p.parcelcode}"`));
  const sorted = act(s, wh, 'sortParcel', { parcelcode: p.parcelcode, storagelocation: 'R-01' });
  assert.equal(sorted.parcels[0].nextroutecode, 'RTDNHN');
  ui.set(sorted, dp);
  assert(ui.modalSpec('addTripParcel', 'CH_NEXT').fields.includes(`value="${p.parcelcode}"`));
  output('R01', 'UI có phân loại tại trung chuyển; phân loại xong chọn được kiện cho chuyến tiếp.');
}

// R02: Mã vẫn duy nhất qua hậu tố 999.
{
  let s = createSeed();
  const stamp = new Date().toISOString().slice(0, 10).replaceAll('-', '');
  for (let i = 1; i <= 999; i++) s.shipments.push({ shipmentcode: `VD${stamp}${String(i).padStart(3, '0')}`, shopcode: 'SHOP001' });
  const payload = { sendername: 'A', senderphone: '0900000000', senderaddress: 'HN', receivername: 'B', receiverphone: '0910000000', receiveraddress: 'HCM', pickupaddress: 'HN', deliveryaddress: 'HCM', parceldescription: 'test', weight: 1, length: 20, width: 20, height: 20, codamount: 0, declaredvalue: 0 };
  s = act(s, as(s, 'U001'), 'createShipment', payload);
  const first = s.shipments.at(-1).shipmentcode;
  s = act(s, as(s, 'U001'), 'createShipment', payload);
  const second = s.shipments.at(-1).shipmentcode;
  assert.equal(first, `VD${stamp}1000`);
  assert.equal(second, `VD${stamp}1001`);
  assert.equal(s.shipments.filter(x => x.shipmentcode === first).length, 1);
  output('R02', { first, second, unique: true });
}

// R03: Đổi địa chỉ cập nhật đúng mã vùng sử dụng để phân loại.
{
  const s = createSeed(), before = s.shipments[0];
  const next = act(s, as(s, 'U001'), 'editShipment', { shipmentcode: before.shipmentcode, receivername: 'B', receiverphone: '0910000000', receiveraddress: 'Ba Đình, Hà Nội', deliveryaddress: 'Ba Đình, Hà Nội', receiverprovincecode: 'HN', receiverdistrictcode: 'BD' });
  const after = next.shipments[0];
  assert.equal(after.deliveryprovincecode, 'HN');
  assert.equal(after.deliverydistrictcode, 'BD');
  assert.equal(after.receiverprovincecode, 'HN');
  assert.equal(after.receiverdistrictcode, 'BD');
  output('R03', { address: after.deliveryaddress, province: after.deliveryprovincecode, district: after.deliverydistrictcode });
}

// R04: Từ chối phân công lấy sai vùng, người bị khóa hoặc kho ngừng hoạt động.
{
  for (const scenario of ['wrong-area', 'inactive-worker', 'inactive-facility']) {
    const s = createSeed();
    if (scenario === 'wrong-area') Object.assign(s.shipments[0], { pickupprovincecode: 'CT', pickupdistrictcode: 'NK' });
    if (scenario === 'inactive-worker') as(s, 'U003').accountstatus = 'INACTIVE';
    if (scenario === 'inactive-facility') s.facilities.find(f => f.facilitycode === 'HN01').operatingstatus = 'INACTIVE';
    const before = structuredClone(s);
    assert.throws(() => act(s, as(s, 'U006'), 'createPickup', { shipmentcode: s.shipments[0].shipmentcode, assignedusercode: 'U003', sourcefacilitycode: 'HN01' }));
    assert.deepEqual(s, before);
    output('R04', { scenario, result: 'REJECTED', inputUnchanged: true });
  }
}

// R05: Chỉ ghi chú giữ phiếu chờ kết luận trong hàng chờ.
{
  const s = pendingReceipt(), id = s.receipts.at(-1).warehousereceiptcode;
  assert(dashboardData(s, as(s, 'U004'), {}).queue.some(q => q.id === id));
  const next = act(s, as(s, 'U004'), 'resolveReceipt', { warehousereceiptcode: id, resolution: 'Đang chờ đối chiếu bổ sung' });
  const receipt = next.receipts.at(-1);
  assert.equal(receipt.reconciliationresult, 'PENDING_REVIEW');
  assert(!receipt.resolvedat);
  ui.set(next, as(next, 'U004'));
  assert.match(ui.warehousePage(id), /data-modal="resolveReceipt"/);
  assert(dashboardData(next, as(next, 'U004'), {}).queue.some(q => q.id === id));
  const legacy = structuredClone(next);
  Object.assign(legacy.receipts.at(-1), { resolvedat: '2026-12-01T00:00:00Z', resolution: 'Ghi chú phiên cũ' });
  ui.set(legacy, as(legacy, 'U004'));
  assert.match(ui.warehousePage(id), /data-modal="resolveReceipt"/);
  assert(dashboardData(legacy, as(legacy, 'U004'), {}).queue.some(q => q.id === id));
  output('R05', { status: receipt.reconciliationresult, conclusionButton: true, queued: true, legacyPendingQueued: true });
}

// R06: Manager mở được xử lý sai lệch, không nhận thay nhân viên kho.
{
  const s = pendingReceipt(), id = s.receipts.at(-1).warehousereceiptcode;
  ui.set(s, as(s, 'U010'));
  assert.match(ui.warehousePage(id), /data-modal="resolveReceipt"/);
  assert.throws(() => act(s, as(s, 'U010'), 'resolveReceipt', { warehousereceiptcode: id, reconciliationresult: 'MATCHED', resolution: 'Thử nhận thay kho' }));
  const next = act(s, as(s, 'U010'), 'resolveReceipt', { warehousereceiptcode: id, reconciliationresult: 'MISSING', resolution: 'Đã xác minh thiếu kiện' });
  assert.equal(next.receipts.at(-1).reconciliationresult, 'MISSING');
  output('R06', 'MANAGER có nút xử lý và kết luận MISSING, không được nhận MATCHED thay kho.');
}

// R07: UI có nút hủy vận đơn sau phân công khi chưa lấy.
{
  let s = createSeed();
  const id = s.shipments[0].shipmentcode;
  s = act(s, as(s, 'U006'), 'createPickup', { shipmentcode: id, assignedusercode: 'U003', sourcefacilitycode: 'HN01' });
  ui.set(s, as(s, 'U001'));
  assert.match(ui.shipmentsPage(id), /data-run="cancelShipment"/);
  const cancelled = act(s, as(s, 'U001'), 'cancelShipment', { shipmentcode: id });
  assert.equal(core.shipmentStatus(cancelled, id), 'CANCELLED');
  output('R07', 'Shop có nút hủy và hủy thành công PICKUP_ASSIGNED.');
}

// R08: Lấy thiếu rồi lấy lại không đổi/gán trùng kiện đã thực lấy.
{
  let s = createSeed();
  const first = s.parcels[0], second = { ...first, parcelcode: 'K_REPRO_SECOND' };
  s.parcels.push(second);
  s = act(s, as(s, 'U006'), 'createPickup', { shipmentcode: first.shipmentcode, assignedusercode: 'U003', sourcefacilitycode: 'HN01' });
  const task = s.pickupTasks.at(-1);
  s = act(s, as(s, 'U003'), 'pickupResult', { pickuptaskcode: task.pickuptaskcode, parcels: [{ parcelcode: first.parcelcode, pickupresult: 'SUCCESS' }, { parcelcode: second.parcelcode, pickupresult: 'FAILED', note: 'Chưa có kiện để bàn giao' }] });
  assert.equal(s.parcels.find(p => p.parcelcode === first.parcelcode).parcelstatus, 'PICKED_UP');
  assert.notEqual(s.parcels.find(p => p.parcelcode === second.parcelcode).parcelstatus, 'PICKED_UP');
  s = act(s, as(s, 'U006'), 'createPickup', { shipmentcode: first.shipmentcode, assignedusercode: 'U003', sourcefacilitycode: 'HN01' });
  assert.deepEqual(s.pickupTasks.at(-1).parcelcodes, [second.parcelcode]);
  const retry = s.pickupTasks.at(-1).pickuptaskcode;
  s = act(s, as(s, 'U003'), 'pickupResult', { pickuptaskcode: retry, parcels: [{ parcelcode: second.parcelcode, pickupresult: 'SUCCESS' }] });
  assert.equal(s.parcels.find(p => p.parcelcode === second.parcelcode).parcelstatus, 'PICKED_UP');
  output('R08', 'Chỉ kiện thực lấy đổi trạng thái; nhiệm vụ lấy lại chỉ gồm kiện đã thất bại.');
}

// R09: TrackingEvent cấp vận đơn được ghi khi trạng thái tổng hợp đổi.
{
  let s = createSeed();
  const id = s.shipments[0].shipmentcode, start = s.tracking.length;
  assert.equal(core.shipmentStatus(s, id), 'CREATED');
  s = act(s, as(s, 'U006'), 'createPickup', { shipmentcode: id, assignedusercode: 'U003', sourcefacilitycode: 'HN01' });
  assert.equal(core.shipmentStatus(s, id), 'IN_PROGRESS');
  const events = s.tracking.slice(start);
  assert.equal(events.filter(e => e.eventscope === 'SHIPMENT' && e.shipmentcode === id && e.previousstatus === 'CREATED' && e.newstatus === 'IN_PROGRESS').length, 1);
  assert(events.some(e => e.eventscope === 'PARCEL' && e.parcelcode && e.newstatus === 'PICKUP_ASSIGNED'));
  output('R09', { aggregate: core.shipmentStatus(s, id), addedEvents: events.map(e => ({ parcelcode: e.parcelcode, newstatus: e.newstatus, eventscope: e.eventscope ?? null })) });
}

// R10: Tạo yêu cầu hoàn SENDER được giữ đúng loại người nhận.
{
  const s = createSeed(), p = s.parcels.find(p => p.parcelstatus === 'AT_DESTINATION' && !s.returns.some(r => r.parcelcode === p.parcelcode));
  assert(p);
  const next = act(s, as(s, 'U010'), 'createReturn', { parcelcode: p.parcelcode, returnreason: 'Hoàn cho người gửi', returnfacilitycode: 'HN01', returnrecipienttype: 'SENDER' });
  assert.equal(next.returns.at(-1).returnrecipienttype, 'SENDER');
  output('R10', { requested: 'SENDER', saved: next.returns.at(-1).returnrecipienttype });
}

// R11: Bàn giao lấy hàng ghi handoverat như mô hình dữ liệu.
{
  let s = createSeed();
  s = act(s, as(s, 'U006'), 'createPickup', { shipmentcode: s.shipments[0].shipmentcode, assignedusercode: 'U003', sourcefacilitycode: 'HN01' });
  const id = s.pickupTasks.at(-1).pickuptaskcode;
  s = act(s, as(s, 'U003'), 'pickupResult', { pickuptaskcode: id, pickupresult: 'SUCCESS' });
  s = act(s, as(s, 'U003'), 'pickupHandover', { pickuptaskcode: id });
  const task = s.pickupTasks.find(t => t.pickuptaskcode === id);
  assert.equal(task.handoverstatus, 'HANDED_OVER');
  assert(Number.isFinite(Date.parse(task.handoverat)));
  const confirmed = act(s, as(s, 'U004'), 'receiptConfirm', { pickuptaskcode: id, facilitycode: 'HN01', parcelcode: s.parcels[0].parcelcode, reconciliationresult: 'MATCHED' });
  assert.equal(confirmed.pickupTasks.find(t => t.pickuptaskcode === id).handoverat, task.handoverat);
  output('R11', { handoverstatus: task.handoverstatus, handoverat: task.handoverat ?? null });
}

console.log('Kiểm thử hồi quy R01–R11 đạt: các hành vi đúng được xác nhận trên bản sao seed.');
