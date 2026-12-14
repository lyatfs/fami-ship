import { get, requireRole, requireFacility, requireActive, nextCode, recordEvent, hasValidReceipt } from './common.js';

const RESULTS = ['MATCHED', 'MISSING', 'EXTRA', 'WRONG_CODE', 'WRONG_FACILITY', 'DAMAGED', 'PENDING_REVIEW'];
const ACCEPTED = ['MATCHED', 'DAMAGED'];
const MEASUREMENTS = ['actualweight', 'actuallength', 'actualwidth', 'actualheight'];
const sourceMatches = (receipt, source) => source.pickuptaskcode
  ? receipt.pickuptaskcode === source.pickuptaskcode : receipt.tripcode === source.tripcode;
const accepted = receipt => ACCEPTED.includes(receipt.reconciliationresult) && !!receipt.receivedat;

function manifest(state, p) {
  if (!!p.pickuptaskcode === !!p.tripcode) throw new Error('Cần chọn đúng một nguồn: nhiệm vụ lấy hoặc chuyến vận tải.');
  if (p.pickuptaskcode) {
    const task = get(state.pickupTasks, 'pickuptaskcode', p.pickuptaskcode);
    if (!['HANDED_OVER', 'CONFIRMED'].includes(task.handoverstatus)) throw new Error('Nhân viên lấy phải bàn giao trước khi kho tiếp nhận.');
    const links = state.pickupTaskParcels?.filter(row => row.pickuptaskcode === task.pickuptaskcode);
    const expected = links?.length ? links.filter(row => row.pickupresult === 'SUCCESS').map(row => row.parcelcode)
      : task.pickupresult === 'FAILED' ? [] : task.parcelcodes || [];
    return {pickuptaskcode:task.pickuptaskcode, tripcode:null, facilitycode:task.sourcefacilitycode, expected, task};
  }
  const trip = get(state.trips, 'tripcode', p.tripcode);
  const route = get(state.routes, 'routecode', trip.routecode);
  if (trip.tripstatus !== 'ARRIVED') throw new Error('Chuyến chưa xác nhận đến kho.');
  return {pickuptaskcode:null,tripcode:trip.tripcode,facilitycode:route.destinationfacilitycode,sourcefacilitycode:route.sourcefacilitycode,
    expected:trip.parcels.filter(row=>row.parceltripstatus!=='REMOVED').map(row=>row.parcelcode),trip};
}

function resolveSource(state, p) {
  if (p.pickuptaskcode || p.tripcode) return manifest(state,p);
  const candidates = [];
  for (const task of state.pickupTasks) {
    if (task.sourcefacilitycode===p.facilitycode && ['HANDED_OVER','CONFIRMED'].includes(task.handoverstatus) && task.parcelcodes?.includes(p.parcelcode)) candidates.push({pickuptaskcode:task.pickuptaskcode});
  }
  for (const trip of state.trips) {
    if (trip.tripstatus==='ARRIVED' && trip.parcels.some(row=>row.parcelcode===p.parcelcode && row.parceltripstatus!=='REMOVED') && state.routes.find(route=>route.routecode===trip.routecode)?.destinationfacilitycode===p.facilitycode) candidates.push({tripcode:trip.tripcode});
  }
  if(candidates.length!==1) throw new Error('Cần chọn rõ nguồn bàn giao hợp lệ và duy nhất.');
  return manifest(state,candidates[0]);
}

function measurements(p) {
  const result = {};
  for(const key of MEASUREMENTS) {
    if(p[key]===undefined || p[key]===null || p[key]==='') continue;
    const value=Number(p[key]);
    if(!Number.isFinite(value)||value<=0) throw new Error('Số đo thực tế phải là số lớn hơn 0.');
    result[key]=value;
  }
  return result;
}

