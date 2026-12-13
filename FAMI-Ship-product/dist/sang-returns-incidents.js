import { assertSangParcelTransition } from './sang-status.js';

// Sáng owns return requests and incidents. Warehouse/transport milestones below
// are adapter inputs from Hiếu; the demo UI invokes them as the Hiếu actor.
const now = () => new Date().toISOString();
const find = (rows, key, value) => {
  const row = rows.find(item => item[key] === value);
  if (!row) throw new Error('Bản ghi không tồn tại hoặc ngoài phạm vi.');
  return row;
};
const code = (rows, key, prefix) => prefix + String(rows.reduce((max, row) => Math.max(max, Number(String(row[key]).replace(/\D/g, '').slice(-3)) || 0), 0) + 1).padStart(3, '0');
const requireRole = (user, roles) => { if (!roles.includes(user.role)) throw new Error('Bạn không có quyền thực hiện thao tác này.'); };
const shipmentOf = (state, parcel) => state.shipments.find(s => s.shipmentcode === parcel.shipmentcode);
const inScope = (state, user, parcel) => {
  if (!parcel || !user) return false;
  const shipment = shipmentOf(state, parcel);
  if (user.role === 'SHOP') return user.shops?.includes(shipment?.shopcode);
  if (user.role === 'PICKUP') return state.pickupTasks.some(t => t.parcelcodes.includes(parcel.parcelcode) && t.assignedusercode === user.usercode);
  if (user.role === 'SHIPPER') return state.deliveryTasks.some(t => t.parcelcode === parcel.parcelcode && t.shipperusercode === user.usercode);
  if (user.role === 'WAREHOUSE') return user.facilities?.includes(parcel.currentfacilitycode) || user.facilities?.includes(parcel.finalfacilitycode);
  if (user.role === 'DISPATCH') return user.facilities?.includes(parcel.currentfacilitycode) || user.facilities?.includes(parcel.finalfacilitycode);
  return ['ACCOUNTANT', 'MANAGER', 'ADMIN'].includes(user.role);
};
const requireScope = (state, user, parcel) => { if (!inScope(state, user, parcel)) throw new Error('Dữ liệu nằm ngoài phạm vi được phân công.'); };
const nonnegative = value => Number.isFinite(Number(value)) && Number(value) >= 0;
const activeReturn = r => !['REJECTED', 'CANCELLED'].includes(r.returnstatus);
const openBlockingIncident = (state, parcelcode) => state.incidents.some(i => i.parcelcode === parcelcode && i.blocksflow && !['RESOLVED', 'CLOSED'].includes(i.incidentstatus));
function track(state, parcel, status, user, note, ispublic = true) {
  const previousstatus = parcel.parcelstatus;
  assertSangParcelTransition(previousstatus, status);
  parcel.parcelstatus = status;
  state.tracking.push({ trackingeventcode: code(state.tracking, 'trackingeventcode', 'TE'), shipmentcode: parcel.shipmentcode, parcelcode: parcel.parcelcode, eventtype: status, previousstatus, newstatus: status, occurredat: now(), performedbyusercode: user.usercode, facilitycode: parcel.currentfacilitycode, tripcode: null, ispublic, note });
}
function warehouseReceiptConfirmed(state, parcel) {
  return state.receipts.some(r => r.parcelcode === parcel.parcelcode && r.facilitycode === parcel.finalfacilitycode && r.reconciliationresult === 'MATCHED');
}

