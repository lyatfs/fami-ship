import { shipmentOf } from './access.js';

export function blockingIncident(state, parcelcode) {
  return state.incidents.find(
    (i) =>
      i.parcelcode === parcelcode &&
      i.blocksflow &&
      !['RESOLVED', 'CLOSED'].includes(i.incidentstatus),
  );
}

export const MAX_DELIVERY_ATTEMPTS = 3;

export const activeDelivery = (task) => ['ASSIGNED', 'IN_PROGRESS'].includes(task.taskstatus);

export const incidentTransitions = {
  OPEN: ['OPEN', 'IN_PROGRESS'],
  IN_PROGRESS: ['IN_PROGRESS', 'RESOLVED'],
  RESOLVED: ['CLOSED'],
  CLOSED: [],
};

export function attemptsForParcel(state, parcelcode) {
  const codes = new Set(
    state.deliveryTasks
      .filter((t) => t.parcelcode === parcelcode)
      .map((t) => t.deliverytaskcode),
  );
  return state.deliveryAttempts.filter((a) => codes.has(a.deliverytaskcode));
}

export function deliveryBlock(state, parcel) {
  if (blockingIncident(state, parcel.parcelcode)) return 'Kiện đang có sự cố chặn luồng.';
  if (state.deliveryTasks.some((t) => t.parcelcode === parcel.parcelcode && activeDelivery(t)))
    return 'Kiện đã có nhiệm vụ giao đang hoạt động.';
  if (
    parcel.parcelstatus !== 'AT_DESTINATION' ||
    !parcel.finalfacilitycode ||
    parcel.currentfacilitycode !== parcel.finalfacilitycode
  )
    return 'Chỉ phân công sau khi kho đích đã xác nhận nhận thực tế.';
  if (attemptsForParcel(state, parcel.parcelcode).length >= MAX_DELIVERY_ATTEMPTS)
    return `Kiện đã đạt giới hạn ${MAX_DELIVERY_ATTEMPTS} lần giao của demo. Cần xem xét chuyển hoàn.`;
  if (
    state.returns.some(
      (r) =>
        r.parcelcode === parcel.parcelcode &&
        !['REJECTED', 'CANCELLED'].includes(r.returnstatus),
    )
  )
    return 'Kiện đang trong luồng hoàn hàng.';
  return '';
}

export function deliveryShipperMatches(state, user, parcel) {
  const shipment = shipmentOf(state, parcel);
  return (
    user.accountstatus === 'ACTIVE' &&
    user.role === 'SHIPPER' &&
    user.areas.includes(shipment?.deliveryprovincecode) &&
    user.facilities.includes(parcel.finalfacilitycode)
  );
}

export function successfulDeliveryAttempts(state, shipmentcode) {
  const parcels = new Set(
    state.parcels.filter((p) => p.shipmentcode === shipmentcode).map((p) => p.parcelcode),
  );
  const tasks = new Set(
    state.deliveryTasks.filter((t) => parcels.has(t.parcelcode)).map((t) => t.deliverytaskcode),
  );
  return state.deliveryAttempts.filter(
    (a) => a.deliveryresult === 'SUCCESS' && tasks.has(a.deliverytaskcode),
  );
}
