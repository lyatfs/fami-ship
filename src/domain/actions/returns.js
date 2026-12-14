import { now, label } from '../format.js';
import { inScope } from '../access.js';
import { activeDelivery, incidentTransitions } from '../deliveryRules.js';
import {
  find,
  requireRole,
  requireScope,
  requireActive,
  positive,
  code,
  event,
} from '../actionSupport.js';

function createReturn(state, user, p) {
  requireRole(user, ['SHOP', 'DISPATCH', 'MANAGER']);
  const parcel = find(state.parcels, 'parcelcode', p.parcelcode);
  requireScope(state, user, parcel);
  if (
    parcel.parcelstatus !== 'AT_DESTINATION' ||
    !parcel.finalfacilitycode ||
    parcel.currentfacilitycode !== parcel.finalfacilitycode
  )
    throw new Error('Yêu cầu hoàn chỉ được tạo khi kho đích đã xác nhận nhận kiện.');
  if (
    state.returns.some(
      (r) =>
        r.parcelcode === parcel.parcelcode &&
        !['REJECTED', 'CANCELLED'].includes(r.returnstatus),
    )
  )
    throw new Error('Kiện đã có yêu cầu hoàn đang hoạt động.');
  if (!String(p.returnreason || '').trim()) throw new Error('Cần nhập lý do hoàn.');
  find(state.facilities, 'facilitycode', p.returnfacilitycode || 'HN01', 'Kho nhận hoàn');
  const row = {
    returnrequestcode: code(state.returns, 'returnrequestcode', 'HH'),
    shipmentcode: parcel.shipmentcode,
    parcelcode: parcel.parcelcode,
    deliveryattemptcode:
      state.deliveryAttempts
        .filter(
          (a) =>
            state.deliveryTasks.find((t) => t.deliverytaskcode === a.deliverytaskcode)
              ?.parcelcode === parcel.parcelcode,
        )
        .at(-1)?.deliveryattemptcode || null,
    returnreason: p.returnreason.trim(),
    returnfacilitycode: p.returnfacilitycode || 'HN01',
    returnrecipienttype: 'SHOP',
    returnaddress: p.returnaddress || '',
    returnfee: p.returnfee ? positive(p.returnfee, 'Phí hoàn', true) : null,
    returnfeepayer: p.returnfeepayer || 'SHOP',
    createdat: now(),
    createdbyusercode: user.usercode,
    returnstatus: 'REQUESTED',
  };
  state.returns.push(row);
  const message = `Đã tạo yêu cầu ${row.returnrequestcode}; chờ Quản lý duyệt.`;
  const go = '#returns';
  return { message, go };
}

function decideReturn(state, user, p) {
  requireRole(user, ['MANAGER']);
  const row = find(state.returns, 'returnrequestcode', p.returnrequestcode);
  if (row.returnstatus !== 'REQUESTED') throw new Error('Yêu cầu đã được xử lý.');
  const parcel = find(state.parcels, 'parcelcode', row.parcelcode);
  if (
    parcel.parcelstatus !== 'AT_DESTINATION' ||
    !parcel.finalfacilitycode ||
    parcel.currentfacilitycode !== parcel.finalfacilitycode
  )
    throw new Error('Kiện phải được xác nhận ở kho đích để duyệt hoàn.');
  if (!['APPROVED', 'REJECTED'].includes(p.decision))
    throw new Error('Quyết định hoàn không hợp lệ.');
  row.returnstatus = p.decision;
  row.approvedbyusercode = user.usercode;
  row.approvedat = now();
  if (row.returnstatus === 'APPROVED') {
    state.deliveryTasks
      .filter((t) => t.parcelcode === parcel.parcelcode && activeDelivery(t))
      .forEach((t) => {
        t.taskstatus = 'CANCELLED';
      });
    event(state, parcel, 'RETURN_APPROVED', user, 'Quản lý đã duyệt yêu cầu hoàn', false);
  }
  const message =
    row.returnstatus === 'APPROVED' ? 'Đã duyệt hoàn.' : 'Đã từ chối yêu cầu hoàn.';
  return { message };
}

