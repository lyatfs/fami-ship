import { find } from '../../ui/primitives.jsx';
import {
  visibleParcels,
  inScope,
  activeDelivery,
  deliveryBlock,
  deliveryShipperMatches,
  incidentTransitions,
  successfulDeliveryAttempts,
  label,
} from '../../domain/core.js';
import { field } from '../../ui/controls.jsx';
import { facilityOptions, parcelOptions } from './fields.jsx';
import { DeliveryResultEditor } from './DeliveryResultEditor.jsx';

const shipperOptions = (state, parcel) =>
  state.users
    .filter((u) =>
      parcel
        ? deliveryShipperMatches(state, u, parcel)
        : u.role === 'SHIPPER' && u.accountstatus === 'ACTIVE',
    )
    .map((u) => ({
      user: u,
      workload: state.deliveryTasks.filter(
        (t) => t.shipperusercode === u.usercode && activeDelivery(t),
      ).length,
    }))
    .sort((a, b) => a.workload - b.workload)
    .map(({ user, workload }) => [
      user.usercode,
      `${user.fullname} · ${workload} nhiệm vụ đang mở`,
    ]);

function assignDelivery(context, id) {
  const { state, user, parcelOf } = context;
  let fields;
  const title = 'Phân công giao hàng';
  const payload = id
    ? {
        parcelcode: id,
      }
    : {};
  if (!id)
    fields = field('parcelcode', 'Kiện', '', {
      options: parcelOptions(
        visibleParcels(state, user).filter((x) => !deliveryBlock(state, x)),
      ),
      required: true,
    });
  fields = (
    <>
      {fields}
      {field('shipperusercode', 'Shipper', '', {
        options: shipperOptions(state, parcelOf(id)),
        required: true,
      })}
    </>
  );
  return { title, payload, fields };
}

function reassignDelivery(context, id) {
  const { state, parcelOf } = context;
  const title = `Đổi Shipper cho ${id}`;
  const current = find(state.deliveryTasks, 'deliverytaskcode', id);
  const payload = {
    deliverytaskcode: id,
  };
  const fields = field('shipperusercode', 'Shipper mới', current.shipperusercode, {
    options: shipperOptions(state, parcelOf(current.parcelcode)),
    required: true,
  });
  return { title, payload, fields };
}

function deliveryResult(context, id) {
  const { state, parcelOf, shipmentOf } = context;
  const t = find(state.deliveryTasks, 'deliverytaskcode', id),
    sh = shipmentOf(parcelOf(t.parcelcode).shipmentcode);
  const collected = successfulDeliveryAttempts(state, sh.shipmentcode).reduce(
    (n, a) => n + Number(a.amountcollected),
    0,
  );
  const title = `Kết quả giao ${id}`;
  const payload = {
    deliverytaskcode: id,
  };
  const fields = (
    <DeliveryResultEditor balance={Math.max(0, Number(sh.codamount) - collected)} />
  );
  return { title, payload, fields };
}

function createReturn(context) {
  const { state, user } = context;
  const title = 'Tạo yêu cầu hoàn';
  const fields = (
    <>
      {field('parcelcode', 'Kiện', '', {
        options: parcelOptions(
          visibleParcels(state, user).filter(
            (x) =>
              x.parcelstatus === 'AT_DESTINATION' &&
              !state.returns.some(
                (r) =>
                  r.parcelcode === x.parcelcode &&
                  !['REJECTED', 'CANCELLED'].includes(r.returnstatus),
              ),
          ),
        ),
        required: true,
      })}
      {field('returnreason', 'Lý do hoàn', '', {
        type: 'textarea',
        full: true,
        required: true,
      })}
      {field('returnfacilitycode', 'Kho nhận hoàn', 'HN01', {
        options: facilityOptions(state),
        required: true,
      })}
      {field('returnaddress', 'Địa chỉ nhận lại', '', {
        required: true,
        full: true,
      })}
      {field('returnfee', 'Phí hoàn (₫)', '', {
        type: 'number',
        min: 0,
        help: 'Chỉ nhập nếu khoản phí đã được thống nhất cho dữ liệu demo.',
      })}
      {field('returnfeepayer', 'Bên trả phí hoàn', 'SHOP', {
        options: [
          ['SHOP', 'Shop'],
          ['RECEIVER', 'Người nhận'],
        ],
      })}
    </>
  );
  return { title, fields };
}

