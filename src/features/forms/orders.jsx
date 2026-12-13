import { field } from '../../ui/controls.jsx';
import { section, facilityOptions } from './fields.jsx';

function createShipment(context) {
  const { user, shopName } = context;
  const title = 'Tạo vận đơn';
  const fields = (
    <>
      {section('Người gửi & nguồn đơn')}
      {field('ordersource', 'Nguồn đơn', 'DEMO', {
        help: 'Nguồn mô phỏng; không kết nối sàn thật.',
      })}
      {field('externalordercode', 'Mã đơn ngoài', '')}
      {field('sendername', 'Tên người gửi', `Đại diện ${shopName(user.shops[0])}`, {
        required: true,
      })}
      {field('senderphone', 'Số điện thoại người gửi', '0000000000', {
        required: true,
      })}
      {field('senderprovincecode', 'Tỉnh gửi', 'HN', {
        required: true,
      })}
      {field('senderdistrictcode', 'Quận/huyện gửi', 'BD', {
        required: true,
      })}
      {field('senderaddress', 'Địa chỉ người gửi', 'Địa chỉ mẫu, Ba Đình, Hà Nội', {
        required: true,
        full: true,
      })}
      {section('Người nhận')}
      {field('receivername', 'Tên người nhận', '', {
        required: true,
      })}
      {field('receiverphone', 'Số điện thoại người nhận', '', {
        required: true,
      })}
      {field('receiverprovincecode', 'Tỉnh nhận', 'HCM', {
        required: true,
      })}
      {field('receiverdistrictcode', 'Quận/huyện nhận', 'Q1', {
        required: true,
      })}
      {field('receiveraddress', 'Địa chỉ người nhận', '', {
        required: true,
        full: true,
      })}
      {section('Vận chuyển & COD')}
      {field('pickupaddress', 'Địa chỉ lấy hàng', 'Địa chỉ mẫu, Ba Đình, Hà Nội', {
        required: true,
        full: true,
      })}
      {field('deliveryaddress', 'Địa chỉ giao hàng', '', {
        required: true,
        full: true,
      })}
      {field('shippingfeepayer', 'Bên trả phí', 'SHOP', {
        options: [
          ['SHOP', 'Shop'],
          ['RECEIVER', 'Người nhận'],
        ],
      })}
      {field('codamount', 'COD (₫)', '0', {
        type: 'number',
        min: 0,
        required: true,
      })}
      {field('declaredvalue', 'Giá trị khai báo (₫)', '0', {
        type: 'number',
        min: 0,
        required: true,
      })}
      {section('Kiện hàng')}
      {field('parceldescription', 'Mô tả kiện', '', {
        required: true,
        full: true,
      })}
      {field('weight', 'Khối lượng (kg)', '1', {
        type: 'number',
        min: 0.01,
        step: '0.01',
        required: true,
      })}
      {field('length', 'Dài (cm)', '20', {
        type: 'number',
        min: 1,
        required: true,
      })}
      {field('width', 'Rộng (cm)', '20', {
        type: 'number',
        min: 1,
        required: true,
      })}
      {field('height', 'Cao (cm)', '20', {
        type: 'number',
        min: 1,
        required: true,
      })}
      <div className="field full">
        <div className="notice">
          Danh mục dịch vụ và công thức phí chưa được nhóm chốt; phí dự kiến chưa tính.
        </div>
      </div>
    </>
  );
  return { title, fields };
}

function editShipment(context, id) {
  const { shipmentOf } = context;
  const s = shipmentOf(id);
  const title = `Sửa vận đơn ${id}`;
  const payload = {
    shipmentcode: id,
  };
  const fields = (
    <>
      <div className="field full">
        <div className="hint">
          Bản demo chỉ cho sửa thông tin người nhận khi mọi kiện vẫn ở trạng thái mới tạo.
        </div>
      </div>
      {field('receivername', 'Tên người nhận', s.receivername, {
        required: true,
      })}
      {field('receiverphone', 'Điện thoại người nhận', s.receiverphone, {
        required: true,
      })}
      {field('receiveraddress', 'Địa chỉ người nhận', s.receiveraddress, {
        required: true,
        full: true,
      })}
      {field('deliveryaddress', 'Địa chỉ giao', s.deliveryaddress, {
        required: true,
        full: true,
      })}
    </>
  );
  return { title, payload, fields };
}

function createPickup(context, id) {
  const { state } = context;
  let fields;
  const title = 'Phân công lấy hàng';
  const payload = id
    ? {
        shipmentcode: id,
      }
    : {};
  if (!id)
    fields = (
      <>
        {fields}
        {field('shipmentcode', 'Vận đơn', '', {
          options: state.shipments
            .filter(
              (s) =>
                state.parcels
                  .filter((p) => p.shipmentcode === s.shipmentcode)
                  .every((p) => ['CREATED', 'PICKUP_ASSIGNED'].includes(p.parcelstatus)) &&
                !state.pickupTasks.some(
                  (t) =>
                    t.shipmentcode === s.shipmentcode &&
                    !['FAILED', 'CANCELLED'].includes(t.taskstatus),
                ),
            )
            .map((s) => [s.shipmentcode, s.shipmentcode]),
          required: true,
        })}
      </>
    );
  fields = (
    <>
      {fields}
      {field('sourcefacilitycode', 'Kho nguồn', 'HN01', {
        options: facilityOptions(state),
        required: true,
      })}
      {field('assignedusercode', 'Nhân viên lấy', 'U003', {
        options: state.users
          .filter((x) => x.role === 'PICKUP')
          .map((x) => [x.usercode, x.fullname]),
        required: true,
      })}
      {field('scheduledpickuptime', 'Thời gian dự kiến', '', {
        type: 'datetime-local',
      })}
    </>
  );
  return { title, payload, fields };
}

function pickupResult(_context, id) {
  const title = `Kết quả lấy hàng ${id}`;
  const payload = {
    pickuptaskcode: id,
  };
  const fields = (
    <>
      {field('pickupresult', 'Kết quả', 'SUCCESS', {
        options: [
          ['SUCCESS', 'Lấy thành công'],
          ['FAILED', 'Không lấy được'],
        ],
        required: true,
      })}
      {field('note', 'Ghi chú/lý do', '', {
        type: 'textarea',
        full: true,
        help: 'Nếu thất bại, ghi rõ không gặp người gửi, bị từ chối hoặc lý do khác.',
      })}
    </>
  );
  return { title, payload, fields };
}

export const ordersForms = { createShipment, editShipment, createPickup, pickupResult };