function cancelReturn(state, user, p) {
  requireRole(user, ['MANAGER']);
  const row = find(state.returns, 'returnrequestcode', p.returnrequestcode);
  const parcel = find(state.parcels, 'parcelcode', row.parcelcode);
  if (
    row.returnstatus !== 'APPROVED' ||
    parcel.parcelstatus !== 'RETURN_APPROVED' ||
    parcel.currentfacilitycode !== parcel.finalfacilitycode
  )
    throw new Error('Chỉ hủy hoàn trước khi kiện rời kho đích.');
  if (
    state.trips.some(
      (t) =>
        ['PLANNED', 'READY', 'DEPARTED'].includes(t.tripstatus) &&
        t.parcels.some(
          (x) => x.parcelcode === parcel.parcelcode && x.parceltripstatus !== 'REMOVED',
        ),
    )
  )
    throw new Error('Cần gỡ kiện khỏi chuyến hoàn trước khi hủy.');
  row.returnstatus = 'CANCELLED';
  event(
    state,
    parcel,
    'AT_DESTINATION',
    user,
    'Quản lý hủy hoàn trước khi kiện rời kho đích',
    false,
  );
  const message = 'Đã hủy yêu cầu hoàn.';
  return { message };
}

function departReturn(state, user, p) {
  requireRole(user, ['DISPATCH']);
  const row = find(state.returns, 'returnrequestcode', p.returnrequestcode);
  if (row.returnstatus !== 'APPROVED') throw new Error('Yêu cầu chưa được duyệt.');
  const parcel = find(state.parcels, 'parcelcode', row.parcelcode);
  if (!user.facilities.includes(parcel.currentfacilitycode))
    throw new Error('Kho ngoài phạm vi điều phối.');
  requireActive(state, parcel);
  row.returnstatus = 'IN_TRANSIT';
  event(state, parcel, 'RETURN_IN_TRANSIT', user, 'Bắt đầu vận chuyển hoàn');
  const message = 'Hàng hoàn đang vận chuyển.';
  return { message };
}

function receiveReturn(state, user, p) {
  requireRole(user, ['WAREHOUSE']);
  const row = find(state.returns, 'returnrequestcode', p.returnrequestcode);
  if (row.returnstatus !== 'IN_TRANSIT' || !user.facilities.includes(row.returnfacilitycode))
    throw new Error('Chưa đến kho nhận hoàn trong phạm vi của bạn.');
  const parcel = find(state.parcels, 'parcelcode', row.parcelcode);
  parcel.currentfacilitycode = row.returnfacilitycode;
  row.returnstatus = 'AT_RETURN_FACILITY';
  event(state, parcel, 'AT_RETURN_FACILITY', user, 'Kho nhận hoàn xác nhận nhận kiện');
  const message = 'Đã nhận hàng hoàn tại kho.';
  return { message };
}

function handoverReturn(state, user, p) {
  let parcel;
  requireRole(user, ['WAREHOUSE']);
  const row = find(state.returns, 'returnrequestcode', p.returnrequestcode);
  if (
    row.returnstatus !== 'AT_RETURN_FACILITY' ||
    !user.facilities.includes(row.returnfacilitycode)
  )
    throw new Error('Hàng chưa ở kho nhận hoàn của bạn.');
  if (!String(p.receivedbyname || '').trim()) throw new Error('Cần tên người nhận bàn giao.');
  if (!['CONFIRMED', 'REJECTED'].includes(p.handoverstatus))
    throw new Error('Kết quả bàn giao không hợp lệ.');
  const confirmed = p.handoverstatus === 'CONFIRMED';
  state.returnHandovers.push({
    returnhandovercode: code(state.returnHandovers, 'returnhandovercode', 'BG'),
    returnrequestcode: row.returnrequestcode,
    facilitycode: row.returnfacilitycode,
    recipienttype: row.returnrecipienttype,
    receivedbyname: p.receivedbyname.trim(),
    receivedbyphone: p.receivedbyphone || '',
    handedoverbyusercode: user.usercode,
    handedoverat: now(),
    handoverproof: p.handoverproof || '',
    handoverstatus: confirmed ? 'CONFIRMED' : 'REJECTED',
  });
  if (confirmed) {
    row.returnstatus = 'COMPLETED';
    parcel = find(state.parcels, 'parcelcode', row.parcelcode);
    event(state, parcel, 'RETURNED', user, 'Đã bàn giao thực tế cho Shop/người gửi');
  }
  const message = confirmed
    ? 'Đã hoàn tất bàn giao hàng hoàn.'
    : 'Đã ghi nhận bàn giao bị từ chối; yêu cầu vẫn ở kho nhận hoàn.';
  return { message };
}