function handoverReturn(_context, id) {
  const title = `Bàn giao hàng hoàn ${id}`;
  const payload = {
    returnrequestcode: id,
  };
  const fields = (
    <>
      {field('handoverstatus', 'Kết quả', 'CONFIRMED', {
        options: [
          ['CONFIRMED', 'Đã bàn giao thực tế'],
          ['REJECTED', 'Bị từ chối'],
        ],
      })}
      {field('receivedbyname', 'Tên người nhận', '', {
        required: true,
      })}
      {field('receivedbyphone', 'Số điện thoại người nhận', '')}
      {field('handoverproof', 'Bằng chứng/biên nhận', '', {
        type: 'textarea',
        full: true,
      })}
    </>
  );
  return { title, payload, fields };
}

function createIncident(context) {
  const { state, user } = context;
  const title = 'Báo sự cố';
  const fields = (
    <>
      {field('parcelcode', 'Kiện', '', {
        options: parcelOptions(visibleParcels(state, user)),
        required: true,
      })}
      {field('incidenttype', 'Loại sự cố', '', {
        options: [
          ['Hư hỏng', 'Hư hỏng'],
          ['Mất kiện', 'Mất kiện'],
          ['Sai tuyến', 'Sai tuyến'],
          ['Chậm giao', 'Chậm giao'],
          ['Khác', 'Khác'],
        ],
        required: true,
      })}
      {field('description', 'Mô tả', '', {
        type: 'textarea',
        full: true,
        required: true,
      })}
      {field('blocksflow', 'Chặn luồng vận hành', 'false', {
        options: [
          ['false', 'Không'],
          ['true', 'Có'],
        ],
      })}
    </>
  );
  return { title, fields };
}

function updateIncident(context, id) {
  const { state, user, parcelOf } = context;
  let fields;
  const incident = find(state.incidents, 'incidentcode', id);
  const title = `Xử lý sự cố ${id}`;
  const payload = {
    incidentcode: id,
  };
  fields = field('incidentstatus', 'Trạng thái', incident.incidentstatus, {
    options: incidentTransitions[incident.incidentstatus].map((x) => [x, label(x)]),
    required: true,
  });
  if (['OPEN', 'IN_PROGRESS'].includes(incident.incidentstatus)) {
    const handlers = state.users.filter(
      (u) =>
        u.accountstatus === 'ACTIVE' &&
        ['WAREHOUSE', 'DISPATCH', 'MANAGER'].includes(u.role) &&
        inScope(state, u, parcelOf(incident.parcelcode)),
    );
    fields = (
      <>
        {fields}
        {field('assignedusercode', 'Người xử lý', incident.assignedusercode || '', {
          options: handlers.map((u) => [u.usercode, u.fullname]),
        })}
      </>
    );
  }
  fields = (
    <>
      {fields}
      {field('resolution', 'Kết quả xử lý', incident.resolution || '', {
        type: 'textarea',
        full: true,
      })}
    </>
  );
  if (
    user.role === 'MANAGER' &&
    incident.incidenttype === 'Mất kiện' &&
    incident.incidentstatus === 'IN_PROGRESS'
  ) {
    fields = (
      <>
        {fields}
        {field('confirmlost', 'Xác nhận thất lạc', 'false', {
          options: [
            ['false', 'Chưa xác nhận'],
            ['true', 'Xác nhận mất kiện'],
          ],
        })}
      </>
    );
  }
  return { title, payload, fields };
}

export const deliveryForms = {
  assignDelivery,
  reassignDelivery,
  deliveryResult,
  createReturn,
  handoverReturn,
  createIncident,
  updateIncident,
};
