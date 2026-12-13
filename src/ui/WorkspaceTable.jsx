import { RecordInspector } from './RecordInspector.jsx';
import { SwitchButton } from './selectionControls.jsx';
import { useLayoutEffect } from 'react';
import {
  AppButton,
  AppInput,
  AppSelect,
  AppTableHeaderCell,
  FluentTable,
  FluentTableHeader,
  FluentTableBody,
  FluentTableRow,
  FluentTableCell,
} from './controls.jsx';
import { empty, icon, options } from './primitives.jsx';
import { label } from '../domain/core.js';

import { allRows, columnClass, filterRows, getViews, pageSize } from './tableModel.js';

function QuickViews({ views, savedViews, ui, rows }) {
  return (
    <div className="list-tabs" aria-label="Lọc nhanh danh sách">
      {views.map(({ id, title, match }) => {
        const active = ui.view === id && !ui.savedView;
        return (
          <button
            key={id}
            className={active ? 'list-tab active' : 'list-tab'}
            type="button"
            data-view={id}
            aria-pressed={active}
          >
            {title}
            <span>{rows.filter(match).length}</span>
          </button>
        );
      })}
      {savedViews.map(({ name }) => {
        const active = ui.savedView === name;
        return (
          <button
            key={`saved:${name}`}
            className={active ? 'list-tab active' : 'list-tab'}
            type="button"
            data-saved-view={name}
            aria-pressed={active}
          >
            {name}
          </button>
        );
      })}
    </div>
  );
}

function ListFilters({ ui, statuses }) {
  return (
    <form id="record-filters" className="record-search-controls" data-filter="">
      <label className="list-search">
        {icon('search')}
        <AppInput
          name="query"
          aria-label="Tìm trong danh sách"
          placeholder="Tìm mã, tên, số điện thoại…"
          defaultValue={ui.query}
        />
      </label>
      {statuses.length > 0 && (
        <AppSelect name="status" aria-label="Lọc trạng thái" defaultValue={ui.status}>
          <option value="">Trạng thái</option>
          {options(statuses)}
        </AppSelect>
      )}
      <SwitchButton checked={ui.advanced} data-more-filters="" aria-controls="record-inspector">
        Bộ lọc khác
      </SwitchButton>
      <AppButton className="btn primary" type="submit">
        Áp dụng
      </AppButton>
    </form>
  );
}

function ListTools({ total, ui, selection }) {
  const hasFilter = Boolean(ui.query || ui.status || ui.from || ui.to || ui.view);
  return (
    <div className="list-tools">
      <span className="list-count">
        <strong>{total}</strong> bản ghi{hasFilter && ' phù hợp'}
      </span>
      <div className="inline-actions">
        {hasFilter && (
          <AppButton className="btn link" data-clear-filters="">
            Bỏ bộ lọc
          </AppButton>
        )}
        {ui.savedView && (
          <AppButton className="btn link" data-delete-view="">
            Xóa bộ lọc đã lưu
          </AppButton>
        )}
        <AppButton className="btn ghost" data-save-view="">
          Lưu bộ lọc
        </AppButton>
        <AppButton
          className="btn ghost"
          onClick={selection.togglePage}
          aria-pressed={selection.pageSelected}
          disabled={!total}
        >
          Chọn trang
        </AppButton>
        <AppButton className="btn ghost" data-clear-selection="" disabled={!selection.count}>
          Bỏ chọn
        </AppButton>
        <AppButton
          className="btn"
          data-export={selection.count ? 'selected' : ''}
          disabled={!total}
          title={selection.count ? `Xuất ${selection.count} dòng đã chọn` : undefined}
          aria-label={
            selection.count ? `Xuất CSV (${selection.count} dòng đã chọn)` : undefined
          }
        >
          {icon('download')}Xuất CSV
        </AppButton>
      </div>
    </div>
  );
}

