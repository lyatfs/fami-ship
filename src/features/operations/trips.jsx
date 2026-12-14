import {
  FluentTable,
  FluentTableHeader,
  FluentTableBody,
  FluentTableRow,
  FluentTableCell,
  AppTableHeaderCell,
} from '../../ui/controls.jsx';
import {
  text,
  find,
  link,
  tag,
  infoGrid,
  panel,
  empty,
  btn,
  runBtn,
  copy,
  renderChildren,
} from '../../ui/primitives.jsx';
import { date, label } from '../../domain/core.js';

export default function TripsPage({ context }) {
  const { state, user, table, head, denied, facilityName, parcelOf } = context;
  const { id } = context.route;
  const rows = state.trips.filter((t) => {
    const r = find(state.routes, 'routecode', t.routecode);
    return (
      user.role === 'MANAGER' ||
      user.facilities.includes(r?.sourcefacilitycode) ||
      user.facilities.includes(r?.destinationfacilitycode)
    );
  });
  if (id) {
    const t = rows.find((x) => x.tripcode === id);
    if (!t) return denied();
    const r = find(state.routes, 'routecode', t.routecode);
    const actions =
      user.role === 'DISPATCH' && ['PLANNED', 'READY'].includes(t.tripstatus)
        ? btn('Gán kiện', 'addTripParcel', id, 'primary')
        : '';
    return (
      <>
        {head(
          'Chi tiết chuyến',
          'Xếp kiện, xuất kho, xác nhận đến và nhận từng kiện.',
          actions,
        )}
        <div className="detail-header">
          <h2 className="mono">{text(id)}</h2>
          {tag(t.tripstatus)}
        </div>
        <div className="section cols-2">
          {panel(
            'Tuyến và phương tiện',
            infoGrid([
              ['Tuyến', text(t.routecode)],
              ['Kho đi', text(facilityName(r.sourcefacilitycode))],
              ['Kho đến', text(facilityName(r.destinationfacilitycode))],
              ['Phương tiện', text(t.vehiclecode)],
              ['Dự kiến đi', text(date(t.scheduleddeparture))],
              ['Dự kiến đến', text(date(t.scheduledarrival))],
              ['Thực tế đi', text(date(t.actualdeparture))],
              ['Thực tế đến', text(date(t.actualarrival))],
            ]),
          )}
          {panel(
            'Điều hành chuyến',
            <div className="stack">
              <div className="hint">
                Chỉ kho đến xác nhận nhận thực tế mới cập nhật trạng thái kiện tại kho đích.
              </div>
              <div className="inline-actions">
                {t.tripstatus === 'READY' && user.facilities.includes(r.sourcefacilitycode)
                  ? runBtn(
                      'Xác nhận xuất kho',
                      'tripDepart',
                      {
                        tripcode: id,
                      },
                      'primary',
                      `Xuất chuyến ${id} với ${t.parcels.length} kiện đã xếp?`,
                    )
                  : ''}
                {t.tripstatus === 'DEPARTED' &&
                user.facilities.includes(r.destinationfacilitycode)
                  ? runBtn(
                      'Xác nhận chuyến đến',
                      'tripArrive',
                      {
                        tripcode: id,
                      },
                      'primary',
                      `Xác nhận chuyến ${id} đã đến ${facilityName(r.destinationfacilitycode)}?`,
                    )
                  : ''}
              </div>
            </div>,
          )}
        </div>
        <div className="section">
          {panel(
            'Kiện trong chuyến',
            t.parcels.length ? (
              <div className="table-wrap">
                <FluentTable className="data-table">
                  <FluentTableHeader>
                    <FluentTableRow>
                      <AppTableHeaderCell className="cell-code">Mã kiện</AppTableHeaderCell>
                      <AppTableHeaderCell className="cell-code">Vận đơn</AppTableHeaderCell>
                      <AppTableHeaderCell className="cell-status">
                        Trạng thái xếp/dỡ
                      </AppTableHeaderCell>
                      <AppTableHeaderCell className="cell-date">Thời điểm</AppTableHeaderCell>
                      <AppTableHeaderCell className="cell-actions">Thao tác</AppTableHeaderCell>
                    </FluentTableRow>
                  </FluentTableHeader>
                  <FluentTableBody>
                    {renderChildren(
                      t.parcels.map((tp, _index4) => {
                        const p = parcelOf(tp.parcelcode);
                        return (
                          <FluentTableRow key={_index4}>
                            <FluentTableCell className="cell-code" data-label="Mã kiện">
                              {copy(tp.parcelcode)}
                            </FluentTableCell>
                            <FluentTableCell className="cell-code" data-label="Vận đơn">
                              {link('shipments', p.shipmentcode)}
                            </FluentTableCell>
                            <FluentTableCell
                              className="cell-status"
                              data-label="Trạng thái xếp/dỡ"
                            >
                              {tag(tp.parceltripstatus)}
                            </FluentTableCell>
                            <FluentTableCell className="cell-date" data-label="Thời điểm">
                              {text(date(tp.unloadingtime || tp.loadingtime))}
                            </FluentTableCell>
                            <FluentTableCell className="cell-actions" data-label="Thao tác">
                              {tp.parceltripstatus === 'ASSIGNED' &&
                              user.role === 'WAREHOUSE' &&
                              user.facilities.includes(r.sourcefacilitycode)
                                ? runBtn(
                                    'Xác nhận xếp',
                                    'tripLoad',
                                    {
                                      tripcode: id,
                                      parcelcode: tp.parcelcode,
                                    },
                                    'small',
                                    `Xác nhận đã xếp kiện ${tp.parcelcode} lên chuyến ${id}?`,
                                  )
                                : ''}
                              {t.tripstatus === 'ARRIVED' &&
                              tp.parceltripstatus !== 'UNLOADED' &&
                              user.role === 'WAREHOUSE' &&
                              user.facilities.includes(r.destinationfacilitycode)
                                ? runBtn(
                                    'Nhận kiện',
                                    'tripReceive',
                                    {
                                      tripcode: id,
                                      parcelcode: tp.parcelcode,
                                    },
                                    'small primary',
                                    `Kho ${facilityName(r.destinationfacilitycode)} đã kiểm đếm và nhận kiện ${tp.parcelcode}?`,
                                  )
                                : ''}
                            </FluentTableCell>
                          </FluentTableRow>
                        );
                      }),
                    )}
                  </FluentTableBody>
                </FluentTable>
              </div>
            ) : (
              empty('Chưa gán kiện', 'Điều phối cần gán kiện trước khi xuất chuyến.')
            ),
            '',
          )}
        </div>
      </>
    );
  }
  return (
    <>
      {head(
        'Chuyến vận tải',
        'Theo dõi tuyến, phương tiện, kiện được xếp và xác nhận xuất/đến.',
        user.role === 'DISPATCH' ? btn('Tạo chuyến', 'createTrip', '', 'primary') : '',
      )}
      {table(
        rows,
        [
          {
            key: 'tripcode',
            title: 'Mã chuyến',
            render: (t) => link('trips', t.tripcode),
          },
          {
            key: 'routecode',
            title: 'Tuyến',
            render: (t) => text(t.routecode),
          },
          {
            key: 'vehiclecode',
            title: 'Xe',
            render: (t) => text(t.vehiclecode),
          },
          {
            key: 'scheduleddeparture',
            title: 'Dự kiến đi',
            render: (t) => text(date(t.scheduleddeparture)),
          },
          {
            key: 'count',
            title: 'Số kiện',
            render: (t) => String(t.parcels.length),
          },
          {
            key: 'tripstatus',
            title: 'Trạng thái',
            render: (t) => tag(t.tripstatus),
          },
        ],
        {
          status: (t) => t.tripstatus,
          search: (t) => `${t.tripcode} ${t.routecode} ${t.vehiclecode}`,
          dateValue: (t) => t.scheduleddeparture,
        },
      )}
    </>
  );
}
