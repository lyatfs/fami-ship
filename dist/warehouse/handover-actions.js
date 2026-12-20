import { get, requireRole, requireFacility, requireActive, nextCode, recordEvent, hasValidReceipt } from './common.js';

function context(state, user, returnrequestcode) {
  requireRole(user, ['WAREHOUSE']);
  const request = get(state.returns, 'returnrequestcode', returnrequestcode);
  const parcel = get(state.parcels, 'parcelcode', request.parcelcode);
  requireFacility(user, request.returnfacilitycode);
  if (request.returnstatus !== 'AT_RETURN_FACILITY' || parcel.parcelstatus !== 'AT_RETURN_FACILITY' || parcel.currentfacilitycode !== request.returnfacilitycode) throw new Error('Kiện phải được kiểm nhận tại đúng kho nhận hoàn trước khi bàn giao.');
  if (!hasValidReceipt(state, parcel.parcelcode, request.returnfacilitycode)) throw new Error('Chưa có xác nhận thực nhận kiện tại kho nhận hoàn.');
  requireActive(state, parcel);
  return { request, parcel };
}

export function performHandover(state, user, action, p) {
  if (action === 'cancelReturn') {
    requireRole(user, ['SHOP', 'DISPATCH', 'MANAGER']);
    const request = get(state.returns, 'returnrequestcode', p.returnrequestcode);
    const parcel = get(state.parcels, 'parcelcode', request.parcelcode);
    if (user.role === 'SHOP' && !user.shops?.includes(get(state.shipments, 'shipmentcode', parcel.shipmentcode).shopcode)) throw new Error('Yêu cầu hoàn ngoài phạm vi Shop.');
    if (user.role === 'DISPATCH') requireFacility(user, parcel.currentfacilitycode);
    if (!['REQUESTED', 'APPROVED'].includes(request.returnstatus) || !['AT_DESTINATION', 'RETURN_APPROVED'].includes(parcel.parcelstatus)) throw new Error('Chỉ hủy yêu cầu hoàn trước khi xuất chuyến hoàn.');
    if (!String(p.reason || '').trim()) throw new Error('Cần nhập lý do hủy yêu cầu hoàn.');
    request.returnstatus = 'CANCELLED';
    request.cancelreason = p.reason.trim();
    request.cancelledbyusercode = user.usercode;
    request.cancelledat = new Date().toISOString();
    recordEvent(state, parcel, 'AT_DESTINATION', user, `Hủy yêu cầu hoàn: ${request.cancelreason}`, { eventtype: 'RETURN_CANCELLED', ispublic: false });
    return { message: 'Đã hủy yêu cầu hoàn. Kiện còn thuộc chuyến phải được dỡ và bỏ khỏi danh sách trước khi giao tiếp.' };
  }
  if (!['createReturnHandover', 'confirmReturnHandover', 'handoverReturn'].includes(action)) return null;
  let row;
  if (action === 'confirmReturnHandover') row = get(state.returnHandovers, 'returnhandovercode', p.returnhandovercode);
  const { request, parcel } = context(state, user, row?.returnrequestcode || p.returnrequestcode);
  if (action !== 'confirmReturnHandover') {
    if (state.returnHandovers.some(h => h.returnrequestcode === request.returnrequestcode && h.handoverstatus === 'PENDING')) throw new Error('Yêu cầu đã có phiếu bàn giao đang chờ xác nhận.');
    const type = p.recipienttype || request.returnrecipienttype;
    if (!['SHOP', 'SENDER'].includes(type) || type !== request.returnrecipienttype) throw new Error('Loại người nhận phải khớp yêu cầu hoàn.');
    row = { returnhandovercode: nextCode(state.returnHandovers, 'returnhandovercode', 'BG'), returnrequestcode: request.returnrequestcode, facilitycode: request.returnfacilitycode, recipienttype: type, recipientname: String(p.recipientname || '').trim(), recipientphone: String(p.recipientphone || '').trim(), createdbyusercode: user.usercode, createdat: new Date().toISOString(), handoverstatus: 'PENDING', receivedbyname: '', receivedbyphone: '', handedoverat: null, handoverproof: '' };
    state.returnHandovers.push(row);
    recordEvent(state, parcel, parcel.parcelstatus, user, `Lập phiếu bàn giao ${row.returnhandovercode}`, { eventtype: 'RETURN_HANDOVER_CREATED', ispublic: false });
    if (action === 'createReturnHandover') return { message: 'Đã lập phiếu; yêu cầu hoàn chờ xác nhận bàn giao thực tế.' };
  }
  if (row.handoverstatus !== 'PENDING') throw new Error('Phiếu bàn giao đã chốt, không được chỉnh sửa.');
  if (!['CONFIRMED', 'REJECTED'].includes(p.handoverstatus)) throw new Error('Kết quả bàn giao không hợp lệ.');
  if (p.handoverstatus === 'CONFIRMED' && !String(p.receivedbyname || '').trim()) throw new Error('Cần tên người nhận bàn giao thực tế.');
  Object.assign(row, { handoverstatus: p.handoverstatus, receivedbyname: String(p.receivedbyname || '').trim(), receivedbyphone: String(p.receivedbyphone || '').trim(), handoverproof: String(p.handoverproof || '').trim(), handedoverbyusercode: user.usercode, handedoverat: new Date().toISOString() });
  const confirmed = row.handoverstatus === 'CONFIRMED';
  if (confirmed) request.returnstatus = 'COMPLETED';
  recordEvent(state, parcel, confirmed ? 'RETURNED' : parcel.parcelstatus, user, confirmed ? 'Đã bàn giao thực tế cho Shop/người gửi' : 'Bàn giao bị từ chối; giữ kiện tại kho hoàn', { eventtype: confirmed ? 'RETURN_HANDOVER_CONFIRMED' : 'RETURN_HANDOVER_REJECTED' });
  return { message: confirmed ? 'Đã hoàn tất bàn giao hàng hoàn.' : 'Đã ghi nhận từ chối; kiện tiếp tục chờ tại kho nhận hoàn.' };
}