function incident(state, parcel, receipt, user) {
  if(!parcel || ['MATCHED','PENDING_REVIEW'].includes(receipt.reconciliationresult)) return;
  const blocksflow=receipt.reconciliationresult==='DAMAGED';
  const existing=state.incidents.find(row=>row.parcelcode===parcel.parcelcode && row.warehousereceiptcode===receipt.warehousereceiptcode);
  if(existing) {
    if(blocksflow) Object.assign(existing,{blocksflow:true,incidenttype:'DAMAGED',incidentstatus:'OPEN'});
    return;
  }
  state.incidents.push({incidentcode:nextCode(state.incidents,'incidentcode','SC'),parcelcode:parcel.parcelcode,
    warehousereceiptcode:receipt.warehousereceiptcode,incidenttype:receipt.reconciliationresult,
    description:receipt.discrepancydescription||`Sai lệch tiếp nhận: ${receipt.reconciliationresult}`,
    reportedbyusercode:user.usercode,reportedat:new Date().toISOString(),incidentstatus:'OPEN',blocksflow});
}

function blocked(state, parcel) {
  return state.incidents.some(row=>row.parcelcode===parcel.parcelcode&&row.blocksflow&&!['RESOLVED','CLOSED'].includes(row.incidentstatus));
}

function applyReceipt(state, user, parcel, receipt, source, values) {
  const now = receipt.receivedat;
  Object.assign(parcel, values, {currentfacilitycode:receipt.facilitycode,parcelcondition:receipt.parcelcondition});
  delete parcel.nextroutecode;
  delete parcel.nextfacilitycode;
  if(Object.keys(values).length) Object.assign(parcel,{measuredbyusercode:user.usercode,measuredat:now});
  const ret=state.returns.find(row=>row.parcelcode===parcel.parcelcode&&row.returnstatus==='IN_TRANSIT');
  let status=parcel.parcelstatus;
  if(source.pickuptaskcode) status='AT_SOURCE_FACILITY';
  else if(ret) {
    if(ret.returnfacilitycode===receipt.facilitycode&&!blocked(state,parcel)) {
      ret.returnstatus='AT_RETURN_FACILITY'; status='AT_RETURN_FACILITY';
    } else status='RETURN_IN_TRANSIT';
  } else if(parcel.finalfacilitycode===receipt.facilitycode) {
    if(!blocked(state,parcel)) status='AT_DESTINATION';
  } else status='AT_TRANSIT_FACILITY';
  if(source.trip) {
    const row=get(source.trip.parcels,'parcelcode',parcel.parcelcode);
    row.parceltripstatus='UNLOADED'; row.unloadingtime=now;
  }
  if(source.task && source.expected.every(code=>state.receipts.some(row=>row.parcelcode===code&&sourceMatches(row,source)&&accepted(row)))) source.task.handoverstatus='CONFIRMED';
  recordEvent(state,parcel,status,user,'Kho kiểm đếm và xác nhận kiện thực nhận',{tripcode:source.tripcode,eventtype:'PARCEL_RECEIVED',facilitycode:receipt.facilitycode,ispublic:status!==parcel.parcelstatus});
}

