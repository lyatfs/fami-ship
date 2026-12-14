export const SHOPS = [
  { shopcode: 'SHOP001', shopname: 'Cửa hàng An Nhiên' },
  { shopcode: 'SHOP002', shopname: 'Nhà sách Mộc' },
  { shopcode: 'SHOP003', shopname: 'Gia dụng Bắc Nam' },
  { shopcode: 'SHOP004', shopname: 'Thời trang Nét' },
  { shopcode: 'SHOP005', shopname: 'Nông sản Việt' },
];

export const FACILITIES = [
  { facilitycode: 'HN01', facilityname: 'Kho Hà Nội', provincecode: 'HN' },
  { facilitycode: 'DN01', facilityname: 'Kho Đà Nẵng', provincecode: 'DN' },
  { facilitycode: 'HCM01', facilityname: 'Kho TP. Hồ Chí Minh', provincecode: 'HCM' },
  { facilitycode: 'CT01', facilityname: 'Kho Cần Thơ', provincecode: 'CT' },
];

export const ROUTES = [
  { routecode: 'RT001', sourcefacilitycode: 'HN01', destinationfacilitycode: 'DN01' },
  { routecode: 'RT002', sourcefacilitycode: 'DN01', destinationfacilitycode: 'HCM01' },
  { routecode: 'RT003', sourcefacilitycode: 'HCM01', destinationfacilitycode: 'CT01' },
  { routecode: 'RT004', sourcefacilitycode: 'HN01', destinationfacilitycode: 'HCM01' },
  { routecode: 'RT005', sourcefacilitycode: 'HCM01', destinationfacilitycode: 'HN01' },
];

export const VEHICLES = [
  { vehiclecode: 'XE001', vehicletype: 'Xe tải 2 tấn', payloadcapacity: 2000, volumecapacity: 12, vehiclestatus: 'AVAILABLE' },
  { vehiclecode: 'XE002', vehicletype: 'Xe tải 3,5 tấn', payloadcapacity: 3500, volumecapacity: 20, vehiclestatus: 'AVAILABLE' },
  { vehiclecode: 'XE003', vehicletype: 'Xe tải 2 tấn', payloadcapacity: 2000, volumecapacity: 12, vehiclestatus: 'AVAILABLE' },
];

export const ROLE_NAMES = {
  SHOP: 'Shop', PICKUP: 'Nhân viên lấy hàng', WAREHOUSE: 'Nhân viên kho',
  DISPATCH: 'Điều phối', SHIPPER: 'Shipper', ACCOUNTANT: 'Kế toán',
  MANAGER: 'Quản lý', ADMIN: 'Quản trị viên',
};

export const DEMO_USERS = [
  { usercode: 'U001', username: 'shop.an', fullname: 'Shop An Nhiên', role: 'SHOP', shops: ['SHOP001'], facilities: [], areas: [], accountstatus: 'ACTIVE' },
  { usercode: 'U002', username: 'shop.moc', fullname: 'Shop Nhà sách Mộc', role: 'SHOP', shops: ['SHOP002'], facilities: [], areas: [], accountstatus: 'ACTIVE' },
  { usercode: 'U003', username: 'layhang', fullname: 'Nhân viên lấy hàng', role: 'PICKUP', shops: [], facilities: ['HN01'], areas: ['HN'], accountstatus: 'ACTIVE' },
  { usercode: 'U004', username: 'kho.hn', fullname: 'Nhân viên kho Hà Nội', role: 'WAREHOUSE', shops: [], facilities: ['HN01'], areas: ['HN'], accountstatus: 'ACTIVE' },
  { usercode: 'U005', username: 'kho.hcm', fullname: 'Nhân viên kho TP.HCM', role: 'WAREHOUSE', shops: [], facilities: ['HCM01'], areas: ['HCM'], accountstatus: 'ACTIVE' },
  { usercode: 'U006', username: 'dieuphoi', fullname: 'Điều phối vận hành', role: 'DISPATCH', shops: [], facilities: ['HN01', 'DN01', 'HCM01', 'CT01'], areas: ['HN', 'DN', 'HCM', 'CT'], accountstatus: 'ACTIVE' },
  { usercode: 'U007', username: 'shipper.hcm', fullname: 'Shipper TP.HCM', role: 'SHIPPER', shops: [], facilities: ['HCM01'], areas: ['HCM'], accountstatus: 'ACTIVE' },
  { usercode: 'U008', username: 'shipper.hn', fullname: 'Shipper Hà Nội', role: 'SHIPPER', shops: [], facilities: ['HN01'], areas: ['HN'], accountstatus: 'ACTIVE' },
  { usercode: 'U009', username: 'ketoan', fullname: 'Kế toán', role: 'ACCOUNTANT', shops: [], facilities: [], areas: [], accountstatus: 'ACTIVE' },
  { usercode: 'U010', username: 'quanly', fullname: 'Quản lý', role: 'MANAGER', shops: [], facilities: ['HN01', 'DN01', 'HCM01', 'CT01'], areas: ['HN', 'DN', 'HCM', 'CT'], accountstatus: 'ACTIVE' },
  { usercode: 'U011', username: 'quantri', fullname: 'Quản trị viên', role: 'ADMIN', shops: [], facilities: [], areas: [], accountstatus: 'ACTIVE' },
];

