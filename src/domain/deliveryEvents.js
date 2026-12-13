import { now } from './format.js';
import { shipmentStatus } from './shipments.js';
import { successfulDeliveryAttempts } from './deliveryRules.js';
import { find, code, event } from './actionSupport.js';

export function completeShipmentDelivery(state, shipment, finalAttempt) {
  const shipmentcode = shipment.shipmentcode;
  if (shipmentStatus(state, shipmentcode) !== 'DELIVERED') return;
  const attempts = successfulDeliveryAttempts(state, shipmentcode);
  const collection = attempts.findLast((a) => Number(a.amountcollected) > 0) || finalAttempt;
  const task = find(state.deliveryTasks, 'deliverytaskcode', collection.deliverytaskcode);
  const completed = {
    eventid: `DELIVERY_COMPLETED:${shipmentcode}`,
    eventtype: 'DELIVERY_COMPLETED',
    shipmentcode,
    deliverytaskcode: collection.deliverytaskcode,
    deliveryattemptcode: collection.deliveryattemptcode,
    shipperusercode: task.shipperusercode,
    codamount: Number(shipment.codamount),
    amountcollected: attempts.reduce((total, a) => total + Number(a.amountcollected), 0),
    collectionmethod: collection.collectionmethod,
    collectedat: collection.collectedat,
  };
  state.deliveryEvents ??= [];
  if (!state.deliveryEvents.some((e) => e.eventid === completed.eventid))
    state.deliveryEvents.push(completed);
  recordCompletedDeliveryCOD(state, completed);
}

function recordCompletedDeliveryCOD(state, completion) {
  const {
    shipmentcode,
    deliverytaskcode,
    deliveryattemptcode,
    shipperusercode,
    codamount,
    amountcollected,
    collectionmethod,
    collectedat,
  } = completion;
  if (
    codamount <= 0 ||
    state.codTransactions.some(
      (c) => c.shipmentcode === shipmentcode || c.deliveryattemptcode === deliveryattemptcode,
    )
  )
    return;
  state.codTransactions.push({
    codtransactioncode: code(state.codTransactions, 'codtransactioncode', 'COD'),
    shipmentcode,
    deliverytaskcode,
    deliveryattemptcode,
    shipperusercode,
    amountrequired: codamount,
    amountcollected,
    collectionmethod,
    collectedat,
    collectionstatus: 'COLLECTED',
  });
}

export function returnFailedDeliveryToWarehouse(state, parcel, user) {
  if (
    parcel.parcelstatus !== 'DELIVERY_FAILED' ||
    !user.facilities.includes(parcel.finalfacilitycode)
  )
    throw new Error('Chỉ kho đích được xác nhận kiện giao thất bại.');
  const task = state.deliveryTasks.findLast(
    (t) => t.parcelcode === parcel.parcelcode && t.taskstatus === 'FAILED',
  );
  if (
    !task ||
    !state.deliveryAttempts.some(
      (a) => a.deliverytaskcode === task.deliverytaskcode && a.deliveryresult === 'FAILED',
    )
  )
    throw new Error('Thiếu lần giao thất bại để xác nhận nhận lại.');
  task.returnedtofacilityat = now();
  task.returnedtofacilitybyusercode = user.usercode;
  parcel.currentfacilitycode = parcel.finalfacilitycode;
  event(state, parcel, 'AT_DESTINATION', user, 'Kho đích đã kiểm đếm và nhận lại kiện');
}