function receive(state,user,p,review=null) {
  requireRole(user,['WAREHOUSE']);
  requireFacility(user,p.facilitycode);
  const source=resolveSource(state,p);
  const scan=String(p.parcelcode||'').trim();
  if(!scan) throw new Error('Cần nhập mã kiện thực tế.');
  const parcel=state.parcels.find(row=>row.parcelcode===scan);
  const expected=source.expected.includes(scan);
  let result=p.reconciliationresult||'MATCHED';
  if(!RESULTS.includes(result)) throw new Error('Kết quả đối chiếu không hợp lệ.');
  if(source.facilitycode!==p.facilitycode) result='WRONG_FACILITY';
  else if(!parcel) result=result==='PENDING_REVIEW'?'PENDING_REVIEW':'WRONG_CODE';
  else if(!expected) result='EXTRA';
  else if(p.parcelcondition==='DAMAGED'&&result==='MATCHED') result='DAMAGED';
  const previous=state.receipts.filter(row=>row!==review&&row.parcelcode===scan&&sourceMatches(row,source));
  if(previous.some(accepted)) throw new Error('Kiện đã được xác nhận nhận theo nguồn này.');
  if(!review) review=state.receipts.find(row=>row.reconciliationresult==='PENDING_REVIEW'&&sourceMatches(row,source)&&row.facilitycode===p.facilitycode&&(row.parcelcode===scan||row.scannedcode===scan));
  const values=ACCEPTED.includes(result)?measurements(p):{};
  if(ACCEPTED.includes(result)) {
    const validStatus=source.task ? parcel.parcelstatus==='PICKED_UP' : ['IN_TRANSIT','RETURN_IN_TRANSIT'].includes(parcel.parcelstatus);
    if(!validStatus) throw new Error('Kiện không ở trạng thái chờ nhận theo nguồn này.');
    if(parcel.parcelstatus==='RETURN_IN_TRANSIT'&&!state.returns.some(row=>row.parcelcode===scan&&row.returnstatus==='IN_TRANSIT')) throw new Error('Không tìm thấy yêu cầu hoàn đang vận chuyển của kiện.');
    if(source.trip&&parcel.currentfacilitycode!==source.sourcefacilitycode) throw new Error('Kiện đang được ghi nhận tại kho khác với kho xuất của chuyến.');
    if(parcel.currentfacilitycode&&parcel.currentfacilitycode!==p.facilitycode && !['IN_TRANSIT','RETURN_IN_TRANSIT','PICKED_UP'].includes(parcel.parcelstatus)) throw new Error('Kiện vẫn đang được giữ tại kho khác.');
    if(source.trip&&get(source.trip.parcels,'parcelcode',scan).parceltripstatus!=='LOADED') throw new Error('Kiện chưa được xếp lên chuyến hoặc đã được nhận.');
  }
  const now=new Date().toISOString();
  const receipt=review||{warehousereceiptcode:nextCode(state.receipts,'warehousereceiptcode','PN')};
  Object.assign(receipt,{parcelcode:parcel?scan:null,scannedcode:scan,facilitycode:p.facilitycode,
    pickuptaskcode:source.pickuptaskcode,tripcode:source.tripcode,confirmedbyusercode:user.usercode,
    receivedat:ACCEPTED.includes(result)?now:null,recordedat:now,parcelcondition:result==='DAMAGED'?'DAMAGED':p.parcelcondition||'NORMAL',
    reconciliationresult:result,discrepancydescription:String(p.discrepancydescription||''),...values});
  if(!review) state.receipts.push(receipt);
  incident(state,parcel,receipt,user);
  if(ACCEPTED.includes(result)) applyReceipt(state,user,parcel,receipt,source,values);
  else if(parcel) recordEvent(state,parcel,parcel.parcelstatus,user,`Đối chiếu tiếp nhận: ${result}`,{tripcode:source.tripcode,eventtype:'RECEIPT_RECONCILED',facilitycode:p.facilitycode,ispublic:false});
  else state.audit.push({action:'receiptConfirm',usercode:user.usercode,at:now,entity:receipt.warehousereceiptcode});
  return {message:ACCEPTED.includes(result)?'Đã xác nhận kiện thực nhận.':'Đã lưu sai lệch, chưa chuyển trạng thái kiện.'};
}

function receiveFailedDelivery(state,user,p) {
  requireRole(user,['WAREHOUSE']);
  const parcel=get(state.parcels,'parcelcode',p.parcelcode);
  requireFacility(user,parcel.finalfacilitycode);
  if(parcel.parcelstatus!=='DELIVERY_FAILED') throw new Error('Kiện không chờ nhận lại sau giao thất bại.');
  requireActive(state,parcel);
  const task=[...state.deliveryTasks].reverse().find(row=>row.parcelcode===parcel.parcelcode&&row.taskstatus==='FAILED');
  if(!task) throw new Error('Không tìm thấy nhiệm vụ giao thất bại.');
  parcel.currentfacilitycode=parcel.finalfacilitycode;
  task.returnedtofacilityat=new Date().toISOString(); task.returnedtofacilitybyusercode=user.usercode;
  state.receipts.push({warehousereceiptcode:nextCode(state.receipts,'warehousereceiptcode','PN'),parcelcode:parcel.parcelcode,facilitycode:parcel.finalfacilitycode,pickuptaskcode:null,tripcode:null,deliverytaskcode:task.deliverytaskcode,confirmedbyusercode:user.usercode,receivedat:task.returnedtofacilityat,parcelcondition:parcel.parcelcondition,reconciliationresult:'MATCHED',discrepancydescription:'Nhận lại sau giao thất bại'});
  recordEvent(state,parcel,'AT_DESTINATION',user,'Kho đích đã kiểm đếm và nhận lại kiện giao thất bại',{eventtype:'DELIVERY_RETURN_RECEIVED'});
  return {message:'Đã xác nhận nhận lại kiện tại kho đích.'};
}