const pad = n => String(n).padStart(3, '0');
const time = (day, hour = 9) => `2026-12-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:00:00+07:00`;

export function createSeed() {
  const statuses = [
    'CREATED', 'PICKUP_ASSIGNED', 'PICKED_UP', 'AT_SOURCE_FACILITY', 'IN_TRANSIT',
    'AT_TRANSIT_FACILITY', 'AT_DESTINATION', 'OUT_FOR_DELIVERY', 'DELIVERED',
    'DELIVERY_FAILED', 'AT_DESTINATION', 'RETURN_APPROVED', 'RETURN_IN_TRANSIT',
    'AT_RETURN_FACILITY', 'RETURNED', 'CANCELLED', 'LOST', 'DELIVERED',
    'AT_DESTINATION', 'DELIVERED',
  ];
  const names = ['Minh Anh', 'Gia Bảo', 'Hà Phương', 'Quốc Huy', 'Mai Linh', 'Đức Anh', 'Thảo Vy', 'Hoàng Nam'];
  const shipments = [];
  const parcels = [];
  const tracking = [];
  const pickupTasks = [];
  const deliveryTasks = [];
  const deliveryAttempts = [];
  const receipts = [];

  for (let i = 1; i <= 20; i++) {
    const shipmentcode = `VD20261208${pad(i)}`;
    const parcelcode = `K20261208${pad(i)}`;
    const shop = SHOPS[(i - 1) % SHOPS.length];
    const target = i % 4 === 0 ? 'HN01' : 'HCM01';
    const province = target === 'HN01' ? 'HN' : 'HCM';
    const status = statuses[i - 1];
    const codamount = i % 4 === 0 ? 0 : (i % 5 + 1) * 125000;
    shipments.push({ shipmentcode, shopcode: shop.shopcode, createddate: time(2 + i % 6, 8 + i % 6), ordersource: 'DEMO', externalordercode: `DH-${pad(i)}`, servicetype: null,
      sendercode: `NG${pad(i)}`, sendername: `Đại diện ${shop.shopname}`, senderphone: `090000${String(i).padStart(4, '0')}`, senderprovincecode: 'HN', senderdistrictcode: 'BD', senderaddress: 'Địa chỉ mẫu, Ba Đình, Hà Nội',
      receivercode: `NN${pad(i)}`, receivername: `${names[(i - 1) % names.length]} (mẫu)`, receiverphone: `091000${String(i).padStart(4, '0')}`, receiverprovincecode: province, receiverdistrictcode: province === 'HN' ? 'BD' : 'Q1', receiveraddress: province === 'HN' ? 'Địa chỉ mẫu, Ba Đình, Hà Nội' : 'Địa chỉ mẫu, Quận 1, TP.HCM',
      pickupaddress: 'Địa chỉ mẫu, Ba Đình, Hà Nội', deliveryaddress: province === 'HN' ? 'Địa chỉ mẫu, Ba Đình, Hà Nội' : 'Địa chỉ mẫu, Quận 1, TP.HCM', pickupprovincecode: 'HN', pickupdistrictcode: 'BD', deliveryprovincecode: province, deliverydistrictcode: province === 'HN' ? 'BD' : 'Q1',
      shippingfeepayer: i % 3 === 0 ? 'RECEIVER' : 'SHOP', codamount, declaredvalue: codamount + 100000, estimatedshippingfee: null, actualshippingfee: i % 3 === 0 ? 0 : 25000 });
    parcels.push({ parcelcode, shipmentcode, parceldescription: 'Hàng đóng gói (mẫu)', weight: 1 + i % 4, length: 25, width: 20, height: 15, parcelcondition: i === 17 ? 'DAMAGED' : 'NORMAL', parcelstatus: status,
      currentfacilitycode: ['AT_SOURCE_FACILITY', 'PICKED_UP', 'PICKUP_ASSIGNED', 'CREATED'].includes(status) ? 'HN01' : target,
      finalfacilitycode: target, actualweight: null });
    tracking.push({ trackingeventcode: `TE${pad(i)}01`, shipmentcode, parcelcode, eventtype: 'CREATED', previousstatus: null, newstatus: 'CREATED', occurredat: time(2 + i % 6), performedbyusercode: 'U001', facilitycode: null, tripcode: null, ispublic: true, note: 'Đã tạo vận đơn' });
    if (status !== 'CREATED') tracking.push({ trackingeventcode: `TE${pad(i)}02`, shipmentcode, parcelcode, eventtype: status, previousstatus: 'CREATED', newstatus: status, occurredat: time(6 + i % 3, 10), performedbyusercode: 'U006', facilitycode: target, tripcode: null, ispublic: !['LOST', 'CANCELLED'].includes(status), note: 'Cập nhật hành trình (dữ liệu mẫu)' });
    if (i >= 2 && i !== 16) pickupTasks.push({ pickuptaskcode: `LH${pad(i)}`, shipmentcode, parcelcodes: [parcelcode], assignedusercode: 'U003', sourcefacilitycode: 'HN01', scheduledpickuptime: time(5 + i % 3), actualpickuptime: i >= 3 ? time(6 + i % 3) : null,
      pickupresult: i >= 3 ? 'SUCCESS' : null, taskstatus: i === 2 ? 'ASSIGNED' : 'PICKED_UP', handoverstatus: i <= 3 ? 'PENDING' : 'CONFIRMED' });
    if (i >= 4 && i !== 16) receipts.push({ warehousereceiptcode: `PN${pad(i)}`, parcelcode, facilitycode: 'HN01', pickuptaskcode: `LH${pad(i)}`, tripcode: null, confirmedbyusercode: 'U004', receivedat: time(7 + i % 3), parcelcondition: 'NORMAL', reconciliationresult: i === 17 ? 'DAMAGED' : 'MATCHED', discrepancydescription: i === 17 ? 'Bao bì rách (mẫu)' : '' });
    if ([8, 9, 10, 11, 15, 18, 20].includes(i)) {
      const taskstatus = i === 8 ? 'ASSIGNED' : [9, 18, 20].includes(i) ? 'COMPLETED' : 'FAILED';
      deliveryTasks.push({ deliverytaskcode: `GH${pad(i)}`, parcelcode, shipperusercode: target === 'HN01' ? 'U008' : 'U007', assignedbyusercode: 'U006', assigneddate: time(7 + i % 2), deliveryorder: i, taskstatus });
      if (taskstatus !== 'ASSIGNED') deliveryAttempts.push({ deliveryattemptcode: `LG${pad(i)}`, deliverytaskcode: `GH${pad(i)}`, deliverytime: time(8, 14), deliveryresult: taskstatus === 'COMPLETED' ? 'SUCCESS' : 'FAILED', failurereason: taskstatus === 'FAILED' ? 'Không gặp người nhận (mẫu)' : '', deliveryproof: taskstatus === 'COMPLETED' ? 'Xác nhận giao mẫu' : '', note: '', amountcollected: taskstatus === 'COMPLETED' ? codamount : 0, collectionmethod: 'CASH', collectedat: taskstatus === 'COMPLETED' ? time(8, 14) : null });
    }
  }
  // One multi-parcel shipment demonstrates shipmentstatus as a derived value.
  parcels.push({ parcelcode: 'K20261208021', shipmentcode: 'VD20261208020', parceldescription: 'Kiện thứ hai (mẫu)', weight: 1, length: 20, width: 20, height: 10, parcelcondition: 'NORMAL', parcelstatus: 'AT_DESTINATION', currentfacilitycode: 'HN01', finalfacilitycode: 'HN01', actualweight: 1 });
  tracking.push({ trackingeventcode: 'TE02101', shipmentcode: 'VD20261208020', parcelcode: 'K20261208021', eventtype: 'AT_DESTINATION', previousstatus: 'CREATED', newstatus: 'AT_DESTINATION', occurredat: time(8, 11), performedbyusercode: 'U004', facilitycode: 'HN01', tripcode: null, ispublic: true, note: 'Kho đích xác nhận nhận (mẫu)' });
  // A completed non-COD shipment can still enter Shop settlement for shipping fees.
  shipments.push({ ...shipments[0], shipmentcode: 'VD20261208021', externalordercode: 'DH-021', receivercode: 'NN021', receivername: 'Khách mẫu COD 0', receiverphone: '0910000021', codamount: 0, declaredvalue: 100000, actualshippingfee: 25000 });
  parcels.push({ ...parcels[0], parcelcode: 'K20261208022', shipmentcode: 'VD20261208021', parcelstatus: 'DELIVERED', currentfacilitycode: 'HCM01', finalfacilitycode: 'HCM01' });
  tracking.push({ trackingeventcode: 'TE02201', shipmentcode: 'VD20261208021', parcelcode: 'K20261208022', eventtype: 'DELIVERED', previousstatus: 'OUT_FOR_DELIVERY', newstatus: 'DELIVERED', occurredat: time(8, 14), performedbyusercode: 'U007', facilitycode: 'HCM01', tripcode: null, ispublic: true, note: 'Đã giao thành công (mẫu, COD bằng 0)' });
  deliveryTasks.push({ deliverytaskcode: 'GH021', parcelcode: 'K20261208022', shipperusercode: 'U007', assignedbyusercode: 'U006', assigneddate: time(8, 9), deliveryorder: 21, taskstatus: 'COMPLETED' });
  deliveryAttempts.push({ deliveryattemptcode: 'LG021', deliverytaskcode: 'GH021', deliverytime: time(8, 14), deliveryresult: 'SUCCESS', failurereason: '', deliveryproof: 'Xác nhận giao mẫu', note: '', amountcollected: 0, collectionmethod: 'CASH', collectedat: null });

  // Twelve complete, chronologically consistent delivery scenarios bring the
  // fixture to at least twenty tasks without inventing cancelled assignments.
  for (let i = 22; i <= 33; i++) {
    const parcelNumber = i + 1;
    const shipmentcode = `VD20261208${pad(i)}`;
    const parcelcode = `K20261208${pad(parcelNumber)}`;
    const deliverytaskcode = `GH${pad(i)}`;
    const phase = i <= 27 ? 'ASSIGNED' : i <= 29 ? 'IN_PROGRESS' : i <= 31 ? 'COMPLETED' : 'FAILED';
    const parcelstatus = phase === 'ASSIGNED' ? 'AT_DESTINATION' : phase === 'IN_PROGRESS' ? 'OUT_FOR_DELIVERY' : phase === 'COMPLETED' ? 'DELIVERED' : 'DELIVERY_FAILED';
    shipments.push({ ...shipments[0], shipmentcode, shopcode: SHOPS[(i - 1) % SHOPS.length].shopcode, createddate: time(6, 8),
      externalordercode: `DH-${pad(i)}`, receivercode: `NN${pad(i)}`,
      receivername: `Khách giao mẫu ${i}`, receiverphone: `091000${String(i).padStart(4, '0')}`,
      codamount: 0, declaredvalue: 100000, actualshippingfee: 25000 });
    parcels.push({ ...parcels[0], parcelcode, shipmentcode, parcelstatus,
      currentfacilitycode: 'HCM01', finalfacilitycode: 'HCM01' });
    receipts.push({ warehousereceiptcode: `PND${pad(parcelNumber)}`, parcelcode,
      facilitycode: 'HCM01', pickuptaskcode: null, tripcode: null,
      confirmedbyusercode: 'U005', receivedat: time(8, 8), parcelcondition: 'NORMAL',
      reconciliationresult: 'MATCHED', discrepancydescription: 'Kho đích đã kiểm đếm (mẫu)' });
    deliveryTasks.push({ deliverytaskcode, parcelcode, shipperusercode: 'U007',
      assignedbyusercode: 'U006', assigneddate: time(8, 9), deliveryorder: i,
      taskstatus: phase, ...(phase !== 'ASSIGNED' ? { handedoverat: time(8, 10), handedoverbyusercode: 'U005' } : {}) });
    tracking.push({ trackingeventcode: `TEX${pad(i)}01`, shipmentcode, parcelcode,
      eventtype: 'AT_DESTINATION', previousstatus: 'IN_TRANSIT', newstatus: 'AT_DESTINATION',
      occurredat: time(8, 8), performedbyusercode: 'U005', facilitycode: 'HCM01',
      tripcode: null, ispublic: true, note: 'Kho đích xác nhận nhận kiện (mẫu)' });
    if (phase !== 'ASSIGNED') tracking.push({ trackingeventcode: `TEX${pad(i)}02`, shipmentcode,
      parcelcode, eventtype: 'OUT_FOR_DELIVERY', previousstatus: 'AT_DESTINATION',
      newstatus: 'OUT_FOR_DELIVERY', occurredat: time(8, 10), performedbyusercode: 'U005',
      facilitycode: 'HCM01', tripcode: null, ispublic: true, note: 'Shipper nhận kiện (mẫu)' });
    if (['COMPLETED', 'FAILED'].includes(phase)) {
      const success = phase === 'COMPLETED';
      deliveryAttempts.push({ deliveryattemptcode: `LG${pad(i)}`, deliverytaskcode,
        deliverytime: time(8, 14), deliveryresult: success ? 'SUCCESS' : 'FAILED',
        failurereason: success ? '' : 'Không gặp người nhận (mẫu)',
        deliveryproof: success ? 'Biên nhận giao mẫu' : '', note: '',
        amountcollected: 0, collectionmethod: null, collectedat: null,
        updatedbyusercode: 'U007' });
      tracking.push({ trackingeventcode: `TEX${pad(i)}03`, shipmentcode, parcelcode,
        eventtype: parcelstatus, previousstatus: 'OUT_FOR_DELIVERY', newstatus: parcelstatus,
        occurredat: time(8, 14), performedbyusercode: 'U007', facilitycode: 'HCM01',
        tripcode: null, ispublic: true, note: success ? 'Giao thành công (mẫu)' : 'Giao thất bại (mẫu)' });
    }
  }

  // Destination receipts are distinct from source receipts. Assignment must prove
  // that the final warehouse physically received the parcel.
  for (const parcel of parcels.filter(p => p.finalfacilitycode === p.currentfacilitycode &&
    ['AT_DESTINATION', 'OUT_FOR_DELIVERY', 'DELIVERY_FAILED', 'DELIVERED', 'RETURN_APPROVED', 'RETURN_IN_TRANSIT', 'AT_RETURN_FACILITY', 'RETURNED'].includes(p.parcelstatus))) {
    if (!receipts.some(r => r.parcelcode === parcel.parcelcode && r.facilitycode === parcel.finalfacilitycode && r.reconciliationresult === 'MATCHED')) {
      receipts.push({ warehousereceiptcode: `PND${parcel.parcelcode.slice(-3)}`, parcelcode: parcel.parcelcode,
        facilitycode: parcel.finalfacilitycode, pickuptaskcode: null, tripcode: null,
        confirmedbyusercode: parcel.finalfacilitycode === 'HN01' ? 'U004' : 'U005',
        receivedat: time(8, 8), parcelcondition: parcel.parcelcondition,
        reconciliationresult: 'MATCHED', discrepancydescription: 'Kho đích đã nhận kiện (mẫu)' });
    }
  }

  const returns = [
    { returnrequestcode: 'HH001', shipmentcode: 'VD20261208011', parcelcode: 'K20261208011', deliveryattemptcode: 'LG011', returnreason: 'Người nhận từ chối (mẫu)', returnfacilitycode: 'HN01', returnrecipienttype: 'SHOP', returnaddress: 'Kho Hà Nội', returnfee: 15000, returnfeepayer: 'SHOP', createdat: time(8), returnstatus: 'REQUESTED', createdbyusercode: 'U001' },
    { returnrequestcode: 'HH002', shipmentcode: 'VD20261208012', parcelcode: 'K20261208012', deliveryattemptcode: null, returnreason: 'Không thể giao (mẫu)', returnfacilitycode: 'HN01', returnrecipienttype: 'SHOP', returnaddress: 'Kho Hà Nội', returnfee: 15000, returnfeepayer: 'SHOP', createdat: time(8), returnstatus: 'APPROVED', approvedbyusercode: 'U010', approvedat: time(8, 13) },
    { returnrequestcode: 'HH003', shipmentcode: 'VD20261208013', parcelcode: 'K20261208013', deliveryattemptcode: null, returnreason: 'Không thể giao (mẫu)', returnfacilitycode: 'HN01', returnrecipienttype: 'SHOP', returnaddress: 'Kho Hà Nội', returnfee: 15000, returnfeepayer: 'SHOP', createdat: time(7), returnstatus: 'IN_TRANSIT', approvedbyusercode: 'U010', approvedat: time(8) },
    { returnrequestcode: 'HH004', shipmentcode: 'VD20261208014', parcelcode: 'K20261208014', deliveryattemptcode: null, returnreason: 'Không thể giao (mẫu)', returnfacilitycode: 'HN01', returnrecipienttype: 'SHOP', returnaddress: 'Kho Hà Nội', returnfee: 15000, returnfeepayer: 'SHOP', createdat: time(6), returnstatus: 'AT_RETURN_FACILITY', approvedbyusercode: 'U010', approvedat: time(7) },
    { returnrequestcode: 'HH005', shipmentcode: 'VD20261208015', parcelcode: 'K20261208015', deliveryattemptcode: null, returnreason: 'Không thể giao (mẫu)', returnfacilitycode: 'HN01', returnrecipienttype: 'SHOP', returnaddress: 'Kho Hà Nội', returnfee: 15000, returnfeepayer: 'SHOP', createdat: time(5), returnstatus: 'COMPLETED', approvedbyusercode: 'U010', approvedat: time(6) },
  ];
  for (const c of ['K20261208014', 'K20261208015']) parcels.find(p => p.parcelcode === c).currentfacilitycode = 'HN01';
  const returnHandovers = [{ returnhandovercode: 'BG001', returnrequestcode: 'HH005', facilitycode: 'HN01', recipienttype: 'SHOP', receivedbyname: 'Đại diện Shop (mẫu)', receivedbyphone: '0900000000', handedoverbyusercode: 'U004', handedoverat: time(8, 15), handoverproof: 'Biên nhận mẫu', handoverstatus: 'CONFIRMED' }];
  const incidents = [
    { incidentcode: 'SC001', parcelcode: 'K20261208017', incidenttype: 'Hư hỏng', description: 'Bao bì rách trong quá trình nhận (mẫu)', reportedbyusercode: 'U004', reportedat: time(8), assignedusercode: 'U010', incidentstatus: 'OPEN', resolution: '', blocksflow: true },
    { incidentcode: 'SC002', parcelcode: 'K20261208005', incidenttype: 'Chậm tuyến', description: 'Chuyến đến chậm hơn dự kiến (mẫu)', reportedbyusercode: 'U006', reportedat: time(8), assignedusercode: 'U006', incidentstatus: 'IN_PROGRESS', resolution: '', blocksflow: false },
  ];
  const codTransactions = [9, 18].map(i => ({ codtransactioncode: `COD${pad(i)}`, shipmentcode: `VD20261208${pad(i)}`, deliverytaskcode: `GH${pad(i)}`, deliveryattemptcode: `LG${pad(i)}`, amountrequired: shipments[i - 1].codamount, amountcollected: shipments[i - 1].codamount, collectionmethod: 'CASH', collectedat: time(8, 14), shipperusercode: 'U007', collectionstatus: 'COLLECTED' }));
  const cashHandovers = [{ cashhandovercode: 'NT001', shipperusercode: 'U007', amountrequired: codTransactions[0].amountrequired, amountsubmitted: codTransactions[0].amountrequired, submittedat: time(8, 17), confirmedbyusercode: 'U009', discrepancyamount: 0, handoverstatus: 'CONFIRMED', details: [{ codtransactioncode: codTransactions[0].codtransactioncode, allocatedamount: codTransactions[0].amountrequired }] },
    { cashhandovercode: 'NT002', shipperusercode: 'U007', amountrequired: codTransactions[1].amountrequired, amountsubmitted: codTransactions[1].amountrequired - 20000, submittedat: time(8, 18), confirmedbyusercode: null, discrepancyamount: -20000, handoverstatus: 'SUBMITTED', details: [{ codtransactioncode: codTransactions[1].codtransactioncode, allocatedamount: codTransactions[1].amountrequired - 20000 }] }];
  const settlements = [
    { settlementcode: 'DS001', shopcode: shipments[8].shopcode, settlementperiod: '12/2026', details: [{ shipmentcode: shipments[8].shipmentcode, codtransactioncode: codTransactions[0].codtransactioncode, codincludedamount: codTransactions[0].amountcollected, shippingfeededuction: 25000, returnfeededuction: 0, otherdeduction: 0 }], settlementstatus: 'APPROVED', approvedbyusercode: 'U010', amountpaid: 0 },
    { settlementcode: 'DS002', shopcode: shipments[17].shopcode, settlementperiod: '12/2026', details: [{ shipmentcode: shipments[17].shipmentcode, codtransactioncode: codTransactions[1].codtransactioncode, codincludedamount: codTransactions[1].amountcollected, shippingfeededuction: 25000, returnfeededuction: 0, otherdeduction: 0 }], settlementstatus: 'DRAFT', approvedbyusercode: null, amountpaid: 0 },
  ];
  const trips = [
    { tripcode: 'CH001', routecode: 'RT004', vehiclecode: 'XE001', scheduleddeparture: time(8, 7), scheduledarrival: time(8, 15), tripstatus: 'DEPARTED', parcels: [{ parcelcode: 'K20261208005', parceltripstatus: 'LOADED', loadingtime: time(8, 7) }] },
    { tripcode: 'CH002', routecode: 'RT001', vehiclecode: 'XE002', scheduleddeparture: time(8, 6), scheduledarrival: time(8, 13), tripstatus: 'ARRIVED', parcels: [{ parcelcode: 'K20261208006', parceltripstatus: 'UNLOADED', loadingtime: time(8, 6), unloadingtime: time(8, 13) }] },
    { tripcode: 'CH003', routecode: 'RT004', vehiclecode: 'XE002', scheduleddeparture: time(9, 7), scheduledarrival: time(9, 17), tripstatus: 'PLANNED', parcels: [] },
  ];
  return { version: 2, users: DEMO_USERS, shops: SHOPS, facilities: FACILITIES, routes: ROUTES, vehicles: VEHICLES, shipments, parcels, tracking, pickupTasks, receipts, trips, deliveryTasks, deliveryAttempts, returns, returnHandovers, incidents, codTransactions, cashHandovers, settlements, rolePermissions: {}, audit: [] };
}
