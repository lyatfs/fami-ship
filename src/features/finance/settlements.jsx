import {
  FluentTable,
  FluentTableHeader,
  FluentTableBody,
  FluentTableRow,
  FluentTableCell,
  AppTableHeaderCell,
} from '../../ui/controls.jsx';
import { text, link, tag, panel, btn, runBtn, renderChildren } from '../../ui/primitives.jsx';
import { settlementTotals, money } from '../../domain/core.js';

export default function SettlementsPage({ context }) {
  const { state, user, table, head, denied, shopName, userName } = context;
  const { id } = context.route;
  const rows = state.settlements.filter((s) =>
    user.role === 'SHOP' ? user.shops.includes(s.shopcode) : true,
  );
  if (id) {
    const s = rows.find((x) => x.settlementcode === id);
    if (!s) return denied();
    const t = settlementTotals(s);
    const actions =
      user.role === 'ACCOUNTANT' && s.settlementstatus === 'DRAFT'
        ? runBtn(
            'Gửi duyệt',
            'submitSettlement',
            {
              settlementcode: id,
            },
            'primary',
            `Gửi đợt đối soát ${id} để Quản lý duyệt?`,
          )
        : user.role === 'MANAGER' && s.settlementstatus === 'PENDING_APPROVAL'
          ? runBtn(
              'Duyệt đối soát',
              'approveSettlement',
              {
                settlementcode: id,
              },
              'primary',
              `Duyệt đợt ${id} với số phải trả Shop ${money(t.amountpayable)}?`,
            )
          : user.role === 'ACCOUNTANT' && s.settlementstatus === 'APPROVED'
            ? runBtn(
                'Ghi nhận đã quyết toán',
                'markSettlementPaid',
                {
                  settlementcode: id,
                },
                'primary',
                `Ghi nhận quyết toán mô phỏng ${money(t.amountpayable)} cho ${id}?`,
              )
            : ['SHOP', 'ACCOUNTANT'].includes(user.role) &&
                ['DRAFT', 'PENDING_APPROVAL', 'APPROVED'].includes(s.settlementstatus)
              ? btn('Báo tranh chấp', 'disputeSettlement', id)
              : '';
    return (
      <>
        {head(
          'Chi tiết đối soát',
          'COD, phí Shop chịu và số tiền ròng theo từng vận đơn.',
          actions,
        )}
        <div className="detail-header">
          <h2 className="mono">{text(id)}</h2>
          {tag(s.settlementstatus)}
        </div>
        <div className="detail-sub">
          <span>{text(shopName(s.shopcode))}</span>
          <span>
            {'Kỳ '}
            {text(s.settlementperiod)}
          </span>
          <span>
            {'Người duyệt: '}
            {text(userName(s.approvedbyusercode))}
          </span>
        </div>
        <div className="section summary-strip">
          {renderChildren(
            [
              ['Tổng COD', t.totalcod],
              ['Khấu trừ', t.feesdeductions],
              ['Phải trả Shop', t.amountpayable],
              ['Shop còn phải trả', t.shopreceivable],
            ].map(([k, v]) => (
              <div key={k} className="summary-item">
                <small>{text(k)}</small>
                <strong>{text(money(v))}</strong>
              </div>
            )),
          )}
        </div>
        <div className="section">
          {panel(
            'Chi tiết vận đơn',
            <div className="table-wrap">
              <FluentTable className="data-table">
                <FluentTableHeader>
                  <FluentTableRow>
                    <AppTableHeaderCell className="cell-code">Vận đơn</AppTableHeaderCell>
                    <AppTableHeaderCell className="cell-number">COD</AppTableHeaderCell>
                    <AppTableHeaderCell className="cell-number">
                      Phí vận chuyển
                    </AppTableHeaderCell>
                    <AppTableHeaderCell className="cell-number">Phí hoàn</AppTableHeaderCell>
                    <AppTableHeaderCell className="cell-number">Khác</AppTableHeaderCell>
                  </FluentTableRow>
                </FluentTableHeader>
                <FluentTableBody>
                  {renderChildren(
                    s.details.map((d, _index2) => (
                      <FluentTableRow key={_index2}>
                        <FluentTableCell className="cell-code" data-label="Vận đơn">
                          {link('shipments', d.shipmentcode)}
                        </FluentTableCell>
                        <FluentTableCell className="cell-number" data-label="COD">
                          {text(money(d.codincludedamount))}
                        </FluentTableCell>
                        <FluentTableCell className="cell-number" data-label="Phí vận chuyển">
                          {text(money(d.shippingfeededuction))}
                        </FluentTableCell>
                        <FluentTableCell className="cell-number" data-label="Phí hoàn">
                          {text(money(d.returnfeededuction))}
                        </FluentTableCell>
                        <FluentTableCell className="cell-number" data-label="Khác">
                          {text(money(d.otherdeduction))}
                        </FluentTableCell>
                      </FluentTableRow>
                    )),
                  )}
                </FluentTableBody>
              </FluentTable>
            </div>,
            '',
          )}
        </div>
        {s.disputereason ? (
          <div className="section notice">
            {'Lý do tranh chấp: '}
            {text(s.disputereason)}
          </div>
        ) : (
          ''
        )}
      </>
    );
  }
  return (
    <>
      {head(
        'Đối soát Shop',
        'Lập đợt, duyệt và ghi nhận quyết toán mô phỏng.',
        user.role === 'ACCOUNTANT'
          ? btn('Tạo đợt đối soát', 'createSettlement', '', 'primary')
          : '',
      )}
      {table(
        rows,
        [
          {
            key: 'settlementcode',
            title: 'Mã đợt',
            render: (s) => link('settlements', s.settlementcode),
          },
          {
            key: 'shopcode',
            title: 'Shop',
            render: (s) => text(shopName(s.shopcode)),
          },
          {
            key: 'settlementperiod',
            title: 'Kỳ',
            render: (s) => text(s.settlementperiod),
          },
          {
            key: 'totalcod',
            title: 'Tổng COD',
            render: (s) => text(money(settlementTotals(s).totalcod)),
          },
          {
            key: 'feesdeductions',
            title: 'Khấu trừ',
            render: (s) => text(money(settlementTotals(s).feesdeductions)),
          },
          {
            key: 'amountpayable',
            title: 'Phải trả Shop',
            render: (s) => text(money(settlementTotals(s).amountpayable)),
          },
          {
            key: 'settlementstatus',
            title: 'Trạng thái',
            render: (s) => tag(s.settlementstatus),
          },
        ],
        {
          status: (s) => s.settlementstatus,
          search: (s) => `${s.settlementcode} ${s.shopcode} ${s.settlementperiod}`,
        },
      )}
    </>
  );
}
