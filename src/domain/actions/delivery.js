import { now } from '../format.js';
import { shipmentOf } from '../access.js';
import {
  MAX_DELIVERY_ATTEMPTS,
  attemptsForParcel,
  deliveryBlock,
  deliveryShipperMatches,
  successfulDeliveryAttempts,
} from '../deliveryRules.js';
import {
  find,
  requireRole,
  requireScope,
  requireActive,
  positive,
  code,
  event,
} from '../actionSupport.js';
import {
  completeShipmentDelivery,
  returnFailedDeliveryToWarehouse,
} from '../deliveryEvents.js';

function assignDelivery(state, user, p) {
  requireRole(user, ['DISPATCH']);
  const parcel = find(state.parcels, 'parcelcode', p.parcelcode, 'Kiện');
  requireScope(state, user, parcel);
  const problem = deliveryBlock(state, parcel);
  if (problem) throw new Error(problem);
  const worker = find(state.users, 'usercode', p.shipperusercode, 'Shipper');
  if (!deliveryShipperMatches(state, worker, parcel))
    throw new Error('Shipper không hoạt động hoặc không thuộc khu vực và kho giao.');
  const task = {
    deliverytaskcode: code(state.deliveryTasks, 'deliverytaskcode', 'GH'),
    parcelcode: parcel.parcelcode,
    shipperusercode: worker.usercode,
    assignedbyusercode: user.usercode,
    assigneddate: now(),
    deliveryorder: state.deliveryTasks.length + 1,
    taskstatus: 'ASSIGNED',
  };
  state.deliveryTasks.push(task);
  event(state, parcel, 'OUT_FOR_DELIVERY', user, `Phân công giao ${task.deliverytaskcode}`);
  const message = `Đã phân công ${task.deliverytaskcode}.`;
  const go = `#deliveries/${task.deliverytaskcode}`;
  return { message, go };
}

function reassignDelivery(state, user, p) {
  requireRole(user, ['DISPATCH']);
  const task = find(state.deliveryTasks, 'deliverytaskcode', p.deliverytaskcode);
  if (task.taskstatus !== 'ASSIGNED')
    throw new Error('Chỉ đổi Shipper trước khi nhiệm vụ bắt đầu.');
  const parcel = find(state.parcels, 'parcelcode', task.parcelcode);
  requireScope(state, user, parcel);
  requireActive(state, parcel);
  const worker = find(state.users, 'usercode', p.shipperusercode);
  if (!deliveryShipperMatches(state, worker, parcel))
    throw new Error('Shipper không hoạt động hoặc ngoài khu vực/kho.');
  task.shipperusercode = worker.usercode;
  event(
    state,
    parcel,
    parcel.parcelstatus,
    user,
    `Đổi Shipper cho ${task.deliverytaskcode}`,
    false,
    { eventtype: 'DELIVERY_REASSIGNED' },
  );
  const message = 'Đã đổi Shipper.';
  return { message };
}

function cancelDelivery(state, user, p) {
  requireRole(user, ['DISPATCH']);
  const task = find(state.deliveryTasks, 'deliverytaskcode', p.deliverytaskcode);
  const parcel = find(state.parcels, 'parcelcode', task.parcelcode);
  requireScope(state, user, parcel);
  if (task.taskstatus !== 'ASSIGNED' || parcel.parcelstatus !== 'OUT_FOR_DELIVERY')
    throw new Error('Chỉ thu hồi nhiệm vụ chưa bắt đầu để kiện về hàng chờ giao.');
  task.taskstatus = 'CANCELLED';
  event(
    state,
    parcel,
    'AT_DESTINATION',
    user,
    `Thu hồi nhiệm vụ ${task.deliverytaskcode}`,
    false,
  );
  const message = 'Đã thu hồi nhiệm vụ.';
  return { message };
}

function startDelivery(state, user, p) {
  requireRole(user, ['SHIPPER']);
  const task = find(state.deliveryTasks, 'deliverytaskcode', p.deliverytaskcode);
  const parcel = find(state.parcels, 'parcelcode', task.parcelcode);
  requireActive(state, parcel);
  if (
    task.shipperusercode !== user.usercode ||
    task.taskstatus !== 'ASSIGNED' ||
    parcel.parcelstatus !== 'OUT_FOR_DELIVERY' ||
    !deliveryShipperMatches(state, user, parcel)
  )
    throw new Error('Nhiệm vụ không thuộc phạm vi hoặc đã bắt đầu.');
  task.taskstatus = 'IN_PROGRESS';
  const message = 'Đã bắt đầu giao.';
  return { message };
}

