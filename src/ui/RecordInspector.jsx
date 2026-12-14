import { AppInput } from './controls.jsx';
import { ChoiceButton } from './selectionControls.jsx';

export function RecordInspector({ ui, columns, hidden }) {
  return (
    <aside className="record-inspector" id="record-inspector" hidden={!ui.advanced}>
      <section>
        <h2>Khoảng ngày</h2>
        <div className="inspector-fields">
          <label>
            Từ ngày
            <AppInput type="date" name="from" defaultValue={ui.from} form="record-filters" />
          </label>
          <label>
            Đến ngày
            <AppInput type="date" name="to" defaultValue={ui.to} form="record-filters" />
          </label>
        </div>
      </section>
      <section>
        <h2>Cột hiển thị</h2>
        <div className="inspector-columns" role="group" aria-label="Cột hiển thị">
          {columns.map(({ key, title }, index) => (
            <ChoiceButton
              key={key}
              selected={index === 0 || !hidden.includes(key)}
              disabled={index === 0}
              data-column={key}
            >
              <span>{title}</span>
            </ChoiceButton>
          ))}
        </div>
      </section>
    </aside>
  );
}
