import { ordersForms } from './forms/orders.jsx';
import { warehouseForms } from './forms/warehouse.jsx';
import { deliveryForms } from './forms/delivery.jsx';
import { financeForms } from './forms/finance.jsx';
import { accountsForms } from './forms/accounts.jsx';

const forms = {
  ...ordersForms,
  ...warehouseForms,
  ...deliveryForms,
  ...financeForms,
  ...accountsForms,
};

export function createActionForm(context, type, id) {
  if (!Object.hasOwn(forms, type)) return null;
  return { action: type, payload: {}, ...forms[type](context, id) };
}