function deliveryResult(state, user, p) {
  requireRole(user, ['SHIPPER']);
  const task = find(state.deliveryTasks, 'deliverytaskcode', p.deliverytaskcode);
  if (
    task.shipperusercode !== user.usercode ||
    !['ASSIGNED', 'IN_PROGRESS'].includes(task.taskstatus)
  )
    throw new Error('Nhiệm vụ không thuộc bạn hoặc đã kết thúc.');
  const parcel = find(state.parcels, 'parcelcode', task.parcelcode);
  if (parcel.parcelstatus !== 'OUT_FOR_DELIVERY')
    throw new Error('Kiện chưa ở trạng thái đang giao.');
  requireActive(state, parcel);
  if (!deliveryShipperMatches(state, user, parcel))
    throw new Error('Shipper ngoài khu vực hoặc kho giao.');
  if (attemptsForParcel(state, parcel.parcelcode).length >= MAX_DELIVERY_ATTEMPTS)
    throw new Error('Đã đạt giới hạn số lần giao demo.');
  if (!['SUCCESS', 'FAILED'].includes(p.deliveryresult))
    throw new Error('Kết quả giao không hợp lệ.');
  const shipment = shipmentOf(state, parcel);
  const result = p.deliveryresult;
  const collected = positive(p.amountcollected || 0, 'Tiền thực thu', true);
  if (!Number.isSafeInteger(collected))
    throw new Error('Tiền thực thu phải là số nguyên đồng.');
  if (result === 'SUCCESS' && !String(p.deliveryproof || '').trim())
    throw new Error('Giao thành công cần bằng chứng giao.');
  const alreadyCollected = successfulDeliveryAttempts(state, shipment.shipmentcode).reduce(
    (n, a) => n + Number(a.amountcollected),
    0,
  );
  if (alreadyCollected + collected > Number(shipment.codamount))
    throw new Error('Tiền thực thu vượt số COD còn lại.');
  const remainingParcels = state.parcels.filter(
    (x) =>
      x.shipmentcode === shipment.shipmentcode &&
      x.parcelcode !== parcel.parcelcode &&
      x.parcelstatus !== 'DELIVERED',
  );
  if (
    result === 'SUCCESS' &&
    remainingParcels.length === 0 &&
    alreadyCollected + collected < Number(shipment.codamount)
  )
    throw new Error('Thu COD thiếu không thể xác nhận giao thành công cho toàn bộ vận đơn.');
  if (result === 'FAILED' && !String(p.failurereason || '').trim())
    throw new Error('Giao thất bại cần lý do.');
  const row = {
    deliveryattemptcode: code(state.deliveryAttempts, 'deliveryattemptcode', 'LG'),
    deliverytaskcode: task.deliverytaskcode,
    deliverytime: now(),
    deliveryresult: result,
    failurereason: result === 'FAILED' ? String(p.failurereason).trim() : '',
    deliveryproof: p.deliveryproof || '',
    note: p.note || '',
    amountcollected: collected,
    collectionmethod: p.collectionmethod || 'CASH',
    collectedat: collected ? now() : null,
    updatedbyusercode: user.usercode,
  };
  state.deliveryAttempts.push(row);
  task.taskstatus = result === 'SUCCESS' ? 'COMPLETED' : 'FAILED';
  event(
    state,
    parcel,
    result === 'SUCCESS' ? 'DELIVERED' : 'DELIVERY_FAILED',
    user,
    result === 'SUCCESS' ? 'Giao thành công' : `Giao không thành công: ${row.failurereason}`,
  );
  if (result === 'SUCCESS') completeShipmentDelivery(state, shipment, row);
  const message =
    result === 'SUCCESS'
      ? 'Đã giao thành công; COD được ghi nhận theo vận đơn nếu đủ điều kiện.'
      : 'Đã lưu lần giao thất bại. Kho đích phải xác nhận nhận lại.';
  return { message };
}

function receiveFailedDelivery(state, user, p) {
  requireRole(user, ['WAREHOUSE']);
  const parcel = find(state.parcels, 'parcelcode', p.parcelcode);
  returnFailedDeliveryToWarehouse(state, parcel, user);
  const message = 'Đã xác nhận nhận lại. Kiện có thể được giao lại hoặc chuyển hoàn.';
  return { message };
}

export const deliveryActions = {
  assignDelivery,
  reassignDelivery,
  cancelDelivery,
  startDelivery,
  deliveryResult,
  receiveFailedDelivery,
};
