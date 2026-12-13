import { visibleParcels, label } from '../../domain/core.js';
import { field } from '../../ui/controls.jsx';
import { facilityOptions, parcelOptions } from './fields.jsx';

function receiptConfirm(context, id) {
  const { state, user } = context;
  let fields;
  const title = 'Đối chiếu tiếp nhận';
  const payload = id
    ? {
        parcelcode: id,
      }
    : {};
  if (!id)
    fields = (
      <>
        {fields}
        {field('parcelcode', 'Mã kiện', '', {
          options: parcelOptions(
            visibleParcels(state, user).filter((x) =>
              ['PICKED_UP', 'IN_TRANSIT', 'DELIVERY_FAILED'].includes(x.parcelstatus),
            ),
          ),
          required: true,
        })}
      </>
    );
  fields = (
    <>
      {fields}
      {field('facilitycode', 'Kho nhận', user.facilities[0], {
        options: state.facilities
          .filter((x) => user.facilities.includes(x.facilitycode))
          .map((x) => [x.facilitycode, x.facilityname]),
        required: true,
      })}
      {field('reconciliationresult', 'Kết quả đối chiếu', 'MATCHED', {
        options: [
          'MATCHED',
          'MISSING',
          'EXTRA',
          'WRONG_CODE',
          'WRONG_FACILITY',
          'DAMAGED',
          'PENDING_REVIEW',
        ].map((x) => [x, label(x)]),
        required: true,
      })}
      {field('actualweight', 'Khối lượng thực tế (kg)', '', {
        type: 'number',
        min: 0.01,
        step: '0.01',
      })}
      {field('discrepancydescription', 'Mô tả sai lệch', '', {
        type: 'textarea',
        full: true,
      })}
    </>
  );
  return { title, payload, fields };
}

function resolveReceipt(_context, id) {
  const title = `Xử lý sai lệch ${id}`;
  const payload = {
    warehousereceiptcode: id,
  };
  const fields = field('resolution', 'Kết quả xử lý', '', {
    type: 'textarea',
    full: true,
    required: true,
  });
  return { title, payload, fields };
}

function sortParcel(context, id) {
  const { state, parcelOf } = context;
  const p = parcelOf(id);
  const title = `Phân loại kiện ${id}`;
  const payload = {
    parcelcode: id,
  };
  const fields = field('finalfacilitycode', 'Kho đích cuối', p?.finalfacilitycode, {
    options: facilityOptions(state),
    required: true,
  });
  return { title, payload, fields };
}

function createTrip(context) {
  const { state, facilityName } = context;
  const title = 'Tạo chuyến vận tải';
  const fields = (
    <>
      {field('routecode', 'Tuyến', 'RT004', {
        options: state.routes.map((r) => [
          r.routecode,
          `${r.routecode} · ${facilityName(r.sourcefacilitycode)} → ${facilityName(r.destinationfacilitycode)}`,
        ]),
        required: true,
      })}
      {field('vehiclecode', 'Phương tiện', 'XE003', {
        options: state.vehicles.map((v) => [
          v.vehiclecode,
          `${v.vehiclecode} · ${v.vehicletype}`,
        ]),
        required: true,
      })}
      {field('scheduleddeparture', 'Dự kiến đi', '', {
        type: 'datetime-local',
      })}
      {field('scheduledarrival', 'Dự kiến đến', '', {
        type: 'datetime-local',
      })}
    </>
  );
  return { title, fields };
}

function addTripParcel(context, id) {
  const { state, user } = context;
  const title = `Gán kiện vào ${id}`;
  const payload = {
    tripcode: id,
  };
  const fields = field('parcelcode', 'Kiện', '', {
    options: parcelOptions(
      visibleParcels(state, user).filter((x) =>
        ['AT_SOURCE_FACILITY', 'AT_TRANSIT_FACILITY', 'RETURN_APPROVED'].includes(
          x.parcelstatus,
        ),
      ),
    ),
    required: true,
  });
  return { title, payload, fields };
}

export const warehouseForms = {
  receiptConfirm,
  resolveReceipt,
  sortParcel,
  createTrip,
  addTripParcel,
};