export function performReceiving(state,user,action,p={}) {
  if(action==='receiveFailedDelivery') return receiveFailedDelivery(state,user,p);
  if(action==='receiptConfirm') return receive(state,user,p);
  if(action==='tripReceive') {
    const source=manifest(state,{tripcode:p.tripcode});
    const facilitycode=p.facilitycode||source.facilitycode;
    if(Array.isArray(p.parcels)) {
      for(const row of p.parcels) receive(state,user,{...row,facilitycode,tripcode:p.tripcode});
      return {message:'Đã đối chiếu danh sách kiện thực nhận của chuyến.'};
    }
    return receive(state,user,{...p,facilitycode});
  }
  if(action==='closeReceivingSession') {
    requireRole(user,['WAREHOUSE']); requireFacility(user,p.facilitycode);
    const source=manifest(state,p);
    if(source.facilitycode!==p.facilitycode) throw new Error('Nguồn bàn giao không thuộc kho này; không được ghi thiếu hàng loạt.');
    let count=0;
    for(const code of source.expected) {
      if(state.receipts.some(row=>row.parcelcode===code&&sourceMatches(row,source)&&(['MISSING','PENDING_REVIEW'].includes(row.reconciliationresult)||accepted(row)))) continue;
      receive(state,user,{...p,parcelcode:code,reconciliationresult:'MISSING'}); count++;
    }
    return {message:`Đã chốt đối chiếu, ghi nhận ${count} kiện thiếu.`};
  }
  if(action==='resolveReceipt') {
    requireRole(user,['WAREHOUSE','MANAGER']);
    const receipt=get(state.receipts,'warehousereceiptcode',p.warehousereceiptcode);
    if(user.role==='WAREHOUSE') requireFacility(user,receipt.facilitycode);
    const resolution=String(p.resolution||'').trim();
    if(!resolution) throw new Error('Cần nhập kết quả xử lý.');
    if(p.reconciliationresult&&receipt.reconciliationresult!=='PENDING_REVIEW') throw new Error('Chỉ kết luận lại dòng đang chờ kiểm tra; phiếu đã chốt chỉ được bổ sung ghi chú.');
    if(p.reconciliationresult==='PENDING_REVIEW'||!p.reconciliationresult&&(receipt.reconciliationresult==='PENDING_REVIEW'||receipt.reconciliationresult==='MATCHED'||receipt.resolvedat||receipt.resolution)) {
      const parcel=state.parcels.find(row=>row.parcelcode===receipt.parcelcode);
      if(parcel) recordEvent(state,parcel,parcel.parcelstatus,user,`Ghi chú phiếu ${receipt.warehousereceiptcode}: ${resolution}`,{eventtype:'RECEIPT_REVIEW_NOTED',facilitycode:receipt.facilitycode,tripcode:receipt.tripcode,ispublic:false});
      else state.audit.push({action:'RECEIPT_REVIEW_NOTED',usercode:user.usercode,at:new Date().toISOString(),entity:receipt.warehousereceiptcode,facilitycode:receipt.facilitycode,note:resolution});
      return {message:'Đã lưu ghi chú theo dõi sai lệch.'};
    }
    if(ACCEPTED.includes(p.reconciliationresult)) {
      if(user.role!=='WAREHOUSE'||receipt.reconciliationresult!=='PENDING_REVIEW') throw new Error('Cần nhân viên kho kiểm nhận thực tế; kiện thiếu phải được tiếp nhận bổ sung.');
      receive(state,user,{...receipt,...p,parcelcode:p.parcelcode||receipt.parcelcode||receipt.scannedcode,discrepancydescription:resolution},receipt);
      if(receipt.reconciliationresult==='MATCHED') {
        for(const row of state.incidents.filter(item=>item.warehousereceiptcode===receipt.warehousereceiptcode&&!item.blocksflow)) Object.assign(row,{incidentstatus:'RESOLVED',resolution,resolvedbyusercode:user.usercode,resolvedat:new Date().toISOString()});
      }
    } else if(p.reconciliationresult) {
      if(!RESULTS.includes(p.reconciliationresult)||accepted(receipt)) throw new Error('Không được thay đổi kết quả phiếu đã xác nhận thực nhận.');
      if(p.parcelcode) receipt.parcelcode=get(state.parcels,'parcelcode',p.parcelcode).parcelcode;
      if(!receipt.parcelcode&&p.reconciliationresult!=='WRONG_CODE') throw new Error('Cần xác định mã kiện hợp lệ trước khi kết luận sai lệch này.');
      receipt.reconciliationresult=p.reconciliationresult;
      receipt.receivedat=null;
      receipt.discrepancydescription=resolution;
      incident(state,state.parcels.find(row=>row.parcelcode===receipt.parcelcode),receipt,user);
      for(const row of state.incidents.filter(item=>item.warehousereceiptcode===receipt.warehousereceiptcode)) Object.assign(row,{incidenttype:p.reconciliationresult,description:resolution,blocksflow:false});
    }
    receipt.resolution=resolution; receipt.resolvedbyusercode=user.usercode; receipt.resolvedat=new Date().toISOString();
    const parcel=state.parcels.find(row=>row.parcelcode===receipt.parcelcode);
    if(parcel) recordEvent(state,parcel,parcel.parcelstatus,user,`Kết luận phiếu ${receipt.warehousereceiptcode}: ${resolution}`,{eventtype:'RECEIPT_REVIEW_RESOLVED',facilitycode:receipt.facilitycode,tripcode:receipt.tripcode,ispublic:false});
    else state.audit.push({action:'RECEIPT_REVIEW_RESOLVED',usercode:user.usercode,at:receipt.resolvedat,entity:receipt.warehousereceiptcode,facilitycode:receipt.facilitycode,note:resolution});
    return {message:'Đã lưu kết quả xử lý sai lệch.'};
  }
  if(action==='releaseHeldParcel') {
    requireRole(user,['WAREHOUSE']);
    const parcel=get(state.parcels,'parcelcode',p.parcelcode);
    const facilitycode=p.facilitycode||parcel.currentfacilitycode;
    requireFacility(user,facilitycode); requireActive(state,parcel);
    if(parcel.currentfacilitycode!==facilitycode||!hasValidReceipt(state,parcel.parcelcode,facilitycode)) throw new Error('Kiện chưa được xác nhận nhận tại kho này.');
    const ret=state.returns.find(row=>row.parcelcode===parcel.parcelcode&&row.returnstatus==='IN_TRANSIT');
    let status;
    if(parcel.parcelstatus==='RETURN_IN_TRANSIT'&&ret?.returnfacilitycode===facilitycode) {ret.returnstatus='AT_RETURN_FACILITY';status='AT_RETURN_FACILITY';}
    else if(parcel.parcelstatus==='IN_TRANSIT'&&parcel.finalfacilitycode===facilitycode) status='AT_DESTINATION';
    else throw new Error('Kiện không ở kho đích hoặc kho nhận hoàn để giải phóng.');
    recordEvent(state,parcel,status,user,'Đã xử lý sự cố chặn và cho kiện tiếp tục',{eventtype:'PARCEL_RELEASED'});
    return {message:'Đã giải phóng kiện sau xử lý sự cố.'};
  }
  return null;
}
