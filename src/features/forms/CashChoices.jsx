import { useState } from 'react';
import { money } from '../../domain/core.js';
import { ChoiceButton } from '../../ui/selectionControls.jsx';

export function CashChoices({ items }) {
  const [selected, setSelected] = useState(() => new Set());
  const [query, setQuery] = useState('');
  const search = query.trim().toLowerCase();
  const picked = items.filter(({ codtransactioncode }) => selected.has(codtransactioncode));
  const found = items.filter(
    ({ shipmentcode, codtransactioncode }) =>
      !search ||
      shipmentcode.toLowerCase().includes(search) ||
      codtransactioncode.toLowerCase().includes(search),
  );
  const amount = picked.reduce((total, item) => total + item.balance, 0);

  function toggle(code) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  }

  return (
    <fieldset className="cash-choices">
      <legend>Giao dịch COD còn phải nộp</legend>
      {picked.map(({ codtransactioncode }) => (
        <input
          key={codtransactioncode}
          type="hidden"
          name="codtransactioncodes"
          value={codtransactioncode}
        />
      ))}
      {items.length > 0 && (
        <div className="cash-choices-bar">
          <input
            type="search"
            aria-label="Tìm giao dịch COD"
            placeholder="Mã COD hoặc vận đơn"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <span role="status">
            {picked.length} đã chọn <strong>{money(amount)}</strong>
          </span>
        </div>
      )}
      <div className="cash-choice-list">
        {found.map(({ codtransactioncode, shipmentcode, balance }) => (
          <ChoiceButton
            key={codtransactioncode}
            selected={selected.has(codtransactioncode)}
            onClick={() => toggle(codtransactioncode)}
          >
            <span className="cash-choice-reference">
              <strong>{codtransactioncode}</strong>
              <small>{shipmentcode}</small>
            </span>
            <span className="cash-choice-balance">{money(balance)}</span>
          </ChoiceButton>
        ))}
        {found.length === 0 && (
          <p>
            {items.length
              ? 'Không tìm thấy giao dịch phù hợp.'
              : 'Không có giao dịch còn phải nộp.'}
          </p>
        )}
      </div>
    </fieldset>
  );
}
