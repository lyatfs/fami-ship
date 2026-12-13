import assert from 'node:assert/strict';
import { createSeed } from './src/domain/fixtures/test-seed.js';
import { canView } from './src/domain/core.js';
import { dashboardData, reportDay } from './src/domain/dashboard.js';

const state = createSeed();
const as = code => state.users.find(u => u.usercode === code);
const all = dashboardData(state, as('U010'));
assert.deepEqual(all.metrics, {total:21,delivered:3,stock:7,failed:1});
assert.equal(all.parcels.length, 22);
assert.equal(all.statuses.get('VD20261208020'), 'PARTIALLY_DELIVERED');
assert.equal(all.distribution.reduce((n,x)=>n+x.count,0),21);
assert.equal(all.series.reduce((n,x)=>n+x.count,0),21);
assert.deepEqual(all.finance,{collected:1125000,confirmed:625000,pending:480000,unconfirmed:500000});
assert.equal(reportDay('2026-12-08T18:00:00Z'),'2026-12-09');

const shop = dashboardData(state,as('U001'));
assert.equal(shop.metrics.total,5);
assert(shop.shipments.every(s=>s.shopcode==='SHOP001'));
assert.equal(shop.finance,null);
assert(shop.choices.shops.every(s=>s.shopcode==='SHOP001'));
for (const user of state.users) {
  const d=dashboardData(state,user);
  assert(d.queue.every(q=>canView(user,q.page,state)));
  if(user.role==='SHIPPER') assert(d.parcels.every(p=>state.deliveryTasks.some(t=>t.parcelcode===p.parcelcode&&t.shipperusercode===user.usercode)));
  if(user.role==='WAREHOUSE') assert(d.parcels.every(p=>user.facilities.includes(p.currentfacilitycode)));
}
const filter=dashboardData(state,as('U010'),{from:'2026-12-03',to:'2026-12-03',shop:'SHOP001'});
assert(filter.shipments.every(s=>reportDay(s.createddate)==='2026-12-03'&&s.shopcode==='SHOP001'));
assert.equal(filter.series.length,1);
assert.equal(filter.series[0].count,filter.metrics.total);
const warehouse=dashboardData(state,as('U010'),{facility:'HN01'});
assert(warehouse.parcels.every(p=>p.currentfacilitycode==='HN01'));
assert(warehouse.activity.every(e=>warehouse.parcels.some(p=>p.parcelcode===e.parcelcode)));
const completed=dashboardData(state,as('U010'),{status:'DELIVERED'});
assert.equal(completed.metrics.total,3);
assert.equal(completed.metrics.delivered,3);
const empty=dashboardData(state,as('U010'),{from:'2030-01-01',to:'2030-01-07'});
assert.equal(empty.metrics.total,0);
assert.equal(empty.queue.length,0);
assert.equal(empty.finance.collected,0);
assert.equal(empty.series.length,7);
assert(empty.series.every(x=>x.count===0));
const monthly=dashboardData(state,as('U010'),{from:'2026-11-01',to:'2027-01-31'});
assert.equal(monthly.monthly,true);
assert.deepEqual(monthly.series.map(x=>x.count),[0,21,0]);

// A cash receipt spanning multiple orders must contribute only the filtered allocation.
state.cashHandovers.push({cashhandovercode:'TEST',shipperusercode:'U007',handoverstatus:'CONFIRMED',details:[{codtransactioncode:'COD018',allocatedamount:100000},{codtransactioncode:'COD009',allocatedamount:10000}]});
const filteredMoney=dashboardData(state,as('U010'),{shop:'SHOP003'});
assert.deepEqual(filteredMoney.finance,{collected:500000,confirmed:100000,pending:480000,unconfirmed:400000});
state.rolePermissions.MANAGER={cod:false,cash:false,incidents:false};
const restricted=dashboardData(state,as('U010'));
assert.equal(restricted.finance,null);
assert.equal(restricted.incidents.length,0);
assert(restricted.queue.every(q=>!['cod','cash','incidents'].includes(q.page)));
console.log('Dashboard checks passed: totals, multi-parcel orders, date/Shop/warehouse/status filters, cash allocations, all roles, empty states.');
