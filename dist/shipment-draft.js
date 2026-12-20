export const draftFieldNames = ['receivername','receiverphone','receiveraddress','receiverprovincecode','receiverdistrictcode','deliveryaddress','parceldescription','weight','codamount','declaredvalue','shippingfeepayer','length','width','height'];
export function applyShipmentDraft(form, fields, dirty) {
  const protectedFields = new Set(dirty);
  // Never mix an edited area/address with an AI-generated related field.
  if (dirty.has('receiverprovincecode') || dirty.has('receiverdistrictcode')) {
    protectedFields.add('receiverprovincecode'); protectedFields.add('receiverdistrictcode');
  }
  if (dirty.has('receiveraddress') || dirty.has('deliveryaddress')) {
    protectedFields.add('receiveraddress'); protectedFields.add('deliveryaddress');
  }
  const applied=[],skipped=[];
  for (const name of draftFieldNames) {
    if (!Object.hasOwn(fields,name) || fields[name] === null) continue;
    const control=form.elements.namedItem(name);
    if (!control) continue;
    if (protectedFields.has(name)) {skipped.push(name);continue;}
    const previous=control.value;
    control.value=String(fields[name]);
    if (name==='receiverprovincecode' && previous!==control.value && !Object.hasOwn(fields,'receiverdistrictcode')) {
      const district=form.elements.namedItem('receiverdistrictcode');if(district)district.value='';
    }
    applied.push(name);
  }
  return {applied,skipped};
}

// Sender information comes only from the authenticated shop profile, never AI output.
export function applyShopSenderDefaults(form, user, shops, dirty = new Set()) {
  const shop=user?.role==='SHOP' ? shops.find(s=>s.shopcode===user.shops?.[0]&&s.cooperationstatus==='ACTIVE') : null;
  if(!shop)return {applied:[],missing:['Hồ sơ Shop đang hoạt động']};
  const values={ordersource:shop.defaultordersource||'MANUAL',sendername:shop.contactname||shop.shopname||user.fullname||'',senderphone:shop.contactphone||user.phonenumber||'',senderprovincecode:shop.defaultpickupprovincecode||'',senderdistrictcode:shop.defaultpickupdistrictcode||'',senderaddress:shop.defaultpickupaddress||'',pickupaddress:shop.defaultpickupaddress||''};
  const protectedFields=new Set(dirty);
  if(['senderprovincecode','senderdistrictcode','senderaddress','pickupaddress'].some(k=>dirty.has(k)))
    for(const key of ['senderprovincecode','senderdistrictcode','senderaddress','pickupaddress'])protectedFields.add(key);
  const labels={sendername:'tên người gửi',senderphone:'điện thoại người gửi',senderprovincecode:'tỉnh gửi',senderdistrictcode:'quận/huyện gửi',senderaddress:'địa chỉ người gửi',pickupaddress:'địa chỉ lấy hàng'};
  const applied=[],missing=[];
  for(const [key,value] of Object.entries(values)) {
    const control=form.elements.namedItem(key);if(!control)continue;
    if(!protectedFields.has(key)&&value){control.value=value;applied.push(key);}
    if(labels[key]&&!control.value.trim())missing.push(labels[key]);
  }
  return {applied,missing};
}