function createIncident(state, user, p) {
  requireRole(user, ['PICKUP', 'WAREHOUSE', 'DISPATCH', 'SHIPPER', 'MANAGER']);
  const parcel = find(state.parcels, 'parcelcode', p.parcelcode);
  requireScope(state, user, parcel);
  if (!String(p.description || '').trim()) throw new Error('Cần mô tả sự cố.');
  const row = {
    incidentcode: code(state.incidents, 'incidentcode', 'SC'),
    parcelcode: parcel.parcelcode,
    incidenttype: p.incidenttype || 'Khác',
    description: p.description.trim(),
    reportedbyusercode: user.usercode,
    reportedat: now(),
    assignedusercode: p.assignedusercode || null,
    incidentstatus: 'OPEN',
    resolution: '',
    blocksflow: p.blocksflow === true || p.blocksflow === 'true',
  };
  row.trackingeventcode = event(
    state,
    parcel,
    parcel.parcelstatus,
    user,
    `Báo sự cố ${row.incidentcode}: ${row.incidenttype}`,
    false,
    { eventtype: 'INCIDENT_REPORTED' },
  );
  state.incidents.push(row);
  const message = `Đã báo sự cố ${row.incidentcode}.`;
  const go = `#incidents/${row.incidentcode}`;
  return { message, go };
}

function updateIncident(state, user, p) {
  requireRole(user, ['DISPATCH', 'WAREHOUSE', 'MANAGER']);
  const row = find(state.incidents, 'incidentcode', p.incidentcode);
  const parcel = find(state.parcels, 'parcelcode', row.parcelcode);
  requireScope(state, user, parcel);
  if (!incidentTransitions[row.incidentstatus]?.includes(p.incidentstatus))
    throw new Error('Chuyển trạng thái sự cố không hợp lệ.');
  if (['OPEN', 'IN_PROGRESS'].includes(row.incidentstatus) && p.assignedusercode) {
    const handler = find(state.users, 'usercode', p.assignedusercode, 'Người xử lý');
    if (
      handler.accountstatus !== 'ACTIVE' ||
      !['DISPATCH', 'WAREHOUSE', 'MANAGER'].includes(handler.role) ||
      !inScope(state, handler, parcel)
    )
      throw new Error('Người xử lý nằm ngoài phạm vi của kiện.');
    row.assignedusercode = handler.usercode;
  }
  if (p.incidentstatus === 'IN_PROGRESS' && !row.assignedusercode)
    row.assignedusercode = user.usercode;
  const resolution = String(p.resolution || '').trim() || row.resolution;
  if (p.incidentstatus === 'RESOLVED' && !resolution)
    throw new Error('Cần nhập kết quả xử lý.');
  const confirmedLost = p.confirmlost === true || p.confirmlost === 'true';
  if (confirmedLost) {
    if (
      p.incidentstatus !== 'RESOLVED' ||
      row.incidenttype !== 'Mất kiện' ||
      user.role !== 'MANAGER' ||
      ['DELIVERED', 'RETURNED', 'CANCELLED', 'LOST'].includes(parcel.parcelstatus)
    )
      throw new Error('Chỉ Quản lý được xác nhận mất kiện đang xử lý.');
    state.deliveryTasks
      .filter((t) => t.parcelcode === parcel.parcelcode && activeDelivery(t))
      .forEach((t) => {
        t.taskstatus = 'CANCELLED';
      });
    event(state, parcel, 'LOST', user, 'Quản lý xác nhận mất kiện', false);
  }
  row.incidentstatus = p.incidentstatus;
  if (row.incidentstatus !== 'CLOSED') row.resolution = resolution;
  if (row.incidentstatus === 'RESOLVED') {
    row.resolvedbyusercode = user.usercode;
    row.resolvedat = now();
  }
  event(
    state,
    parcel,
    parcel.parcelstatus,
    user,
    `Sự cố ${row.incidentcode}: ${label(row.incidentstatus)}`,
    false,
    { eventtype: 'INCIDENT_UPDATED' },
  );
  const message = 'Đã cập nhật sự cố.';
  return { message };
}

export const returnsActions = {
  createReturn,
  decideReturn,
  cancelReturn,
  departReturn,
  receiveReturn,
  handoverReturn,
  createIncident,
  updateIncident,
};