/** Mutates a cloned state supplied by core.perform; undefined means unrelated action. */
export function performSangReturnsIncidents(state, user, action, p = {}) {
  let row, parcel;
  switch (action) {
    case 'createReturn': {
      requireRole(user, ['SHOP', 'DISPATCH', 'MANAGER']);
      parcel = find(state.parcels, 'parcelcode', p.parcelcode); requireScope(state, user, parcel);
      if (['DELIVERED', 'RETURN_APPROVED', 'RETURN_IN_TRANSIT', 'AT_RETURN_FACILITY', 'RETURNED', 'CANCELLED', 'LOST'].includes(parcel.parcelstatus)) throw new Error('Trạng thái kiện không cho phép tạo yêu cầu hoàn.');
      if (state.returns.some(r => r.parcelcode === parcel.parcelcode && activeReturn(r))) throw new Error('Kiện đã có yêu cầu hoàn đang hoạt động.');
      if (!String(p.returnreason || '').trim()) throw new Error('Cần nhập lý do hoàn.');
      if (!String(p.returnaddress || '').trim()) throw new Error('Cần nhập địa chỉ nhận hàng hoàn.');
      if (!state.facilities.some(f => f.facilitycode === p.returnfacilitycode)) throw new Error('Kho nhận hoàn không tồn tại.');
      if (p.returnfee !== '' && p.returnfee != null && !nonnegative(p.returnfee)) throw new Error('Phí hoàn phải là số không âm.');
      if (p.returnfeepayer && !['SHOP', 'RECEIVER'].includes(p.returnfeepayer)) throw new Error('Bên trả phí hoàn không hợp lệ.');
      const attempts = state.deliveryAttempts.filter(a => state.deliveryTasks.some(t => t.deliverytaskcode === a.deliverytaskcode && t.parcelcode === parcel.parcelcode));
      row = { returnrequestcode: code(state.returns, 'returnrequestcode', 'HH'), shipmentcode: parcel.shipmentcode, parcelcode: parcel.parcelcode,
        deliveryattemptcode: attempts.at(-1)?.deliveryattemptcode || null, returnreason: String(p.returnreason).trim(), returnfacilitycode: p.returnfacilitycode,
        returnrecipienttype: p.returnrecipienttype || 'SHOP', returnaddress: String(p.returnaddress).trim(), returnfee: p.returnfee === '' || p.returnfee == null ? null : Number(p.returnfee),
        returnfeepayer: p.returnfeepayer || 'SHOP', createdat: now(), createdbyusercode: user.usercode, returnstatus: 'REQUESTED' };
      state.returns.push(row);
      return { message: `Đã tạo yêu cầu ${row.returnrequestcode}; chờ Quản lý duyệt.`, go: '#returns' };
    }
    case 'decideReturn': {
      requireRole(user, ['MANAGER']);
      row = find(state.returns, 'returnrequestcode', p.returnrequestcode);
      if (row.returnstatus !== 'REQUESTED') throw new Error('Yêu cầu đã được xử lý.');
      parcel = find(state.parcels, 'parcelcode', row.parcelcode); requireScope(state, user, parcel);
      const approved = ['APPROVED', 'APPROVE'].includes(p.decision);
      if (!approved && !['REJECTED', 'REJECT'].includes(p.decision)) throw new Error('Quyết định không hợp lệ.');
      if (approved) {
        if (parcel.parcelstatus !== 'AT_DESTINATION' || parcel.currentfacilitycode !== parcel.finalfacilitycode || !warehouseReceiptConfirmed(state, parcel)) throw new Error('Chỉ duyệt khi kho đích đã xác nhận nhận kiện.');
        if (openBlockingIncident(state, parcel.parcelcode)) throw new Error('Sự cố chặn luồng chưa được giải quyết.');
        if (state.deliveryTasks.some(t => t.parcelcode === parcel.parcelcode && t.taskstatus === 'IN_PROGRESS')) throw new Error('Kiện đang giao; phải nhận lại kho trước khi duyệt hoàn.');
        state.deliveryTasks.filter(t => t.parcelcode === parcel.parcelcode && t.taskstatus === 'ASSIGNED').forEach(t => { t.taskstatus = 'CANCELLED'; t.cancelreason = 'Yêu cầu hoàn đã duyệt'; });
        row.returnstatus = 'APPROVED'; row.approvedbyusercode = user.usercode; row.approvedat = now();
        track(state, parcel, 'RETURN_APPROVED', user, 'Quản lý đã duyệt yêu cầu hoàn', false);
      } else {
        if (!String(p.reason || p.rejectionreason || '').trim()) row.rejectionreason = 'Quản lý từ chối yêu cầu';
        else row.rejectionreason = String(p.reason || p.rejectionreason).trim();
        row.returnstatus = 'REJECTED'; row.decidedbyusercode = user.usercode; row.decidedat = now();
      }
      return { message: approved ? 'Đã duyệt hoàn.' : 'Đã từ chối yêu cầu hoàn.' };
    }
    case 'cancelReturn': {
      requireRole(user, ['SHOP', 'DISPATCH', 'MANAGER']);
      row = find(state.returns, 'returnrequestcode', p.returnrequestcode);
      parcel = find(state.parcels, 'parcelcode', row.parcelcode); requireScope(state, user, parcel);
      if (row.returnstatus !== 'APPROVED' || parcel.parcelstatus !== 'RETURN_APPROVED' || parcel.currentfacilitycode !== parcel.finalfacilitycode) throw new Error('Chỉ hủy yêu cầu đã duyệt khi kiện còn ở kho đích.');
      // A parcel can have historical outbound trips; only the linked return
      // trip determines whether this approved request may still be cancelled.
      if (state.trips.some(t => ['DEPARTED', 'ARRIVED'].includes(t.tripstatus) &&
        (t.returnrequestcode === row.returnrequestcode || t.parcels?.some(x => x.parcelcode === parcel.parcelcode && x.returnrequestcode === row.returnrequestcode)))) throw new Error('Chuyến hoàn đã xuất phát.');
      if (!String(p.reason || '').trim()) throw new Error('Cần nhập lý do hủy hoàn.');
      row.returnstatus = 'CANCELLED'; row.cancelreason = String(p.reason).trim(); row.cancelledbyusercode = user.usercode; row.cancelledat = now();
      track(state, parcel, 'AT_DESTINATION', user, 'Đã hủy yêu cầu hoàn trước khi xuất phát');
      return { message: 'Đã hủy yêu cầu hoàn.' };
    }
    // Hiếu owns transport and warehouse actions. These are demo adapters for
    // their resulting milestones, with role and state checks kept at the seam.
    case 'departReturn': case 'receiveReturnMilestone': case 'receiveReturn': {
      row = find(state.returns, 'returnrequestcode', p.returnrequestcode);
      parcel = find(state.parcels, 'parcelcode', row.parcelcode);
      if (action === 'departReturn') {
        requireRole(user, ['DISPATCH']); requireScope(state, user, parcel);
        if (row.returnstatus !== 'APPROVED' || parcel.parcelstatus !== 'RETURN_APPROVED') throw new Error('Yêu cầu chưa được duyệt.');
        if (openBlockingIncident(state, parcel.parcelcode)) throw new Error('Sự cố chặn luồng chưa được giải quyết.');
        row.returnstatus = 'IN_TRANSIT'; track(state, parcel, 'RETURN_IN_TRANSIT', user, 'Hiếu xác nhận chuyến hoàn xuất phát');
        return { message: 'Đã nhận mốc chuyến hoàn xuất phát từ phân hệ vận tải.' };
      }
      requireRole(user, ['WAREHOUSE']);
      if (!user.facilities?.includes(row.returnfacilitycode) || row.returnstatus !== 'IN_TRANSIT') throw new Error('Chưa đến kho nhận hoàn trong phạm vi của bạn.');
      parcel.currentfacilitycode = row.returnfacilitycode; row.returnstatus = 'AT_RETURN_FACILITY';
      state.receipts.push({ warehousereceiptcode: code(state.receipts, 'warehousereceiptcode', 'PN'), parcelcode: parcel.parcelcode, facilitycode: row.returnfacilitycode, pickuptaskcode: null, tripcode: p.tripcode || null, confirmedbyusercode: user.usercode, receivedat: now(), parcelcondition: parcel.parcelcondition, reconciliationresult: 'MATCHED', discrepancydescription: 'Hiếu xác nhận nhận hàng hoàn' });
      track(state, parcel, 'AT_RETURN_FACILITY', user, 'Hiếu xác nhận kho nhận hàng hoàn');
      return { message: 'Đã nhận mốc kho hoàn từ phân hệ kho.' };
    }
    case 'confirmReturnHandover': case 'handoverReturn': {
      requireRole(user, ['WAREHOUSE']);
      row = find(state.returns, 'returnrequestcode', p.returnrequestcode);
      if (row.returnstatus !== 'AT_RETURN_FACILITY' || !user.facilities?.includes(row.returnfacilitycode)) throw new Error('Hàng chưa ở kho nhận hoàn của bạn.');
      if (!['CONFIRMED', 'REJECTED'].includes(p.handoverstatus)) throw new Error('Kết quả bàn giao không hợp lệ.');
      if (!String(p.receivedbyname || '').trim()) throw new Error('Cần tên người nhận bàn giao.');
      state.returnHandovers.push({ returnhandovercode: code(state.returnHandovers, 'returnhandovercode', 'BG'), returnrequestcode: row.returnrequestcode,
        facilitycode: row.returnfacilitycode, recipienttype: row.returnrecipienttype, receivedbyname: String(p.receivedbyname).trim(), receivedbyphone: p.receivedbyphone || '',
        handedoverbyusercode: user.usercode, handedoverat: now(), handoverproof: p.handoverproof || '', handoverstatus: p.handoverstatus });
      if (p.handoverstatus === 'CONFIRMED') {
        row.returnstatus = 'COMPLETED'; parcel = find(state.parcels, 'parcelcode', row.parcelcode);
        track(state, parcel, 'RETURNED', user, 'Hiếu xác nhận đã bàn giao hàng hoàn');
      }
      return { message: p.handoverstatus === 'CONFIRMED' ? 'Đã nhận xác nhận bàn giao hoàn.' : 'Bàn giao bị từ chối; kiện vẫn ở kho hoàn.' };
    }
    case 'createIncident': {
      requireRole(user, ['PICKUP', 'WAREHOUSE', 'DISPATCH', 'SHIPPER', 'MANAGER']);
      parcel = find(state.parcels, 'parcelcode', p.parcelcode); requireScope(state, user, parcel);
      if (!String(p.incidenttype || '').trim() || !String(p.description || '').trim()) throw new Error('Cần loại và mô tả sự cố.');
      if (p.assignedusercode && !state.users.some(u => u.usercode === p.assignedusercode && u.accountstatus === 'ACTIVE')) throw new Error('Người xử lý không hợp lệ.');
      row = { incidentcode: code(state.incidents, 'incidentcode', 'SC'), parcelcode: parcel.parcelcode, incidenttype: String(p.incidenttype).trim(), description: String(p.description).trim(),
        reportedbyusercode: user.usercode, reportedat: now(), assignedusercode: p.assignedusercode || null, incidentstatus: 'OPEN', resolution: '',
        blocksflow: p.blocksflow === true || p.blocksflow === 'true' || ['Mất kiện', 'Sai tuyến'].includes(p.incidenttype) };
      state.incidents.push(row);
      return { message: `Đã báo sự cố ${row.incidentcode}.`, go: '#incidents' };
    }
    case 'confirmLostParcel': {
      requireRole(user, ['MANAGER']);
      row = find(state.incidents, 'incidentcode', p.incidentcode);
      parcel = find(state.parcels, 'parcelcode', row.parcelcode); requireScope(state, user, parcel);
      if (row.incidenttype !== 'Mất kiện' || ['RESOLVED', 'CLOSED'].includes(row.incidentstatus)) throw new Error('Sự cố mất kiện không còn chờ xác nhận.');
      if (!String(p.resolution || '').trim()) throw new Error('Cần kết quả xác minh mất kiện.');
      row.incidentstatus = 'RESOLVED'; row.resolution = String(p.resolution).trim(); row.resolvedbyusercode = user.usercode; row.resolvedat = now();
      track(state, parcel, 'LOST', user, 'Quản lý xác nhận kiện thất lạc', false);
      return { message: 'Đã xác nhận kiện thất lạc.' };
    }
    case 'updateIncident': {
      requireRole(user, ['DISPATCH', 'WAREHOUSE', 'MANAGER']);
      row = find(state.incidents, 'incidentcode', p.incidentcode); parcel = find(state.parcels, 'parcelcode', row.parcelcode); requireScope(state, user, parcel);
      const next = p.incidentstatus || row.incidentstatus;
      const allowed = { OPEN: ['OPEN', 'IN_PROGRESS'], IN_PROGRESS: ['IN_PROGRESS', 'RESOLVED'], RESOLVED: ['RESOLVED', 'CLOSED'], CLOSED: [] };
      if (!allowed[row.incidentstatus]?.includes(next)) throw new Error('Chuyển trạng thái sự cố không hợp lệ.');
      if (p.assignedusercode) {
        const assignee = find(state.users, 'usercode', p.assignedusercode);
        if (assignee.accountstatus !== 'ACTIVE') throw new Error('Người xử lý không hoạt động.');
        row.assignedusercode = assignee.usercode;
      }
      if (p.blocksflow !== undefined && next !== 'CLOSED') {
        const requestedBlock = p.blocksflow === true || p.blocksflow === 'true';
        if (row.blocksflow && !requestedBlock && next !== 'RESOLVED') throw new Error('Chỉ bỏ chặn sau khi giải quyết sự cố.');
        row.blocksflow = requestedBlock;
      }
      if (['RESOLVED', 'CLOSED'].includes(next)) {
        const resolution = String(p.resolution || row.resolution || '').trim();
        if (!resolution) throw new Error('Cần nhập kết quả xử lý.');
        row.resolution = resolution;
        if (!row.resolvedbyusercode) { row.resolvedbyusercode = user.usercode; row.resolvedat = now(); }
      }
      row.incidentstatus = next;
      if (next === 'CLOSED') { row.closedbyusercode = user.usercode; row.closedat = now(); }
      return { message: 'Đã cập nhật sự cố.' };
    }
    default: return undefined;
  }
}
