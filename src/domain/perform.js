import { now } from './format.js';
import { ordersActions } from './actions/orders.js';
import { warehouseActions } from './actions/warehouse.js';
import { deliveryActions } from './actions/delivery.js';
import { returnsActions } from './actions/returns.js';
import { financeActions } from './actions/finance.js';
import { accountsActions } from './actions/accounts.js';

const actions = {
  ...ordersActions,
  ...warehouseActions,
  ...deliveryActions,
  ...returnsActions,
  ...financeActions,
  ...accountsActions,
};

export function perform(current, user, action, payload = {}) {
  if (!user || user.accountstatus !== 'ACTIVE') {
    throw new Error('Phiên đăng nhập không hợp lệ.');
  }
  if (!Object.hasOwn(actions, action)) {
    throw new Error('Thao tác chưa được hỗ trợ.');
  }

  const state = structuredClone(current);
  const { message, go = null } = actions[action](state, user, payload);
  state.audit.push({
    action,
    usercode: user.usercode,
    at: now(),
    entity:
      payload.shipmentcode ||
      payload.parcelcode ||
      payload.returnrequestcode ||
      payload.tripcode ||
      '',
  });
  return { state, message, go };
}
