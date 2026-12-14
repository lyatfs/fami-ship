import { text, link, tag, btn, copy } from '../../ui/primitives.jsx';
import { visibleParcels } from '../../domain/core.js';

export default function InventoryPage({ context }) {
  const { state, user, table, head, facilityName } = context;
  const rows = visibleParcels(state, user).filter((p) =>
    [
      'AT_SOURCE_FACILITY',
      'AT_TRANSIT_FACILITY',
      'AT_DESTINATION',
      'RETURN_APPROVED',
      'AT_RETURN_FACILITY',
    ].includes(p.parcelstatus),
  );
  return (
    <>
      {head(
        'Tồn kho & phân loại',
        'Kiện đã được kho xác nhận nhận thực tế, theo kho hiện tại và kho đích.',
      )}
      {table(
        rows,
        [
          {
            key: 'parcelcode',
            title: 'Mã kiện',
            render: (p) => copy(p.parcelcode),
          },
          {
            key: 'shipmentcode',
            title: 'Vận đơn',
            render: (p) => link('shipments', p.shipmentcode),
          },
          {
            key: 'currentfacilitycode',
            title: 'Kho hiện tại',
            render: (p) => text(facilityName(p.currentfacilitycode)),
          },
          {
            key: 'finalfacilitycode',
            title: 'Kho đích',
            render: (p) => text(facilityName(p.finalfacilitycode)),
          },
          {
            key: 'parcelcondition',
            title: 'Tình trạng',
            render: (p) => tag(p.parcelcondition),
          },
          {
            key: 'parcelstatus',
            title: 'Trạng thái',
            render: (p) => tag(p.parcelstatus),
          },
          {
            key: 'action',
            title: 'Thao tác',
            render: (p) =>
              ['WAREHOUSE', 'DISPATCH'].includes(user.role) &&
              ['AT_SOURCE_FACILITY', 'AT_TRANSIT_FACILITY', 'AT_DESTINATION'].includes(
                p.parcelstatus,
              )
                ? btn('Phân loại', 'sortParcel', p.parcelcode, 'small')
                : '',
          },
        ],
        {
          status: (p) => p.parcelstatus,
          search: (p) =>
            `${p.parcelcode} ${p.shipmentcode} ${p.currentfacilitycode} ${p.finalfacilitycode}`,
        },
      )}
    </>
  );
}
