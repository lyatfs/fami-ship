export const section = (title) => <div className="form-section">{title}</div>;
export const shopOptions = (state) =>
  state.shops.map((shop) => [shop.shopcode, `${shop.shopcode} · ${shop.shopname}`]);
export const facilityOptions = (state) =>
  state.facilities.map((facility) => [
    facility.facilitycode,
    `${facility.facilitycode} · ${facility.facilityname}`,
  ]);
export const parcelOptions = (rows) =>
  rows.map((parcel) => [parcel.parcelcode, `${parcel.parcelcode} · ${parcel.shipmentcode}`]);
