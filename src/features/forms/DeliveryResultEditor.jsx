import { useState } from 'react';
import { AppInput, AppSelect, field } from '../../ui/controls.jsx';

export function DeliveryResultEditor({ balance }) {
  const [result, setResult] = useState('SUCCESS');
  const [amount, setAmount] = useState(String(balance));
  return (
    <>
      <div className="field">
        <label htmlFor="field-deliveryresult">Kết quả</label>
        <AppSelect
          id="field-deliveryresult"
          name="deliveryresult"
          value={result}
          required
          onChange={(event) => {
            const value = event.target.value;
            setResult(value);
            setAmount(value === 'FAILED' ? '0' : String(balance));
          }}
        >
          <option value="SUCCESS">Giao thành công</option>
          <option value="FAILED">Giao thất bại</option>
        </AppSelect>
      </div>
      {field('deliveryproof', 'Bằng chứng giao', '', {
        help: 'Mô tả biên nhận hoặc bằng chứng mô phỏng.',
      })}
      {field('failurereason', 'Lý do thất bại', '', {
        type: 'textarea',
        full: true,
      })}
      <div className="field">
        <label htmlFor="field-amountcollected">Tiền thực thu (₫)</label>
        <AppInput
          id="field-amountcollected"
          name="amountcollected"
          type="number"
          min={0}
          required
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          aria-describedby="delivery-amount-hint"
        />
        <small id="delivery-amount-hint">
          Ghi đúng số tiền đã nhận. Nếu giao thất bại, số này mặc định về 0.
        </small>
      </div>
      {field('collectionmethod', 'Phương thức', 'CASH', {
        options: [
          ['CASH', 'Tiền mặt'],
          ['TRANSFER', 'Chuyển khoản (mô phỏng)'],
        ],
      })}
      {field('note', 'Ghi chú', '', {
        type: 'textarea',
        full: true,
      })}
    </>
  );
}