function Records({ records, columns, idKey, selected, sort, dir, toggleRow }) {
  return (
    <div className="table-wrap">
      <FluentTable className="data-table selectable-table">
        <FluentTableHeader>
          <FluentTableRow>
            {columns.map(({ key, title }) => {
              const direction = dir === 1 ? 'ascending' : 'descending';
              const sorted = sort === key;
              return (
                <AppTableHeaderCell
                  key={key}
                  className={columnClass(key)}
                  scope="col"
                  aria-sort={sorted ? direction : undefined}
                >
                  <button type="button" data-sort={key}>
                    {title}
                    {sorted && <span aria-hidden="true">{dir === 1 ? ' ↑' : ' ↓'}</span>}
                  </button>
                </AppTableHeaderCell>
              );
            })}
          </FluentTableRow>
        </FluentTableHeader>
        <FluentTableBody>
          {records.map((row) => {
            const id = String(row[idKey]);
            const checked = selected.has(id);
            return (
              <FluentTableRow
                key={id}
                className={checked ? 'selected' : undefined}
                onClick={(event) => {
                  if (!(event.target instanceof Element)) return;
                  if (
                    event.target.closest('a, button, input, select, textarea, label, summary')
                  )
                    return;
                  if (window.getSelection()?.toString()) return;
                  toggleRow(id);
                }}
              >
                {columns.map(({ key, render }) => (
                  <FluentTableCell key={key} className={columnClass(key)}>
                    {key === idKey && (
                      <button
                        type="button"
                        className="row-pick"
                        aria-label={`Chọn dòng ${id}`}
                        aria-pressed={checked}
                        onClick={() => toggleRow(id)}
                      >
                        {checked ? 'Bỏ chọn' : 'Chọn dòng'}
                      </button>
                    )}
                    {render ? render(row) : String(row[key] ?? '—')}
                  </FluentTableCell>
                ))}
              </FluentTableRow>
            );
          })}
        </FluentTableBody>
      </FluentTable>
    </div>
  );
}

function Pagination({ page, pages, total }) {
  const first = (page - 1) * pageSize + 1;
  const last = Math.min(page * pageSize, total);
  return (
    <div className="table-foot">
      <span>{total ? `${first}–${last} trên ${total} kết quả` : '0 kết quả'}</span>
      <div className="inline-actions">
        <span>
          Trang {page}/{pages}
        </span>
        <AppButton className="btn small" data-page="prev" disabled={page <= 1}>
          Trước
        </AppButton>
        <AppButton className="btn small" data-page="next" disabled={page >= pages}>
          Sau
        </AppButton>
      </div>
    </div>
  );
}

export function WorkspaceTable({
  rows,
  cols,
  config = {},
  ui,
  state,
  route,
  prefs,
  registerTable,
  selectRows,
}) {
  const {
    status = () => '',
    search = (row) => Object.values(row).join(' '),
    dateValue = () => '',
    emptyText = 'Thử thay đổi từ khóa hoặc bỏ bớt điều kiện lọc.',
  } = config;
  const statuses = [...new Set(rows.map(status).filter(Boolean))].map((value) => [
    value,
    label(value),
  ]);
  const views = getViews(route.page, statuses, status, state.parcels);
  const activeView = views.find(({ id }) => id === ui.view) ?? allRows;
  const filtered = filterRows(rows, activeView, ui, { status, search, dateValue });
  const visibleColumns = cols.filter(
    ({ key }, index) => index === 0 || !prefs.hidden.includes(key),
  );

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const page = Math.min(ui.pageNo, pages);
  const pageRows = filtered.slice((page - 1) * pageSize, page * pageSize);
  const idKey = cols[0].key;
  const selected = new Set(
    filtered.map((row) => String(row[idKey])).filter((id) => ui.selected.has(id)),
  );

  const pageSelected =
    pageRows.length > 0 && pageRows.every((row) => selected.has(String(row[idKey])));
  const selection = {
    count: selected.size,
    pageSelected,
    togglePage: () =>
      selectRows(
        pageRows.map((row) => String(row[idKey])),
        !pageSelected,
      ),
  };
  const filtersVersion = JSON.stringify([ui.query, ui.status, ui.from, ui.to]);

  useLayoutEffect(() => {
    registerTable({
      rows: filtered,
      cols: visibleColumns,
      idKey,
      pageRows,
      selected,
      pageNo: page,
    });
  });

  return (
    <div className="list-panel">
      <QuickViews views={views} savedViews={prefs.views} ui={ui} rows={rows} />
      <ListFilters key={filtersVersion} ui={ui} statuses={statuses} />
      <div className="records-workspace" data-inspector={ui.advanced}>
        <RecordInspector key={filtersVersion} ui={ui} columns={cols} hidden={prefs.hidden} />
        <div className="records-content">
          <ListTools total={filtered.length} ui={ui} selection={selection} />
          {pageRows.length ? (
            <Records
              records={pageRows}
              columns={visibleColumns}
              idKey={idKey}
              selected={selected}
              sort={ui.sort}
              dir={ui.dir}
              toggleRow={(id) => selectRows([id])}
            />
          ) : (
            empty('Không tìm thấy bản ghi', emptyText)
          )}
          <Pagination page={page} pages={pages} total={filtered.length} />
        </div>
      </div>
    </div>
  );
}
