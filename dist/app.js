import { dashboardData } from './dashboard.js';
import { mountShipmentPet } from './shipment-pet.js';
import { attachShipmentDraft, submitShipment } from './shipment-draft.js';
import { serializeCSV } from './csv.js';
import { ROLE_NAMES } from './data.js';
import { PAGE_ACCESS, canView, visibleShipments, visibleParcels, visibleByParcel, inScope, shipmentStatus, settlementTotals, blockingIncident, money, date, label } from './core.js';
import { financialRequest, fetchOperations, apiRequest, authToken, clearAuthToken, selectRole, loginAccount, logoutAccount } from './api.js';

const blankState = () => ({ version: 2, users: [], shops: [], facilities: [], serviceAreas: [], routes: [], vehicles: [], shipments: [], parcels: [], tracking: [], pickupTasks: [], pickupTaskParcels: [], receipts: [], trips: [], tripParcels: [], deliveryTasks: [], deliveryAttempts: [], returns: [], returnHandovers: [], incidents: [], codTransactions: [], cashHandovers: [], settlements: [], rolePermissions: {}, audit: [] });
let state = blankState();
let user = null;
let shipmentPet, applyCurrentDraft;
let workspaceError = '';
let dashboard = null, summary = null, operationsReady = false, readVersion = 0;
let reportFilters = { from:'', to:'' };
let saving = false;
let accountUsers = [];
let accountRoles = [];
let accountError = '';
let ui = { query: '', status: '', from: '', to: '', view: '', savedView: '', advanced: false, selected: new Set(), pageNo: 1, sort: '', dir: 1, publicResult: null, toastTimer: null };
let dashboardFilters = {from:'',to:'',shop:'',facility:'',status:''};
let dashboardExpanded = false;
let dashboardUpdated = new Date();
let tableContext = null;
let exportURL = null;
const app = document.querySelector('#app');
const dialog = document.querySelector('#modal');

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const attr = esc;
const find = (rows, key, value) => rows.find(x => x[key] === value);
const shopName = c => find(state.shops, 'shopcode', c)?.shopname || c || '—';
const facilityName = c => find(state.facilities, 'facilitycode', c)?.facilityname || c || '—';
const userName = c => find(accountUsers, 'usercode', c)?.fullname || find(state.users, 'usercode', c)?.fullname || c || '—';
const parcelOf = c => find(state.parcels, 'parcelcode', c);
const shipmentOf = c => find(state.shipments, 'shipmentcode', c);
const role = r => ROLE_NAMES[r] || r;
const fmt = v => esc(v || '—');
const icons = {
  overview:'<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>',
  shipments:'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  pickups:'<path d="M3 7h11v10H3zM14 10h4l3 3v4h-7z"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
  warehouse:'<path d="M3 9 12 4l9 5v11H3zM3 9h18M8 13h8v7H8z"/>',
  inventory:'<path d="m3 7 9-4 9 4-9 4-9-4ZM3 7v10l9 4 9-4V7M12 11v10"/>',
  trips:'<path d="M3 6h12v11H3zM15 10h4l2 3v4h-6z"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
  deliveries:'<path d="M12 21s7-5.5 7-12a7 7 0 1 0-14 0c0 6.5 7 12 7 12Z"/><circle cx="12" cy="9" r="2.5"/>',
  returns:'<path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-2"/>',
  incidents:'<path d="m12 3 10 18H2L12 3Z"/><path d="M12 9v5M12 18h.01"/>',
  cod:'<rect x="2" y="5" width="20" height="14" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M5 9h2M17 15h2"/>',
  cash:'<rect x="2" y="6" width="20" height="14" rx="2"/><path d="M6 6V4h14M6 13h4"/>',
  settlements:'<path d="M5 3h14v18l-3-2-4 2-4-2-3 2V3Z"/><path d="M8 8h8M8 12h8"/>',
  reports:'<path d="M4 20V10M10 20V4M16 20v-8M22 20v-5M2 20h21"/>',
  users:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M17 8h4M19 6v4"/>',
  permissions:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 15v2"/>',
  scopes:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"/>',
  tracking:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 2"/>',
  search:'<circle cx="11" cy="11" r="7"/><path d="m16 16 5 5"/>',
  plus:'<path d="M12 4v16M4 12h16"/>',
  chevron:'<path d="m9 18 6-6-6-6"/>',
  menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
  logout:'<path d="M10 17l5-5-5-5M15 12H3M13 3h7a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1h-7"/>',
  copy:'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
  close:'<path d="M5 5l14 14M19 5 5 19"/>',
  filter:'<path d="M4 6h16M7 12h10M10 18h4"/>',
  download:'<path d="M12 3v12m-4-4 4 4 4-4M4 17v4h16v-4"/>',
  columns:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M15 4v16"/>',
  help:'<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 1 1 5 2c-1 1-2 1-2 3M12 18h.01"/>',
};
const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true">${icons[name] || icons.shipments}</svg>`;
const link = (page,id,text) => `<a class="row-link mono" href="#${page}/${encodeURIComponent(id)}">${esc(text || id)}</a>`;
const tag = code => { const c=String(code||''); const tone=['FAILED','DELIVERY_FAILED','REJECTED','CANCELLED','LOST','NOT_COLLECTED','INACTIVE'].includes(c)?'red':['DAMAGED','MISSING','EXTRA','WRONG_CODE','WRONG_FACILITY','DISCREPANCY','PENDING','PENDING_REVIEW','REQUESTED','SUBMITTED','PARTIALLY_COLLECTED','PARTIALLY_DELIVERED','PARTIALLY_RETURNED'].includes(c)?'amber':c==='DISPUTED'?'purple':['DELIVERED','RETURNED','COMPLETED','PAID','CONFIRMED','COLLECTED','MATCHED','RESOLVED','ACTIVE','SUCCESS','APPROVED'].includes(c)?'green':['IN_TRANSIT','RETURN_IN_TRANSIT','DEPARTED','OUT_FOR_DELIVERY','IN_PROGRESS','AT_DESTINATION','AT_TRANSIT_FACILITY'].includes(c)?'blue':'';return `<span class="tag ${tone}">${esc(label(c))}</span>`;};
const inf = (name,value) => `<div class="info"><dt>${esc(name)}</dt><dd>${value ?? '—'}</dd></div>`;
const infoGrid = items => `<dl class="info-grid">${items.map(([k,v])=>inf(k,v)).join('')}</dl>`;
const panel = (title,body,extra='') => `<section class="panel"><div class="panel-head"><h2>${esc(title)}</h2>${extra}</div><div class="panel-body">${body}</div></section>`;
const empty = (title='Chưa có dữ liệu',body='Không có bản ghi phù hợp với bộ lọc hiện tại.') => `<div class="empty">${icon('shipments')}<strong>${esc(title)}</strong><span>${esc(body)}</span></div>`;
const btn = (text,modal,id='',kind='') => `<button type="button" class="btn ${kind}" data-modal="${attr(modal)}" data-id="${attr(id)}">${esc(text)}</button>`;
const runBtn = (text,action,payload={},kind='',confirm='') => `<button type="button" class="btn ${kind}" data-run="${attr(action)}" data-payload="${attr(JSON.stringify(payload))}" data-confirm="${attr(confirm)}">${esc(text)}</button>`;
const copy = code => `<button type="button" class="code-copy" data-copy="${attr(code)}" title="Sao chép mã ${attr(code)}">${esc(code)} ${icon('copy')}</button>`;
const key = () => { const bits = decodeURIComponent(location.hash.slice(1)).split('/'); return { page: bits[0] || 'overview', id: bits[1] || '' }; };
const PAGE_TITLES={overview:'Dashboard vận hành',shipments:'Danh sách vận đơn',pickups:'Nhiệm vụ lấy hàng',warehouse:'Tiếp nhận hàng',inventory:'Tồn kho & phân loại',trips:'Chuyến vận tải',deliveries:'Quản lý giao hàng',returns:'Quản lý hoàn hàng',incidents:'Sự cố vận hành',cod:'Giao dịch COD',cash:'Nộp tiền',settlements:'Đối soát Shop',reports:'Báo cáo',users:'Tài khoản nhân viên',permissions:'Vai trò & quyền',scopes:'Phạm vi dữ liệu'};
const head = (title,desc='',actions='') => `<nav class="crumb" aria-label="Đường dẫn"><a href="#overview">FAMI Ship</a><span>/</span>${key().id?`<a href="#${key().page}">${esc(PAGE_TITLES[key().page]||title)}</a><span>/</span>`:''}<span>${esc(title)}</span></nav><div class="page-head"><div><h1>${esc(title)}</h1><p>${esc(desc)}</p></div><div class="head-actions">${actions}</div></div>`;
const options = (rows,selected='') => rows.map(([v,t]) => `<option value="${attr(v)}" ${String(v)===String(selected)?'selected':''}>${esc(t)}</option>`).join('');
const statusChoices = rows => [...new Set(rows.map(x => x).filter(Boolean))].map(x => [x,label(x)]);

function listPrefs() {
  try { return JSON.parse(localStorage.getItem(`fami-ship-list:${user.usercode}:${key().page}`)) || { views: [], hidden: [] }; }
  catch { return { views: [], hidden: [] }; }
}
function saveListPrefs(prefs) { localStorage.setItem(`fami-ship-list:${user.usercode}:${key().page}`,JSON.stringify(prefs)); }
function clearList() { Object.assign(ui,{query:'',status:'',from:'',to:'',view:'',savedView:'',pageNo:1,sort:'',advanced:false,selected:new Set()}); }
function listViews(rows,status) {
  if(key().page==='shipments') {
    const has = (row,codes) => state.parcels.some(p=>p.shipmentcode===row.shipmentcode&&codes.includes(p.parcelstatus));
    return [
      {id:'',title:'Tất cả',match:()=>true},
      {id:'pickup',title:'Chờ lấy hàng',match:r=>has(r,['CREATED','PICKUP_ASSIGNED'])},
      {id:'moving',title:'Đang vận chuyển',match:r=>has(r,['PICKED_UP','AT_SOURCE_FACILITY','AT_TRANSIT_FACILITY','IN_TRANSIT','AT_DESTINATION','OUT_FOR_DELIVERY'])},
      {id:'retry',title:'Giao chưa thành công',match:r=>has(r,['DELIVERY_FAILED'])},
      {id:'done',title:'Đã giao',match:r=>status(r)==='DELIVERED'},
      {id:'return',title:'Hoàn hàng',match:r=>has(r,['RETURN_APPROVED','RETURN_IN_TRANSIT','AT_RETURN_FACILITY','RETURNED'])}
    ];
  }
  return [{id:'',title:'Tất cả',match:()=>true},...statusChoices(rows.map(status)).slice(0,5).map(([id,title])=>({id,title,match:r=>status(r)===id}))];
}
const columnClass = c => /amount|fee|deduction|weight|^totalcod$|^count$|^length$|^width$|^height$/i.test(c.key)?'cell-number':/^actions?$/.test(c.key)?'cell-actions':/date|time|at$|departure|arrival/i.test(c.key)?'cell-date':/status|condition|result$/.test(c.key)?'cell-status':/code$/.test(c.key)&&!/(facility|user|shop)code$/.test(c.key)?'cell-code':'cell-text';
function table(rows, cols, { status = () => '', search = row => Object.values(row).join(' '), dateValue = () => '', emptyText = 'Thử thay đổi từ khóa hoặc bỏ bớt điều kiện lọc.' } = {}) {
  const prefs=listPrefs(), views=listViews(rows,status), active=views.find(v=>v.id===ui.view)||views[0];
  const visibleCols=cols.filter((c,i)=>i===0||!prefs.hidden.includes(c.key));
  let filtered=rows.filter(row=>active.match(row)&&(!ui.query||String(search(row)).toLocaleLowerCase('vi').includes(ui.query.toLocaleLowerCase('vi')))&&(!ui.status||status(row)===ui.status)&&(!ui.from||String(dateValue(row)).slice(0,10)>=ui.from)&&(!ui.to||String(dateValue(row)).slice(0,10)<=ui.to));
  if(ui.sort) filtered.sort((a,b)=>String(a[ui.sort]??(ui.sort.endsWith('status')?status(a):'')).localeCompare(String(b[ui.sort]??(ui.sort.endsWith('status')?status(b):'')),'vi',{numeric:true})*ui.dir);
  const total=filtered.length,pages=Math.max(1,Math.ceil(total/10));ui.pageNo=Math.min(ui.pageNo,pages);
  const pageRows=filtered.slice((ui.pageNo-1)*10,ui.pageNo*10), idKey=cols[0].key;
  ui.selected=new Set([...ui.selected].filter(id=>filtered.some(r=>String(r[idKey])===id)));
  tableContext={rows:filtered,cols:visibleCols,idKey,pageRows};
  const statuses=statusChoices(rows.map(status));
  const hasFilter=ui.query||ui.status||ui.from||ui.to||ui.view;
  return `<div class="panel list-panel">
    <div class="list-tabs" aria-label="Lọc nhanh danh sách">${views.map(v=>`<button type="button" class="list-tab ${ui.view===v.id&&!ui.savedView?'active':''}" data-view="${attr(v.id)}" aria-pressed="${ui.view===v.id&&!ui.savedView}">${esc(v.title)}<span>${rows.filter(v.match).length}</span></button>`).join('')}${prefs.views.map(v=>`<button type="button" class="list-tab ${ui.savedView===v.name?'active':''}" data-saved-view="${attr(v.name)}" aria-pressed="${ui.savedView===v.name}">${esc(v.name)}</button>`).join('')}</div>
    <form data-filter><div class="toolbar"><label class="list-search">${icon('search')}<input name="query" aria-label="Tìm trong danh sách" placeholder="Tìm mã, tên, số điện thoại..." value="${attr(ui.query)}"></label>${statuses.length?`<select name="status" aria-label="Lọc trạng thái"><option value="">Trạng thái</option>${options(statuses,ui.status)}</select>`:''}<button class="btn" type="button" data-more-filters aria-expanded="${ui.advanced}">${icon('filter')}Bộ lọc khác</button><button class="btn primary" type="submit">Áp dụng</button></div>
    <div class="advanced-filters" ${ui.advanced?'':'hidden'}><label>Từ ngày<input type="date" name="from" value="${attr(ui.from)}"></label><label>Đến ngày<input type="date" name="to" value="${attr(ui.to)}"></label><span>Khoảng ngày được áp dụng trên ngày tạo hoặc ngày nghiệp vụ của danh sách.</span></div></form>
    <div class="list-tools"><span class="list-count"><strong>${total}</strong> bản ghi${hasFilter?' phù hợp':''}</span><div class="inline-actions">${hasFilter?'<button class="btn link" data-clear-filters>Bỏ bộ lọc</button>':''}${ui.savedView?'<button class="btn link" data-delete-view>Xóa bộ lọc đã lưu</button>':''}<button class="btn ghost" data-save-view>Lưu bộ lọc</button><button class="btn" data-export ${total?'':'disabled'}>${icon('download')}Xuất CSV</button><details class="column-picker"><summary class="btn">${icon('columns')}Cột hiển thị</summary><div>${cols.map((c,i)=>`<label><input type="checkbox" data-column="${attr(c.key)}" ${i===0||!prefs.hidden.includes(c.key)?'checked':''} ${i===0?'disabled':''}>${esc(c.title)}</label>`).join('')}</div></details></div></div>
    ${ui.selected.size?`<div class="selection-bar"><strong>Đã chọn ${ui.selected.size} bản ghi</strong><button class="btn small" data-export="selected">${icon('download')}Xuất các dòng đã chọn</button><button class="btn link" data-clear-selection>Bỏ chọn</button></div>`:''}
    ${total?`<div class="table-wrap"><table class="data-table"><thead><tr><th class="select-cell"><input type="checkbox" data-select-page aria-label="Chọn tất cả dòng trên trang" ${pageRows.every(r=>ui.selected.has(String(r[idKey])))?'checked':''}></th>${visibleCols.map(c=>`<th class="${columnClass(c)}" aria-sort="${ui.sort===c.key?(ui.dir===1?'ascending':'descending'):'none'}"><button type="button" data-sort="${attr(c.key)}">${esc(c.title)}${ui.sort===c.key?(ui.dir===1?' ↑':' ↓'):''}</button></th>`).join('')}</tr></thead><tbody>${pageRows.map(row=>`<tr class="${ui.selected.has(String(row[idKey]))?'selected':''}"><td class="select-cell" data-label="Chọn"><input type="checkbox" data-select-row="${attr(row[idKey])}" aria-label="Chọn ${attr(row[idKey])}" ${ui.selected.has(String(row[idKey]))?'checked':''}></td>${visibleCols.map(c=>`<td class="${columnClass(c)}" data-label="${attr(c.title)}">${c.render?c.render(row):esc(row[c.key]??'—')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`:empty('Không tìm thấy bản ghi',emptyText)}
    <div class="table-foot"><span>${total?`${(ui.pageNo-1)*10+1}–${Math.min(ui.pageNo*10,total)} trên ${total} kết quả`:'0 kết quả'}</span><div class="inline-actions"><span>Trang ${ui.pageNo}/${pages}</span><button type="button" class="btn small" data-page="prev" ${ui.pageNo<=1?'disabled':''}>Trước</button><button type="button" class="btn small" data-page="next" ${ui.pageNo>=pages?'disabled':''}>Sau</button></div></div></div>`;
}
function exportList(selected=false) {
  if(!tableContext)return;
  const {rows,cols,idKey}=tableContext;
  const source=selected?rows.filter(r=>ui.selected.has(String(r[idKey]))):rows;
  const plain=html=>{const el=document.createElement('div');el.innerHTML=html;return el.textContent.trim();};
  const csv=serializeCSV(cols.map(c=>c.title),source.map(r=>cols.map(c=>c.render?plain(c.render(r)):r[c.key])));
  if(exportURL)URL.revokeObjectURL(exportURL);
  exportURL=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}));
  const filename=`FAMI-Ship-${key().page}-${new Date().toISOString().slice(0,10)}.csv`;
  dialog.dataset.size='standard';
  dialog.innerHTML=`<div class="modal-head"><h2 id="modal-title">Xuất danh sách</h2><button class="icon-btn" data-close aria-label="Đóng">${icon('close')}</button></div><div class="modal-content"><p>File đã sẵn sàng với <strong>${source.length} bản ghi</strong> và <strong>${cols.length} cột</strong>.</p><p class="muted small">${selected?'Gồm các dòng bạn đã chọn.':'Gồm tất cả kết quả phù hợp bộ lọc hiện tại.'} Định dạng CSV hỗ trợ tiếng Việt, mở được bằng Excel hoặc Google Sheets.</p><div class="hint">${esc(filename)}</div></div><div class="modal-foot"><button class="btn" data-close>Đóng</button><a class="btn primary" href="${exportURL}" download="${filename}">${icon('download')}Tải file CSV</a></div>`;
  dialog.showModal();
}
function timeline(events, publicOnly=false) {
  const items = events.filter(e=>!publicOnly||e.ispublic).sort((a,b)=>new Date(b.occurredat)-new Date(a.occurredat));
  return items.length ? `<ol class="timeline">${items.map(e=>`<li><strong>${esc(label(e.newstatus))}</strong><span>${esc(date(e.occurredat))}${!publicOnly&&e.performedbyusercode?' · '+esc(userName(e.performedbyusercode)):''}</span><p>${esc(e.note||'')}</p></li>`).join('')}</ol>` : empty('Chưa có mốc công khai','Thông tin hành trình sẽ xuất hiện khi có cập nhật.');
}
function nav() {
  const groups=[['Đơn hàng','shipments',[['shipments','Danh sách vận đơn'],['pickups','Nhiệm vụ lấy hàng']]],['Kho & vận tải','warehouse',[['warehouse','Tiếp nhận hàng'],['inventory','Tồn kho & phân loại'],['trips','Chuyến vận tải']]],['Giao hàng','deliveries',[['deliveries','Quản lý giao hàng'],['returns','Quản lý hoàn hàng'],['incidents','Sự cố vận hành']]],['Tài chính','cod',[['cod','Giao dịch COD'],['cash','Nộp tiền'],['settlements','Đối soát Shop']]],['Cấu hình','permissions',[['users','Tài khoản nhân viên'],['permissions','Vai trò & quyền'],['scopes','Phạm vi dữ liệu']]]];
  const current=key().page;
  const rootLink=(p,title)=>canView(user,p,state)?`<a class="nav-link ${current===p?'active':''}" ${current===p?'aria-current="page"':''} href="#${p}">${icon(p)}<span>${title}</span></a>`:'';
  return `<aside class="sidebar" id="sidebar"><a class="brand" href="#overview" aria-label="FAMI Ship · Tổng quan"><span class="brand-mark">F</span><span>FAMI <b>Ship</b></span></a><a class="workspace-name" href="#overview" aria-label="Trung tâm vận hành · Mở dashboard">${icon('warehouse')}<span>Trung tâm vận hành</span>${icon('chevron')}</a><nav class="nav-scroll" aria-label="Điều hướng chính">${rootLink('overview','Dashboard')}${groups.map(([title,ico,items])=>{const visible=items.filter(([p])=>canView(user,p,state));const active=visible.some(([p])=>p===current);return visible.length?`<details class="nav-module ${active?'current':''}" ${active||current==='overview'&&ico==='shipments'?'open':''}><summary>${icon(ico)}<span>${title}</span>${icon('chevron')}</summary><div class="nav-children">${visible.map(([p,t])=>`<a class="nav-link ${p===current?'active':''}" ${p===current?'aria-current="page"':''} href="#${p}"><span>${t}</span></a>`).join('')}</div></details>`:''}).join('')}${rootLink('reports','Báo cáo')}${rootLink('tracking','Tra cứu hành trình')}</nav><div class="sidebar-footer"><strong>${esc(role(user.role))}</strong><span>${user.role==='SHOP'?user.shops.map(shopName).join(', '):user.facilities.length===state.facilities.length?'Tất cả kho được phân quyền':user.facilities.map(facilityName).join(', ')||'Dữ liệu theo phân quyền'}</span></div></aside>`;
}
function rolePicker() {
  if (!(user.roles?.length > 1)) return '';
  const labels = { WAREHOUSE: 'Kho', DISPATCH: 'Điều phối', ADMIN: 'Quản trị', MANAGER: 'Quản lý' };
  const options = user.roles.map(r =>
    `<option value="${esc(r)}"${r === user.role ? ' selected' : ''}>${esc(labels[r] || role(r))}</option>`
  ).join('');
  return `<select data-active-role aria-label="Chuyển vai trò" title="Chuyển vai trò" style="width:auto;max-width:30vw;height:36px;padding:0 6px">${options}</select>`;
}

function shell(content) {
  return `<div class="app-shell role-${user.role.toLowerCase()}">${nav()}<button class="sidebar-scrim" data-toggle-menu aria-label="Đóng menu"></button><div class="workspace"><header class="topbar"><div class="topbar-inner"><div class="mobile-head"><button class="icon-btn" type="button" data-toggle-menu aria-label="Mở menu">${icon('menu')}</button><strong>FAMI Ship</strong></div><form class="quick-search" data-quick>${icon('search')}<input name="code" aria-label="Tìm mã vận đơn hoặc kiện" placeholder="Tìm mã vận đơn hoặc kiện hàng" autocomplete="off"></form><div class="top-actions">${rolePicker()}<button class="icon-btn" type="button" data-modal="help" aria-label="Hướng dẫn sử dụng">${icon('help')}</button><div class="user-chip"><div class="avatar">${esc(user.fullname.slice(0,2).toUpperCase())}</div><span><strong>${esc(user.fullname)}</strong><small>${esc(role(user.role))}</small></span></div><button class="icon-btn" type="button" data-modal="changePassword" title="Đổi mật khẩu" aria-label="Đổi mật khẩu">${icon('permissions')}</button><button class="icon-btn" type="button" data-logout title="Đăng xuất" aria-label="Đăng xuất">${icon('logout')}</button></div></div></header><main class="page" id="main-content">${content}</main><footer class="workspace-footer">FAMI Ship · Quản lý giao nhận và đối soát</footer></div></div>`;
}
function login() {
  return `<div class="login-wrap"><section class="login-side"><div class="brand"><span class="brand-mark">F</span><span>FAMI Ship<small>Quản lý giao nhận</small></span></div><div><h1>Quản lý toàn bộ hành trình giao nhận.</h1><p>Một không gian làm việc cho vận đơn, kho, vận tải, giao hàng, hoàn hàng và đối soát.</p></div><small>Tài khoản và phiên đăng nhập được xác thực trên backend</small></section><main class="login-main"><div class="login-card"><h2>Đăng nhập</h2><p>Dùng tài khoản do quản trị viên tạo.</p><form data-login><div class="field"><label for="username">Tên đăng nhập</label><input id="username" name="username" required autocomplete="username" placeholder="Nhập tên đăng nhập"></div><div class="field"><label for="password">Mật khẩu</label><input id="password" name="password" type="password" required autocomplete="current-password" placeholder="Nhập mật khẩu"></div><button class="btn primary" type="submit">Đăng nhập</button><div class="form-error" id="login-error" role="alert"></div></form><div class="login-note">Tài khoản và phân quyền được lưu trên PostgreSQL. Dữ liệu vận đơn và nghiệp vụ được lưu trên PostgreSQL.</div><p style="margin-top:18px"><a class="btn link" href="#tracking">Tra cứu hành trình dành cho người nhận</a></p></div></main></div>`;
}
function trackingPage() {
  const result=ui.publicResult; const events=(result?.events||[]).map(e=>({...e,ispublic:true}));
  return `<div class="public-layout"><header class="public-top"><div class="brand"><span class="brand-mark">F</span><span>FAMI Ship<small>Tra cứu hành trình</small></span></div></header><main class="public-main"><div class="page-head"><div><h1>Tra cứu vận đơn</h1><p>Nhập mã vận đơn và số điện thoại người nhận để xem các mốc hành trình được công khai.</p></div><div class="head-actions"><a class="btn" href="#${user?'overview':'login'}">${user?'Về hệ thống':'Đăng nhập nội bộ'}</a></div></div><div class="public-card"><form data-track><div class="field"><label for="track-code">Mã vận đơn hoặc kiện</label><input id="track-code" name="shipmentcode" required placeholder="Nhập mã vận đơn hoặc kiện" value="${attr(result?.shipmentcode||'')}"></div><div class="field"><label for="track-phone">Số điện thoại người nhận</label><input id="track-phone" name="receiverphone" inputmode="tel" required placeholder="Số điện thoại trên vận đơn"></div><button class="btn primary" type="submit">Tra cứu hành trình</button><div class="form-error" id="track-error" role="alert"></div></form></div>${result?`<div class="public-result cols-2">${panel('Kết quả tra cứu',infoGrid([['Mã vận đơn',`<span class="mono">${esc(result.shipmentcode)}</span>`],['Trạng thái',tag(result.shipmentstatus)],['Ngày tạo',esc(date(result.createddate))],['Số kiện',String(result.parcels.length)]]))}${panel('Hành trình công khai',timeline(events,true))}</div>`:''}</main></div>`;
}

function overview() {
  const d=dashboard || dashboardData(state,user,dashboardFilters);
  const allowed=p=>canView(user,p,state);
  const moduleLink=(page,title)=>allowed(page)?`<a class="btn small" href="#${page}">${esc(title)}</a>`:'';
  const shortcuts=user.role==='SHOP'&&allowed('shipments')?btn('Tạo vận đơn','createShipment','','primary'):user.role==='DISPATCH'&&allowed('pickups')&&allowed('deliveries')?btn('Phân công lấy','createPickup')+btn('Phân công giao','assignDelivery','','primary'):user.role==='WAREHOUSE'&&allowed('warehouse')?btn('Tiếp nhận hàng','receiptConfirm','','primary'):user.role==='SHIPPER'&&allowed('cash')?btn('Tạo lần nộp COD','createCash','','primary'):user.role==='ACCOUNTANT'&&allowed('settlements')?btn('Tạo đối soát','createSettlement','','primary'):user.role==='ADMIN'?moduleLink('users','Tài khoản')+moduleLink('permissions','Phân quyền'):moduleLink('reports','Xem báo cáo');
  const filterField=(name,title,choices)=>`<div class="field"><label for="dashboard-${name}">${esc(title)}</label><select id="dashboard-${name}" name="${name}"><option value="">Tất cả</option>${options(choices,dashboardFilters[name])}</select></div>`;
  const filters=`<form class="dashboard-tools" data-dashboard-filter aria-label="Bộ lọc dashboard"><div class="field"><label for="dashboard-from">Tạo đơn từ ngày</label><input id="dashboard-from" name="from" type="date" value="${attr(dashboardFilters.from)}"></div><div class="field"><label for="dashboard-to">Đến ngày</label><input id="dashboard-to" name="to" type="date" value="${attr(dashboardFilters.to)}"></div>${d.choices.shops.length>1?filterField('shop','Shop',d.choices.shops.map(x=>[x.shopcode,x.shopname])):''}${d.choices.facilities.length>1?filterField('facility','Kho hiện tại',d.choices.facilities.map(x=>[x.facilitycode,x.facilityname])):''}${filterField('status','Trạng thái vận đơn',d.choices.statuses.map(x=>[x,label(x)]))}<div class="dashboard-filter-actions"><button class="btn primary" type="submit">Áp dụng</button><button class="btn" type="button" data-dashboard-reset>Đặt lại</button></div></form><p class="dashboard-caption">Theo ngày tạo vận đơn (giờ Việt Nam); trạng thái và dòng tiền là giá trị hiện tại của các đơn đang lọc. Bộ lọc kho giới hạn các kiện đang ở kho đó.</p>`;
  const metrics=[['Vận đơn',d.metrics.total,`${d.metrics.parcels ?? d.parcels.length} kiện trong phạm vi`],['Đã giao đủ',d.metrics.delivered,`Trên ${d.metrics.total} vận đơn đang lọc`],['Kiện đang ở kho',d.metrics.stock,'Đã nhập nguồn, trung chuyển, đích hoặc kho hoàn'],['Giao chưa thành công',d.metrics.failed,'Số kiện đang ở trạng thái giao thất bại']];
  const peak=Math.max(1,...d.series.map(x=>x.count));
  const dateText=day=>day.length===7?day.slice(5)+'/'+day.slice(0,4):day.slice(8)+'/'+day.slice(5,7);
  const chart=d.series.length?`<p class="dashboard-panel-note">${d.monthly?'Gộp theo tháng vì khoảng thời gian dài hơn 31 ngày.':'Bấm một cột để xem vận đơn tạo trong ngày đó.'} Tổng ${d.metrics.total} vận đơn.</p><div class="dashboard-chart" aria-label="Số vận đơn theo ${d.monthly?'tháng':'ngày'}">${d.series.map(x=>`<button class="dashboard-column" type="button" data-dashboard-period="${attr(x.day)}" aria-label="${attr(x.day)}: ${x.count} vận đơn"><strong>${x.count}</strong><i style="height:${Math.max(2,Math.round(x.count/peak*220))}px" aria-hidden="true"></i><span>${esc(dateText(x.day))}</span></button>`).join('')}</div><details class="dashboard-chart-data"><summary>Xem số liệu dạng bảng</summary><div class="table-wrap"><table class="dashboard-values"><thead><tr><th scope="col">${d.monthly?'Tháng':'Ngày'}</th><th scope="col">Số vận đơn</th></tr></thead><tbody>${d.series.map(x=>`<tr><td>${esc(x.day)}</td><td>${x.count}</td></tr>`).join('')}</tbody></table></div></details>`:empty('Chưa có vận đơn trong kỳ','Đổi khoảng thời gian hoặc đặt lại bộ lọc.');
  const distribution=d.distribution.length?`<p class="dashboard-panel-note">Trạng thái được tổng hợp từ tất cả kiện của mỗi vận đơn. Bấm một trạng thái để lọc.</p><div class="dashboard-distribution">${d.distribution.map(x=>`<button type="button" class="dashboard-status" data-dashboard-status="${attr(x.status)}"><span>${esc(label(x.status))}<strong>${x.count} đơn</strong></span><i aria-hidden="true"><i style="width:${x.count/d.metrics.total*100}%"></i></i></button>`).join('')}</div>`:empty('Chưa có trạng thái','Không có vận đơn phù hợp bộ lọc.');
  const queue=d.queue.length?`<div class="dashboard-queue">${(dashboardExpanded?d.queue:d.queue.slice(0,6)).map(q=>`<a class="dashboard-task" href="#${q.page}/${encodeURIComponent(q.id)}"><div><strong>${esc(q.title)}</strong><small>${esc(q.id)} · ${esc(q.detail)}${q.time?' · '+esc(date(q.time)):''}</small></div>${tag(q.status)}</a>`).join('')}</div>${d.queue.length>6?`<button class="btn dashboard-queue-toggle" data-dashboard-expand aria-expanded="${dashboardExpanded}">${dashboardExpanded?'Thu gọn':`Xem đủ ${d.queue.length} mục`}</button>`:''}`:empty('Không có công việc đang chờ','Trong phạm vi và bộ lọc hiện tại.');
  const financial=d.finance?panel('Theo dõi COD',`<dl class="dashboard-finance">${[['Đã thu từ người nhận',d.finance.collected],['Đã xác nhận nộp',d.finance.confirmed],['Đang chờ xác nhận',d.finance.pending],['Chưa được xác nhận nộp',d.finance.unconfirmed]].filter(([,v])=>v!==null).map(([t,v])=>`<div><dt>${esc(t)}</dt><dd>${esc(money(v))}</dd></div>`).join('')}</dl><p class="dashboard-panel-note">Khoản chưa xác nhận = COD đã thu − khoản nộp đã xác nhận; bao gồm khoản đang chờ xác nhận. Phân bổ theo giao dịch COD, không cộng toàn bộ phiếu nộp.</p><div class="dashboard-shortcuts">${moduleLink('cod','Giao dịch COD')}${moduleLink('cash','Nộp tiền')}${moduleLink('settlements','Đối soát')}</div>`):panel('Truy cập nhanh',`<p class="dashboard-panel-note">Các phân hệ được cấp quyền cho ${esc(role(user.role).toLowerCase())}.</p><div class="dashboard-shortcuts">${['shipments','pickups','warehouse','inventory','deliveries','returns','settlements','users','permissions','scopes'].map(p=>moduleLink(p,PAGE_TITLES[p])).join('')}</div>`);
  const stock=panel('Kiện đang ở kho',`<p class="dashboard-panel-note">Đếm kiện có trạng thái đã nhập kho; không tính kiện đang vận chuyển hoặc đã giao.</p>${d.stocks.length?d.stocks.map(f=>`<button class="dashboard-facility" type="button" data-dashboard-facility="${attr(f.facilitycode)}"><span>${esc(f.facilityname)}</span><strong>${f.count} kiện ${icon('chevron')}</strong></button>`).join(''):empty('Chưa có kiện tại kho','Không có kho trong phạm vi hiện tại.')}`);
  const activity=panel('Cập nhật hành trình gần nhất',d.activity.length?`<ol class="timeline">${d.activity.map(e=>`<li><strong>${esc(label(e.newstatus))}</strong><span>${esc(date(e.occurredat))}</span><p>${allowed('shipments')?link('shipments',e.shipmentcode,e.parcelcode):esc(e.parcelcode)} · ${esc(e.note||'Cập nhật trạng thái')}</p></li>`).join('')}</ol>`:empty('Chưa có cập nhật','Các sự kiện của kiện đang lọc sẽ xuất hiện ở đây.'));
  return head('Dashboard vận hành',`Trung tâm vận hành · ${role(user.role)} · Dữ liệu trong phạm vi được cấp.`,shortcuts+`<button class="btn" type="button" data-dashboard-refresh>Làm mới</button>`)+filters+kpiStrip(d.metrics)+`<div class="summary-strip dashboard-metrics">${metrics.map(([t,n,h])=>`<div class="summary-item"><small>${esc(t)}</small><strong>${n}</strong><p>${esc(h)}</p></div>`).join('')}</div><div class="dashboard-grid">${panel('Vận đơn tạo mới',chart)}${panel('Phân bố trạng thái',distribution)}</div><div class="dashboard-grid">${panel('Cần xử lý / theo dõi',queue,`<span class="small muted">${d.queue.length}${d.queueTotal>d.queue.length?' / '+d.queueTotal:''} mục</span>`)}${financial}</div><div class="dashboard-grid">${stock}${activity}</div><p class="dashboard-updated">Đọc dữ liệu lúc ${esc(dashboardUpdated.toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'}))}. Dữ liệu theo ngày tạo đơn, giờ Việt Nam.</p>`;
}

function shipmentsPage(id) {
  const rows=visibleShipments(state,user);
  if (id) { const s=rows.find(x=>x.shipmentcode===id); if (!s) return denied();
    const parcels=state.parcels.filter(p=>p.shipmentcode===id); const events=state.tracking.filter(e=>e.shipmentcode===id);
    const actions=user.role==='SHOP'?`${parcels.every(p=>p.parcelstatus==='CREATED')?btn('Sửa vận đơn','editShipment',id):''}${parcels.every(p=>['CREATED','PICKUP_ASSIGNED'].includes(p.parcelstatus))?runBtn('Hủy vận đơn','cancelShipment',{shipmentcode:id},'danger',`Hủy vận đơn ${id} và toàn bộ kiện chưa được lấy?`):''}`:user.role==='DISPATCH'&&pickupEligibleParcels(id).length?btn('Phân công lấy','createPickup',id,'primary'):'';
    return head('Chi tiết vận đơn','Theo dõi kiện, nghiệp vụ liên quan và lịch sử trạng thái.',actions)+`<div class="detail-header"><h2 class="mono">${esc(id)}</h2>${tag(shipmentStatus(state,id))}</div><div class="detail-sub"><span>${esc(shopName(s.shopcode))}</span><span>Tạo ${esc(date(s.createddate))}</span><span>${parcels.length} kiện</span></div><div class="section cols-2">${panel('Người gửi',infoGrid([['Họ tên',esc(s.sendername)],['Số điện thoại',esc(s.senderphone)],['Địa chỉ',esc(s.senderaddress)]]))}${panel('Người nhận',infoGrid([['Họ tên',esc(s.receivername)],['Số điện thoại',esc(s.receiverphone)],['Địa chỉ',esc(s.receiveraddress)]]))}</div><div class="section cols-2">${panel('Vận chuyển & tài chính',infoGrid([['Nguồn đơn',fmt(s.ordersource)],['Mã đơn ngoài',fmt(s.externalordercode)],['Loại dịch vụ',s.servicetype==='STANDARD'?'Tiêu chuẩn':fmt(s.servicetype)],['COD',esc(money(s.codamount))],['Giá trị khai báo',esc(money(s.declaredvalue))],['Cước dự kiến',s.estimatedshippingfee==null?'—':esc(money(s.estimatedshippingfee))],['Cước hiện tại',s.actualshippingfee==null?'—':esc(money(s.actualshippingfee))],['Khối lượng tính cước',s.billablekg?esc(s.billablekg)+' kg':'—'],['Hạn giao',s.deliverydueat?esc(date(s.deliverydueat)):'—'],['Bên trả phí',esc(label(s.shippingfeepayer))]]))}${panel('Kiện trong vận đơn',parcels.map(p=>`<div class="queue-row"><div>${copy(p.parcelcode)}<small>${esc(p.parceldescription)} · ${esc(p.actualweight??p.weight)} kg · ${p.actuallength ? [p.actuallength,p.actualwidth,p.actualheight].map(esc).join(' × ')+' cm' : p.length==null ? 'Chờ kho đo kích thước' : [p.length,p.width,p.height].map(esc).join(' × ')+' cm'}</small></div>${tag(p.parcelstatus)}</div>`).join(''))}</div><div class="section split">${panel('Hành trình',timeline(events))}${panel('Nghiệp vụ liên quan',`<div class="stack">${[...state.pickupTasks.filter(x=>x.shipmentcode===id).map(x=>['Lấy hàng',x.pickuptaskcode,'pickups']),...state.deliveryTasks.filter(x=>parcels.some(p=>p.parcelcode===x.parcelcode)).map(x=>['Giao hàng',x.deliverytaskcode,'deliveries']),...state.returns.filter(x=>x.shipmentcode===id).map(x=>['Hoàn hàng',x.returnrequestcode,'returns']),...state.codTransactions.filter(x=>x.shipmentcode===id).map(x=>['COD',x.codtransactioncode,'cod'])].map(([t,c,p])=>`<div class="queue-row"><span>${t}</span>${link(p,c)}</div>`).join('')||empty()}</div>`)}</div>`;
  }
  return head('Vận đơn',user.role==='SHOP'?'Tạo, tra cứu và theo dõi vận đơn của Shop.':'Tra cứu và theo dõi vận đơn trong phạm vi được cấp. Chỉ tài khoản Shop được tạo vận đơn.',user.role==='SHOP'?btn('Tạo vận đơn','createShipment','','primary'):'')+table(rows,[{key:'shipmentcode',title:'Mã vận đơn',render:s=>link('shipments',s.shipmentcode)},{key:'shopcode',title:'Shop',render:s=>esc(shopName(s.shopcode))},{key:'receivername',title:'Người nhận',render:s=>esc(s.receivername)},{key:'createddate',title:'Ngày tạo',render:s=>esc(date(s.createddate))},{key:'codamount',title:'COD',render:s=>esc(money(s.codamount))},{key:'shipmentstatus',title:'Trạng thái',render:s=>tag(shipmentStatus(state,s.shipmentcode))}],{status:s=>shipmentStatus(state,s.shipmentcode),search:s=>`${s.shipmentcode} ${s.externalordercode} ${s.receivername} ${s.receiverphone} ${s.shopcode}`,dateValue:s=>s.createddate});
}

function pickupsPage(id) {
  const rows=state.pickupTasks.filter(t=>(user.role==='PICKUP'||(user.role==='SHIPPER'&&user.pickupenabled))?t.assignedusercode===user.usercode:user.role==='WAREHOUSE'?user.facilities.includes(t.sourcefacilitycode):user.role==='DISPATCH'?user.facilities.includes(t.sourcefacilitycode):true);
  if (id) { const t=rows.find(x=>x.pickuptaskcode===id); if(!t)return denied(); const actions=(user.role==='PICKUP'||(user.role==='SHIPPER'&&user.pickupenabled))&&t.assignedusercode===user.usercode?`${['ASSIGNED','IN_PROGRESS'].includes(t.taskstatus)?btn('Nhập kết quả lấy','pickupResult',id,'primary'):''}${t.taskstatus==='PICKED_UP'&&t.handoverstatus==='PENDING'?runBtn('Bàn giao cho kho','pickupHandover',{pickuptaskcode:id},'primary',`Xác nhận đã bàn giao kiện của ${id} cho kho ${t.sourcefacilitycode}?`):''}`:'';
    return head('Nhiệm vụ lấy hàng','Kết quả lấy và bàn giao được ghi riêng với xác nhận nhận kho.',actions)+`<div class="detail-header"><h2 class="mono">${esc(id)}</h2>${tag(t.taskstatus)}</div><div class="section cols-2">${panel('Thông tin nhiệm vụ',infoGrid([['Vận đơn',link('shipments',t.shipmentcode)],['Nhân viên',esc(userName(t.assignedusercode))],['Kho nguồn',esc(facilityName(t.sourcefacilitycode))],['Dự kiến',esc(date(t.scheduledpickuptime))],['Thực tế',esc(date(t.actualpickuptime))],['Kết quả',tag(t.pickupresult)],['Bàn giao',tag(t.handoverstatus)],['Thời điểm bàn giao',esc(date(t.handoverat))]]))}${panel('Kiện liên quan',t.parcelcodes.map(c=>`<div class="queue-row">${copy(c)}<div>${tag(pickupResults(t).find(p=>p.parcelcode===c)?.pickupresult)}${tag(parcelOf(c)?.parcelstatus)}</div></div>`).join(''))}</div><div class="section">${panel('Lưu ý nghiệp vụ','<div class="hint">Nhân viên lấy hàng chỉ ghi nhận đã lấy và bàn giao. Kho nguồn phải kiểm đếm, xác nhận riêng trước khi kiện được nhập kho.</div>')}</div>`;
  }
  return head('Nhiệm vụ lấy hàng','Phân công, ghi nhận kết quả và theo dõi bàn giao.',user.role==='DISPATCH'?btn('Phân công lấy hàng','createPickup','','primary'):'')+table(rows,[{key:'pickuptaskcode',title:'Mã nhiệm vụ',render:t=>link('pickups',t.pickuptaskcode)},{key:'shipmentcode',title:'Vận đơn',render:t=>link('shipments',t.shipmentcode)},{key:'assignedusercode',title:'Nhân viên',render:t=>esc(userName(t.assignedusercode))},{key:'sourcefacilitycode',title:'Kho nguồn',render:t=>esc(facilityName(t.sourcefacilitycode))},{key:'scheduledpickuptime',title:'Dự kiến',render:t=>esc(date(t.scheduledpickuptime))},{key:'handoverstatus',title:'Bàn giao',render:t=>tag(t.handoverstatus)},{key:'taskstatus',title:'Trạng thái',render:t=>tag(t.taskstatus)}],{status:t=>t.taskstatus,search:t=>`${t.pickuptaskcode} ${t.shipmentcode} ${t.assignedusercode} ${t.sourcefacilitycode}`,dateValue:t=>t.scheduledpickuptime});
}

function receivingSources() {
  const allowed=facilitycode=>user.role==='MANAGER'||user.facilities.includes(facilitycode);
  return [
    ...state.pickupTasks.filter(t=>t.handoverstatus==='HANDED_OVER'&&allowed(t.sourcefacilitycode)).map(t=>({value:`PICKUP:${t.pickuptaskcode}`,code:t.pickuptaskcode,facilitycode:t.sourcefacilitycode,parcelcodes:pickupResults(t).filter(p=>p.pickupresult==='SUCCESS').map(p=>p.parcelcode),page:'pickups'})),
    ...state.trips.filter(t=>t.tripstatus==='ARRIVED').flatMap(t=>{const r=find(state.routes,'routecode',t.routecode);return r&&allowed(r.destinationfacilitycode)?[{value:`TRIP:${t.tripcode}`,code:t.tripcode,facilitycode:r.destinationfacilitycode,parcelcodes:t.parcels.filter(p=>p.parceltripstatus!=='REMOVED').map(p=>p.parcelcode),page:'trips'}]:[];})
  ];
}
function receiptReviewNotes(receipt) {
  const prefix=`Ghi chú phiếu ${receipt.warehousereceiptcode}: `;
  const notes=[...state.tracking.filter(e=>e.eventtype==='RECEIPT_REVIEW_NOTED'&&e.parcelcode===receipt.parcelcode&&e.note?.startsWith(prefix)).map(e=>({at:e.occurredat,usercode:e.performedbyusercode,note:e.note.slice(prefix.length)})),...(state.audit||[]).filter(e=>e.action==='RECEIPT_REVIEW_NOTED'&&e.entity===receipt.warehousereceiptcode)].sort((a,b)=>new Date(b.at)-new Date(a.at));
  return notes.length?`<div class="section">${panel('Ghi chú xử lý',`<ol class="timeline">${notes.map(e=>`<li><strong>${esc(userName(e.usercode))}</strong><span>${esc(date(e.at))}</span><p>${esc(e.note)}</p></li>`).join('')}</ol>`)}</div>`:'';
}
function warehousePage(id) {
  const rows=state.receipts.filter(r=>user.role==='MANAGER'||user.facilities.includes(r.facilitycode));
  const sources=receivingSources();
  const failed=visibleParcels(state,user).filter(p=>p.parcelstatus==='DELIVERY_FAILED'&&user.facilities.includes(p.finalfacilitycode));
  if(id){
    const r=rows.find(x=>x.warehousereceiptcode===id);if(!r)return denied();
    const actions=['WAREHOUSE','MANAGER'].includes(user.role)&&r.reconciliationresult!=='MATCHED'&&(r.reconciliationresult==='PENDING_REVIEW'||!r.resolvedat)?btn(r.reconciliationresult==='PENDING_REVIEW'?'Kết luận đối chiếu':'Ghi kết quả xử lý','resolveReceipt',id,'primary'):'';
    return head('Phiếu tiếp nhận','Đối chiếu kiện dự kiến và kiện thực tế.',actions)+`<div class="detail-header"><h2 class="mono">${esc(id)}</h2>${tag(r.reconciliationresult)}</div><div class="section cols-2">${panel('Thông tin tiếp nhận',infoGrid([['Kiện',r.parcelcode?copy(r.parcelcode):fmt(r.scannedcode||r.scannedparcelcode||r.discrepancydescription)],['Kho nhận',esc(facilityName(r.facilitycode))],['Nguồn đến',r.pickuptaskcode?link('pickups',r.pickuptaskcode):r.tripcode?link('trips',r.tripcode):'Nhận lại sau giao'],['Người xác nhận',esc(userName(r.confirmedbyusercode))],['Thời điểm',esc(date(r.receivedat))],['Tình trạng',tag(r.parcelcondition)]]))}${panel('Đối chiếu',infoGrid([['Kết quả',tag(r.reconciliationresult)],['Khối lượng thực tế',r.actualweight?`${esc(r.actualweight)} kg`:'—'],['Kích thước thực tế (cm)',[r.actuallength,r.actualwidth,r.actualheight].map(v=>v??'—').map(esc).join(' × ')],['Mô tả sai lệch',fmt(r.discrepancydescription)],['Kết quả xử lý',fmt(r.resolution)],['Người xử lý',esc(userName(r.resolvedbyusercode))]]))}</div>${receiptReviewNotes(r)}`;
  }
  const manifests=sources.map(source=>{const receipts=rows.filter(r=>r.pickuptaskcode===source.code||r.tripcode===source.code);return `<div class="queue-row"><div>${link(source.page,source.code)}<small>${esc(facilityName(source.facilitycode))} · ${source.parcelcodes.length} kiện dự kiến</small><small>${source.parcelcodes.map(esc).join(', ')||'Không có kiện dự kiến'}</small><small>${receipts.filter(r=>['MATCHED','DAMAGED'].includes(r.reconciliationresult)).length} phiếu nhận ? ${receipts.filter(r=>!['MATCHED','DAMAGED'].includes(r.reconciliationresult)).length} phiếu sai lệch</small></div>${user.role==='WAREHOUSE'?btn('Đối chiếu','receiptConfirm',source.value,'small')+btn('Chốt kiểm đếm','closeReceivingSession',source.value,'small'):''}</div>`}).join('');
  return head('Tiếp nhận kho','Chọn nguồn bàn giao, kiểm đếm từng mã rồi chốt danh sách thiếu.',user.role==='WAREHOUSE'?btn('Đối chiếu mã kiện','receiptConfirm','','primary'):'')+`<div class="section section-first">${panel('Danh sách bàn giao chờ đối chiếu',manifests||empty('Chưa có nguồn bàn giao','Nhiệm vụ lấy cần được bàn giao; chuyến cần xác nhận đã đến.'))}</div>${failed.length?`<div class="section">${panel('Nhận lại sau giao thất bại',failed.map(p=>`<div class="queue-row">${copy(p.parcelcode)}${user.role==='WAREHOUSE'?runBtn('Xác nhận nhận lại','receiveFailedDelivery',{parcelcode:p.parcelcode},'small',`Đã kiểm đếm và nhận lại kiện ${p.parcelcode}?`):''}</div>`).join(''))}</div>`:''}<div class="section"><h2>Phiếu tiếp nhận</h2>${table(rows,[{key:'warehousereceiptcode',title:'Mã phiếu',render:r=>link('warehouse',r.warehousereceiptcode)},{key:'parcelcode',title:'Kiện / mã quét',render:r=>r.parcelcode?copy(r.parcelcode):fmt(r.scannedcode||r.scannedparcelcode||r.discrepancydescription)},{key:'facilitycode',title:'Kho nhận',render:r=>esc(facilityName(r.facilitycode))},{key:'receivedat',title:'Thời điểm',render:r=>esc(date(r.receivedat))},{key:'reconciliationresult',title:'Đối chiếu',render:r=>tag(r.reconciliationresult)},{key:'discrepancydescription',title:'Ghi chú',render:r=>fmt(r.discrepancydescription)}],{status:r=>r.reconciliationresult,search:r=>`${r.warehousereceiptcode} ${r.parcelcode} ${r.scannedcode||''} ${r.facilitycode} ${r.discrepancydescription}`,dateValue:r=>r.receivedat})}</div>`;
}

function warehouseCatalog() {
  const edit=user.role==='DISPATCH',all=user.role==='MANAGER';
  const facilities=state.facilities.filter(f=>all||user.facilities.includes(f.facilitycode));
  const routes=state.routes.filter(r=>all||user.facilities.includes(r.sourcefacilitycode)||user.facilities.includes(r.destinationfacilitycode));
  return `<div class="section"><details class="panel"><summary class="panel-head">Danh mục kho, vùng phục vụ và tuyến</summary><div class="panel-body"><div class="inline-actions">${edit?btn('Thêm kho','saveFacility')+btn('Thêm vùng phục vụ','saveServiceArea')+btn('Thêm tuyến','saveRoute')+btn('Thêm phương tiện','saveVehicle'):''}</div><h2>Kho</h2>${facilities.map(f=>`<div class="queue-row"><div><strong>${esc(f.facilitycode)} · ${esc(f.facilityname)}</strong><small>${esc(f.provincecode)} / ${esc(f.districtcode||'—')} · ${esc(f.address||'')}</small></div><div class="inline-actions">${tag(f.operatingstatus||'ACTIVE')}${edit?btn('Sửa','saveFacility',f.facilitycode,'small'):''}</div></div>`).join('')}<h2>Vùng phục vụ</h2>${(state.serviceAreas||[]).filter(a=>all||user.facilities.includes(a.facilitycode)).map(a=>`<div class="queue-row"><div><strong>${esc(a.serviceareacode)} · ${esc(facilityName(a.facilitycode))}</strong><small>${esc(a.provincecode)} / ${esc(a.districtcode||'—')} · ${esc(a.serviceareatype)}</small></div><div class="inline-actions">${tag(a.serviceareastatus||'ACTIVE')}${edit?btn('Sửa','saveServiceArea',a.serviceareacode,'small'):''}</div></div>`).join('')||'<p>Chưa có vùng phục vụ.</p>'}<h2>Tuyến liên tỉnh</h2>${routes.map(r=>`<div class="queue-row"><div><strong>${esc(r.routecode)} · ${esc(facilityName(r.sourcefacilitycode))} · ${esc(facilityName(r.destinationfacilitycode))}</strong><small>${r.distance!=null?esc(r.distance)+' km':''} · ${r.estimatedtraveltime!=null?esc(r.estimatedtraveltime)+' phút':''}</small></div><div class="inline-actions">${tag(r.routestatus||'ACTIVE')}${edit&&user.facilities.includes(r.sourcefacilitycode)?btn('Sửa','saveRoute',r.routecode,'small'):''}</div></div>`).join('')}<h2>Phương tiện</h2>${state.vehicles.map(v=>`<div class="queue-row"><div><strong>${esc(v.vehiclecode)} · ${esc(v.vehicletype)}</strong><small>${esc(v.payloadcapacity)} kg / ${esc(v.volumecapacity)} m³</small></div><div class="inline-actions">${tag(v.vehiclestatus)}${edit&&v.vehiclestatus!=='IN_USE'?btn('Sửa','saveVehicle',v.vehiclecode,'small'):''}</div></div>`).join('')}</div></details></div>`;
}
function inventoryPage() {
  const rows=visibleParcels(state,user).filter(p=>['AT_SOURCE_FACILITY','AT_TRANSIT_FACILITY','AT_DESTINATION','RETURN_APPROVED','AT_RETURN_FACILITY'].includes(p.parcelstatus)||['IN_TRANSIT','RETURN_IN_TRANSIT'].includes(p.parcelstatus)&&state.receipts.some(r=>r.parcelcode===p.parcelcode&&r.facilitycode===p.currentfacilitycode&&['MATCHED','DAMAGED'].includes(r.reconciliationresult))&&!state.trips.some(t=>['DEPARTED','ARRIVED'].includes(t.tripstatus)&&t.parcels.some(tp=>tp.parcelcode===p.parcelcode&&tp.parceltripstatus==='LOADED')));
  return head('Tồn kho & phân loại','Kho đích được xác định từ vùng phục vụ; chỉ dùng tuyến đang hoạt động.')+table(rows,[{key:'parcelcode',title:'Mã kiện',render:p=>copy(p.parcelcode)},{key:'shipmentcode',title:'Vận đơn',render:p=>link('shipments',p.shipmentcode)},{key:'currentfacilitycode',title:'Kho hiện tại',render:p=>esc(facilityName(p.currentfacilitycode))},{key:'finalfacilitycode',title:'Kho đích',render:p=>esc(facilityName(p.finalfacilitycode))},{key:'nextroutecode',title:'Chặng kế tiếp',render:p=>fmt(p.nextroutecode)},{key:'storagelocation',title:'Vị trí lưu',render:p=>fmt(p.storagelocation)},{key:'actualweight',title:'Cân đo thực tế',render:p=>user.role==='WAREHOUSE'&&user.facilities.includes(p.currentfacilitycode)?btn(p.actualweight && p.actuallength?'Xem / sửa số đo':'Cân đo (tùy chọn)','recordMeasurements',p.parcelcode,'small'):p.actualweight?`${esc(p.actualweight)} kg`:'—'},{key:'parcelcondition',title:'Tình trạng',render:p=>tag(p.parcelcondition)},{key:'parcelstatus',title:'Trạng thái',render:p=>tag(p.parcelstatus)},{key:'action',title:'Thao tác',render:p=>{if(user.role!=='WAREHOUSE'||!user.facilities.includes(p.currentfacilitycode))return '';if(blockingIncident(state,p.parcelcode))return '<span class="tag amber">Đang giữ xử lý sự cố</span>';const ret=state.returns.find(r=>r.parcelcode===p.parcelcode&&['APPROVED','IN_TRANSIT'].includes(r.returnstatus));if(p.parcelstatus==='RETURN_IN_TRANSIT'&&ret&&p.currentfacilitycode!==ret.returnfacilitycode)return btn('Phân loại / vị trí','sortParcel',p.parcelcode,'small');return ['IN_TRANSIT','RETURN_IN_TRANSIT'].includes(p.parcelstatus)&&(p.currentfacilitycode===(ret?.returnfacilitycode||p.finalfacilitycode))?runBtn('Giải phóng kiện','releaseHeldParcel',{parcelcode:p.parcelcode,facilitycode:p.currentfacilitycode},'small','Đã xử lý hết sự cố chặn và cho kiện đi tiếp?'):['AT_SOURCE_FACILITY','AT_TRANSIT_FACILITY','AT_DESTINATION','RETURN_APPROVED'].includes(p.parcelstatus)?btn('Phân loại / vị trí','sortParcel',p.parcelcode,'small'):'';}}],{status:p=>p.parcelstatus,search:p=>`${p.parcelcode} ${p.shipmentcode} ${p.currentfacilitycode} ${p.finalfacilitycode} ${p.nextroutecode||''} ${p.storagelocation||''}`})+warehouseCatalog();
}

function tripsPage(id) {
  const rows=state.trips.filter(t=>{const r=find(state.routes,'routecode',t.routecode);return user.role==='MANAGER'||user.facilities.includes(r?.sourcefacilitycode)||user.facilities.includes(r?.destinationfacilitycode)});
  if(id){
    const t=rows.find(x=>x.tripcode===id);if(!t)return denied();const r=find(state.routes,'routecode',t.routecode);if(!r)return denied();
    const origin=user.facilities.includes(r.sourcefacilitycode),destination=user.facilities.includes(r.destinationfacilitycode),dispatch=user.role==='DISPATCH'&&origin,warehouse=user.role==='WAREHOUSE';
    const active=t.parcels.filter(tp=>tp.parceltripstatus!=='REMOVED'),vehicle=find(state.vehicles,'vehiclecode',t.vehiclecode);
    const weight=active.reduce((n,tp)=>{const p=parcelOf(tp.parcelcode);return n+Number(p?.actualweight??p?.weight??0)},0);
    let estimated=0;
    const volume=active.reduce((n,tp)=>{
      const p=parcelOf(tp.parcelcode);
      if (!p) return n;
      const size=['length','width','height'].map(k=>p['actual'+k]??p[k]);
      if(size.every(v=>v!=null)) return n+size[0]*size[1]*size[2]/1000000;
      estimated++;
      const divisor=shipmentOf(p.shipmentcode)?.pricingpolicy?.divisor??5000;
      return n+Math.ceil(Number(p.actualweight??p.weight))*divisor/1000000;
    },0);
    const actions=dispatch?`${t.tripstatus==='PLANNED'?btn('Gán kiện','addTripParcel',id,'primary')+runBtn('Chốt danh sách','tripReady',{tripcode:id},'',`Khóa thêm kiện vào danh sách chuyến ${id}?`):''}${['PLANNED','READY'].includes(t.tripstatus)?btn('Hủy chuyến','cancelTrip',id,'danger'):''}`:'';
    return head('Chi tiết chuyến','Chốt danh sách → xếp thực tế → xuất chuyến → đến → đối chiếu nhận.',actions)+`<div class="detail-header"><h2 class="mono">${esc(id)}</h2>${tag(t.tripstatus)}</div><div class="section cols-2">${panel('Tuyến và phương tiện',infoGrid([['Tuyến',esc(t.routecode)],['Kho đi',esc(facilityName(r.sourcefacilitycode))],['Kho đến',esc(facilityName(r.destinationfacilitycode))],['Phương tiện',esc(t.vehiclecode)],['Dự kiến đi',esc(date(t.scheduleddeparture))],['Dự kiến đến',esc(date(t.scheduledarrival))],['Thực tế đi',esc(date(t.actualdeparture))],['Thực tế đến',esc(date(t.actualarrival))],['Khối lượng / tải trọng',`${esc(weight.toFixed(2))} / ${esc(vehicle?.payloadcapacity??'—')} kg`],['Thể tích / sức chứa',`${esc(volume.toFixed(3))} / ${esc(vehicle?.volumecapacity??'—')} m³${estimated ? ` (ước tính ${estimated} kiện chưa đo)` : ''}`]]))}${panel('Điều hành chuyến',`<div class="stack"><div class="hint">Chỉ kho đến xác nhận nhận thực tế mới cập nhật trạng thái kiện tại kho đích. Sai lệch phải được ghi qua phiếu đối chiếu.</div><div class="inline-actions">${t.tripstatus==='READY'&&dispatch?runBtn('Xác nhận xuất kho','tripDepart',{tripcode:id},'primary',`Xuất chuyến ${id} với ${active.length} kiện đã xếp?`):''}${t.tripstatus==='DEPARTED'&&(user.role==='DISPATCH'||warehouse)&&destination?runBtn('Xác nhận chuyến đến','tripArrive',{tripcode:id},'primary',`Xác nhận chuyến ${id} đã đến ${facilityName(r.destinationfacilitycode)}?`):''}${t.tripstatus==='ARRIVED'&&warehouse&&destination?btn('Đối chiếu nhận chuyến','receiptConfirm',`TRIP:${id}`,'primary')+btn('Chốt kiểm đếm','closeReceivingSession',`TRIP:${id}`):''}</div></div>`)}</div><div class="section">${panel('Kiện trong chuyến',t.parcels.length?`<div class="table-wrap"><table class="data-table"><thead><tr><th class="cell-code">Mã kiện</th><th class="cell-code">Vận đơn</th><th class="cell-status">Trạng thái xếp/dỡ</th><th class="cell-date">Thời điểm</th><th class="cell-actions">Thao tác</th></tr></thead><tbody>${t.parcels.map(tp=>{const p=parcelOf(tp.parcelcode);return `<tr><td class="cell-code" data-label="Mã kiện">${copy(tp.parcelcode)}</td><td class="cell-code" data-label="Vận đơn">${p?link('shipments',p.shipmentcode):'?'}</td><td class="cell-status" data-label="Trạng thái xếp/dỡ">${tag(tp.parceltripstatus)}</td><td class="cell-date" data-label="Thời điểm">${esc(date(tp.unloadingtime||tp.loadingtime))}</td><td class="cell-actions" data-label="Thao tác">${t.tripstatus==='READY'&&tp.parceltripstatus==='ASSIGNED'&&warehouse&&origin&&!blockingIncident(state,tp.parcelcode)?runBtn('Xác nhận xếp','tripLoad',{tripcode:id,parcelcode:tp.parcelcode},'small',`Xác nhận đã xếp kiện ${tp.parcelcode} lên chuyến ${id}?`):''}${['PLANNED','READY'].includes(t.tripstatus)&&tp.parceltripstatus==='ASSIGNED'&&dispatch?btn('Bỏ kiện','removeTripParcel',`${id}:${tp.parcelcode}`,'small danger'):''}${t.tripstatus==='READY'&&tp.parceltripstatus==='LOADED'&&warehouse&&origin?btn('Dỡ kiện','tripUnload',`${id}:${tp.parcelcode}`,'small'):''}${t.tripstatus==='ARRIVED'&&tp.parceltripstatus==='LOADED'&&warehouse&&destination?btn('Đối chiếu','receiptConfirm',`${id}:${tp.parcelcode}`,'small primary'):''}</td></tr>`}).join('')}</tbody></table></div>`:empty('Chưa gán kiện','Điều phối cần gán kiện trước khi chốt danh sách.'),'')}</div>`;
  }
  return head('Chuyến vận tải','Theo dõi tuyến, phương tiện, kiện được xếp và xác nhận xuất/đến.',user.role==='DISPATCH'?btn('Tạo chuyến','createTrip','','primary'):'')+table(rows,[{key:'tripcode',title:'Mã chuyến',render:t=>link('trips',t.tripcode)},{key:'routecode',title:'Tuyến',render:t=>esc(t.routecode)},{key:'vehiclecode',title:'Xe',render:t=>esc(t.vehiclecode)},{key:'scheduleddeparture',title:'Dự kiến đi',render:t=>esc(date(t.scheduleddeparture))},{key:'count',title:'Số kiện',render:t=>String(t.parcels.filter(p=>p.parceltripstatus!=='REMOVED').length)},{key:'tripstatus',title:'Trạng thái',render:t=>tag(t.tripstatus)}],{status:t=>t.tripstatus,search:t=>`${t.tripcode} ${t.routecode} ${t.vehiclecode}`,dateValue:t=>t.scheduleddeparture});
}

function deliveriesPage(id) {
  const rows=state.deliveryTasks.filter(t=>user.role==='SHIPPER'?t.shipperusercode===user.usercode:user.role==='DISPATCH'?user.facilities.includes(parcelOf(t.parcelcode)?.finalfacilitycode):true);
  const waiting=visibleParcels(state,user).filter(p=>p.parcelstatus==='AT_DESTINATION'&&p.currentfacilitycode===p.finalfacilitycode&&!blockingIncident(state,p.parcelcode)&&!state.deliveryTasks.some(t=>t.parcelcode===p.parcelcode&&['ASSIGNED','IN_PROGRESS'].includes(t.taskstatus))&&!state.returns.some(r=>r.parcelcode===p.parcelcode&&['REQUESTED','APPROVED','IN_TRANSIT','AT_RETURN_FACILITY'].includes(r.returnstatus)));
  if(id){const t=rows.find(x=>x.deliverytaskcode===id);if(!t)return denied();const p=parcelOf(t.parcelcode),s=shipmentOf(p.shipmentcode);const attempts=state.deliveryAttempts.filter(a=>a.deliverytaskcode===id);
    const actions=user.role==='SHIPPER'&&t.shipperusercode===user.usercode&&['ASSIGNED','IN_PROGRESS'].includes(t.taskstatus)?`${t.taskstatus==='ASSIGNED'?runBtn('Bắt đầu giao','startDelivery',{deliverytaskcode:id},'',`Bắt đầu giao kiện ${t.parcelcode}?`):''}${btn('Nhập kết quả giao','deliveryResult',id,'primary')}`:user.role==='DISPATCH'&&['ASSIGNED','IN_PROGRESS'].includes(t.taskstatus)?`${btn('Đổi Shipper','reassignDelivery',id)}${t.taskstatus==='ASSIGNED'?runBtn('Thu hồi nhiệm vụ','cancelDelivery',{deliverytaskcode:id},'danger',`Thu hồi nhiệm vụ ${id}?`):''}`:'';
    return head('Nhiệm vụ giao hàng','Mỗi lần giao được lưu riêng và không ghi đè lịch sử.',actions)+`<div class="detail-header"><h2 class="mono">${esc(id)}</h2>${tag(t.taskstatus)}</div><div class="section cols-2">${panel('Thông tin giao',infoGrid([['Kiện',copy(p.parcelcode)],['Vận đơn',link('shipments',p.shipmentcode)],['Người nhận',esc(s.receivername)],['Điện thoại',esc(s.receiverphone)],['Địa chỉ giao',esc(s.deliveryaddress)],['COD cần thu',esc(money(s.codamount))],['Shipper',esc(userName(t.shipperusercode))],['Thời điểm phân công',esc(date(t.assigneddate))]]))}${panel('Lịch sử lần giao',attempts.length?`<div class="stack">${attempts.map(a=>`<div class="queue-row"><div><strong class="mono">${esc(a.deliveryattemptcode)}</strong><small>${esc(date(a.deliverytime))} · ${esc(a.failurereason||a.deliveryproof||'')}</small></div>${tag(a.deliveryresult)}</div>`).join('')}</div>`:empty('Chưa có lần giao','Shipper sẽ ghi nhận kết quả sau khi thực hiện.'))}</div>${p.parcelstatus==='DELIVERY_FAILED'?`<div class="section notice">Kiện đang chờ kho đích kiểm đếm và xác nhận nhận lại. Không thể phân công giao lại trực tiếp.</div>`:''}`;
  }
  return head('Giao hàng','Phân công Shipper, theo dõi nhiệm vụ và từng lần giao.',user.role==='DISPATCH'?btn('Phân công giao','assignDelivery','','primary'):'')+`${user.role==='DISPATCH'&&waiting.length?`<div class="section section-first">${panel('Kiện chờ điều phối',waiting.slice(0,8).map(p=>`<div class="queue-row"><div>${copy(p.parcelcode)}<small>${esc(p.shipmentcode)} · ${esc(facilityName(p.finalfacilitycode))}</small></div>${btn('Phân công','assignDelivery',p.parcelcode,'small')}</div>`).join(''))}</div>`:''}<div class="section"><h2>Nhiệm vụ giao</h2>${table(rows,[{key:'deliverytaskcode',title:'Mã nhiệm vụ',render:t=>link('deliveries',t.deliverytaskcode)},{key:'parcelcode',title:'Kiện',render:t=>copy(t.parcelcode)},{key:'shipperusercode',title:'Shipper',render:t=>esc(userName(t.shipperusercode))},{key:'assigneddate',title:'Ngày phân công',render:t=>esc(date(t.assigneddate))},{key:'taskstatus',title:'Trạng thái',render:t=>tag(t.taskstatus)}],{status:t=>t.taskstatus,search:t=>`${t.deliverytaskcode} ${t.parcelcode} ${t.shipperusercode}`,dateValue:t=>t.assigneddate})}</div>`;
}

function returnsPage(id) {
  const rows=state.returns.filter(r=>inScope(state,user,parcelOf(r.parcelcode)));
  if(id){const r=rows.find(x=>x.returnrequestcode===id);if(!r)return denied();const p=parcelOf(r.parcelcode),s=shipmentOf(r.shipmentcode);
    const pendingHandover=state.returnHandovers.find(h=>h.returnrequestcode===id&&h.handoverstatus==='PENDING');
    const actions=user.role==='MANAGER'&&r.returnstatus==='REQUESTED'?`${runBtn('Duyệt hoàn','decideReturn',{returnrequestcode:id,decision:'APPROVED'},'primary',`Duyệt yêu cầu ${id} cho kiện ${r.parcelcode}? Luồng giao chiều đi sẽ dừng.`)}${runBtn('Từ chối','decideReturn',{returnrequestcode:id,decision:'REJECTED'},'danger',`Từ chối yêu cầu hoàn ${id}?`)}`:user.role==='WAREHOUSE'&&r.returnstatus==='AT_RETURN_FACILITY'&&user.facilities.includes(r.returnfacilitycode)?(pendingHandover?btn('Xác nhận bàn giao hoàn','confirmReturnHandover',pendingHandover.returnhandovercode,'primary'):btn('Lập phiếu bàn giao hoàn','createReturnHandover',id,'primary')):'';
    const transportGuide=['APPROVED','IN_TRANSIT'].includes(r.returnstatus)&&['WAREHOUSE','DISPATCH','MANAGER'].includes(user.role)?'<div class="section notice">Vận chuyển hoàn qua chuyến: phân loại kiện theo kho nhận hoàn, gán vào chuyến đúng chặng rồi xếp, xuất và đối chiếu nhận. <a href="#inventory">Mở tồn kho & phân loại</a> · <a href="#trips">Mở chuyến vận tải</a></div>':'';

    const cancelAction=['REQUESTED','APPROVED'].includes(r.returnstatus)&&['SHOP','DISPATCH','MANAGER'].includes(user.role)?btn('Hủy yêu cầu hoàn','cancelReturn',id,'danger'):'';
    const retainedTrips=state.trips.filter(t=>t.parcels.some(tp=>tp.parcelcode===r.parcelcode&&['ASSIGNED','LOADED'].includes(tp.parceltripstatus)));
    const cancellationGuide=r.returnstatus==='CANCELLED'&&retainedTrips.length?`<div class="section notice">Yêu cầu hoàn đã hủy. Kiện còn trong danh sách chuyến; kho phải xác nhận dỡ kiện đã xếp, rồi điều phối bỏ kiện khỏi chuyến trước khi phân công giao lại.${canView(user,'trips',state)?' '+retainedTrips.map(t=>link('trips',t.tripcode)).join(' · '):''}</div>`:'';

    return head('Chi tiết yêu cầu hoàn','Chỉ hoàn tất khi người nhận xác nhận bàn giao thực tế.',actions+cancelAction)+transportGuide+cancellationGuide+`<div class="detail-header"><h2 class="mono">${esc(id)}</h2>${tag(r.returnstatus)}</div><div class="section cols-2">${panel('Yêu cầu',infoGrid([['Vận đơn',link('shipments',r.shipmentcode)],['Kiện',copy(r.parcelcode)],['Shop',esc(shopName(s.shopcode))],['Lý do',esc(r.returnreason)],['Kho nhận hoàn',esc(facilityName(r.returnfacilitycode))],['Người nhận',esc(r.returnrecipienttype)],['Địa chỉ',fmt(r.returnaddress)],['Phí hoàn',esc(money(r.returnfee))],['Bên trả phí',esc(label(r.returnfeepayer))]]))}${panel('Xử lý',infoGrid([['Trạng thái kiện',tag(p.parcelstatus)],['Người tạo',esc(userName(r.createdbyusercode))],['Ngày tạo',esc(date(r.createdat))],['Người duyệt',esc(userName(r.approvedbyusercode))],['Ngày duyệt',esc(date(r.approvedat))],['Bàn giao',state.returnHandovers.filter(x=>x.returnrequestcode===id).map(x=>`${tag(x.handoverstatus)} ${esc(date(x.handedoverat))} · ${esc(x.receivedbyname)}`).join('<br>')||'Chưa có']]))}</div><div class="section">${panel('Hành trình kiện',timeline(state.tracking.filter(e=>e.parcelcode===r.parcelcode)))}</div>`;
  }
  return head('Hoàn hàng','Tạo yêu cầu, phê duyệt, vận chuyển ngược và bàn giao thực tế.',user.role==='SHOP'||user.role==='DISPATCH'?btn('Tạo yêu cầu hoàn','createReturn','','primary'):'')+table(rows,[{key:'returnrequestcode',title:'Mã yêu cầu',render:r=>link('returns',r.returnrequestcode)},{key:'parcelcode',title:'Kiện',render:r=>copy(r.parcelcode)},{key:'returnreason',title:'Lý do',render:r=>esc(r.returnreason)},{key:'returnfacilitycode',title:'Kho nhận',render:r=>esc(facilityName(r.returnfacilitycode))},{key:'createdat',title:'Ngày tạo',render:r=>esc(date(r.createdat))},{key:'returnstatus',title:'Trạng thái',render:r=>tag(r.returnstatus)}],{status:r=>r.returnstatus,search:r=>`${r.returnrequestcode} ${r.parcelcode} ${r.shipmentcode} ${r.returnreason}`,dateValue:r=>r.createdat});
}

function incidentsPage(id) {
  const rows=visibleByParcel(state,user,state.incidents);
  if(id){const i=rows.find(x=>x.incidentcode===id);if(!i)return denied();return head('Chi tiết sự cố','Giữ lịch sử xử lý và cảnh báo khi sự cố chặn luồng.',(['WAREHOUSE','DISPATCH','MANAGER'].includes(user.role)&&i.incidentstatus!=='CLOSED'?btn('Cập nhật xử lý','updateIncident',id,'primary'):''))+`<div class="detail-header"><h2 class="mono">${esc(id)}</h2>${tag(i.incidentstatus)}${i.blocksflow?'<span class="tag red">Chặn luồng</span>':''}</div><div class="section cols-2">${panel('Thông tin sự cố',infoGrid([['Kiện',copy(i.parcelcode)],['Loại sự cố',esc(i.incidenttype)],['Mô tả',esc(i.description)],['Người báo',esc(userName(i.reportedbyusercode))],['Thời điểm',esc(date(i.reportedat))]]))}${panel('Xử lý',infoGrid([['Người được giao',esc(userName(i.assignedusercode))],['Kết quả',fmt(i.resolution)],['Người xử lý',esc(userName(i.resolvedbyusercode))],['Thời điểm',esc(date(i.resolvedat))]]))}</div>`}
  return head('Sự cố','Ghi nhận, phân công và xử lý các vấn đề ảnh hưởng hành trình kiện.',btn('Báo sự cố','createIncident','','primary'))+table(rows,[{key:'incidentcode',title:'Mã sự cố',render:i=>link('incidents',i.incidentcode)},{key:'parcelcode',title:'Kiện',render:i=>copy(i.parcelcode)},{key:'incidenttype',title:'Loại',render:i=>esc(i.incidenttype)},{key:'reportedat',title:'Thời điểm',render:i=>esc(date(i.reportedat))},{key:'blocksflow',title:'Chặn luồng',render:i=>i.blocksflow?'<span class="tag red">Có</span>':'Không'},{key:'incidentstatus',title:'Trạng thái',render:i=>tag(i.incidentstatus)}],{status:i=>i.incidentstatus,search:i=>`${i.incidentcode} ${i.parcelcode} ${i.incidenttype} ${i.description}`,dateValue:i=>i.reportedat});
}

function codPage(id) {
  const rows=state.codTransactions.filter(c=>user.role==='SHIPPER'?c.shipperusercode===user.usercode:true);
  if(id){const c=rows.find(x=>x.codtransactioncode===id);if(!c)return denied();return head('Chi tiết COD','COD được ghi nhận một lần ở cấp vận đơn sau khi giao đủ kiện.')+`<div class="detail-header"><h2 class="mono">${esc(id)}</h2>${tag(c.collectionstatus)}</div><div class="section cols-2">${panel('Giao dịch',infoGrid([['Vận đơn',link('shipments',c.shipmentcode)],['Nhiệm vụ giao',link('deliveries',c.deliverytaskcode)],['Lần giao',esc(c.deliveryattemptcode)],['Shipper',esc(userName(c.shipperusercode))],['Phương thức',esc(c.collectionmethod)],['Thời điểm thu',esc(date(c.collectedat))]]))}${panel('Số tiền',infoGrid([['Cần thu',esc(money(c.amountrequired))],['Thực thu',esc(money(c.amountcollected))],['Đã phân bổ nộp',esc(money(state.cashHandovers.flatMap(h=>h.details).filter(d=>d.codtransactioncode===id).reduce((n,d)=>n+Number(d.allocatedamount),0)))]]))}</div>`}
  return head('Giao dịch COD','Theo dõi COD theo vận đơn. Đơn COD bằng 0 không tạo giao dịch.')+table(rows,[{key:'codtransactioncode',title:'Mã COD',render:c=>link('cod',c.codtransactioncode)},{key:'shipmentcode',title:'Vận đơn',render:c=>link('shipments',c.shipmentcode)},{key:'shipperusercode',title:'Shipper',render:c=>esc(userName(c.shipperusercode))},{key:'amountrequired',title:'Cần thu',render:c=>esc(money(c.amountrequired))},{key:'amountcollected',title:'Thực thu',render:c=>esc(money(c.amountcollected))},{key:'collectedat',title:'Thời điểm',render:c=>esc(date(c.collectedat))},{key:'collectionstatus',title:'Trạng thái',render:c=>tag(c.collectionstatus)}],{status:c=>c.collectionstatus,search:c=>`${c.codtransactioncode} ${c.shipmentcode} ${c.shipperusercode}`,dateValue:c=>c.collectedat});
}

function cashPage(id) {
  const rows=state.cashHandovers.filter(h=>user.role==='SHIPPER'?h.shipperusercode===user.usercode:true);
  if(id){const h=rows.find(x=>x.cashhandovercode===id);if(!h)return denied();return head('Chi tiết nộp tiền','Số nộp và phần phân bổ được lưu trên từng giao dịch COD.',user.role==='ACCOUNTANT'&&h.handoverstatus==='SUBMITTED'?runBtn('Xác nhận khoản nộp','confirmCash',{cashhandovercode:id},'primary',`Xác nhận khoản nộp ${id} với số thực nộp ${money(h.amountsubmitted)}?`):'')+`<div class="detail-header"><h2 class="mono">${esc(id)}</h2>${tag(h.handoverstatus)}</div><div class="section cols-2">${panel('Lần nộp',infoGrid([['Shipper',esc(userName(h.shipperusercode))],['Phải nộp',esc(money(h.amountrequired))],['Thực nộp',esc(money(h.amountsubmitted))],['Chênh lệch',esc(money(h.discrepancyamount))],['Thời điểm',esc(date(h.submittedat))],['Người xác nhận',esc(userName(h.confirmedbyusercode))]]))}${panel('Phân bổ',h.details.map(d=>`<div class="queue-row">${link('cod',d.codtransactioncode)}<strong>${esc(money(d.allocatedamount))}</strong></div>`).join(''))}</div>`}
  return head('Nộp tiền COD','Shipper ghi nhận khoản nộp; kế toán xác nhận hoặc ghi nhận chênh lệch.',user.role==='SHIPPER'?btn('Tạo lần nộp','createCash','','primary'):'')+table(rows,[{key:'cashhandovercode',title:'Mã nộp',render:h=>link('cash',h.cashhandovercode)},{key:'shipperusercode',title:'Shipper',render:h=>esc(userName(h.shipperusercode))},{key:'amountrequired',title:'Phải nộp',render:h=>esc(money(h.amountrequired))},{key:'amountsubmitted',title:'Thực nộp',render:h=>esc(money(h.amountsubmitted))},{key:'discrepancyamount',title:'Chênh lệch',render:h=>esc(money(h.discrepancyamount))},{key:'handoverstatus',title:'Trạng thái',render:h=>tag(h.handoverstatus)}],{status:h=>h.handoverstatus,search:h=>`${h.cashhandovercode} ${h.shipperusercode}`,dateValue:h=>h.submittedat});
}

function settlementsPage(id) {
  const rows=state.settlements.filter(s=>user.role==='SHOP'?user.shops.includes(s.shopcode):true);
  if(id){const s=rows.find(x=>x.settlementcode===id);if(!s)return denied();const t=settlementTotals(s);
    const actions=user.role==='ACCOUNTANT'&&s.settlementstatus==='DRAFT'?runBtn('Gửi duyệt','submitSettlement',{settlementcode:id},'primary',`Gửi đợt đối soát ${id} để Quản lý duyệt?`):user.role==='MANAGER'&&s.settlementstatus==='PENDING_APPROVAL'?runBtn('Duyệt đối soát','approveSettlement',{settlementcode:id},'primary',`Duyệt đợt ${id} với số phải trả Shop ${money(t.amountpayable)}?`):user.role==='ACCOUNTANT'&&s.settlementstatus==='APPROVED'?(s.payout?.status==='PENDING'?runBtn('Kiểm tra giao dịch','checkPayout',{settlementcode:id},'primary'):runBtn(t.amountpayable?'Mô phỏng chuyển khoản':'Hoàn tất đối soát','markSettlementPaid',{settlementcode:id},'primary',`Mô phỏng chi ${money(t.amountpayable)} cho ${id}? Không chuyển tiền thật.`)):['SHOP','ACCOUNTANT'].includes(user.role)&&['DRAFT','PENDING_APPROVAL','APPROVED'].includes(s.settlementstatus)&&s.payout?.status!=='PENDING'?btn('Báo tranh chấp','disputeSettlement',id):'';
    return head('Chi tiết đối soát','COD, phí Shop chịu và số tiền ròng theo từng vận đơn.',actions)+`${s.payout?`<div class="notice">Mô phỏng ngân hàng · ${esc(({SUCCEEDED:'Thành công',PENDING:'Chờ xác minh',FAILED:'Thất bại, có thể thử lại'})[s.payout.status])} · ${esc(s.payout.reference)} · ${esc(money(s.payout.amount))}. Không chuyển tiền thật.</div>`:''}<div class="detail-header"><h2 class="mono">${esc(id)}</h2>${tag(s.settlementstatus)}</div><div class="detail-sub"><span>${esc(shopName(s.shopcode))}</span><span>Kỳ ${esc(s.settlementperiod)}</span><span>Người duyệt: ${esc(userName(s.approvedbyusercode))}</span></div><div class="section summary-strip">${[['Tổng COD',t.totalcod],['Khấu trừ',t.feesdeductions],['Phải trả Shop',t.amountpayable],['Shop còn phải trả',t.shopreceivable]].map(([k,v])=>`<div class="summary-item"><small>${esc(k)}</small><strong>${esc(money(v))}</strong></div>`).join('')}</div><div class="section">${panel('Chi tiết vận đơn',`<div class="table-wrap"><table class="data-table"><thead><tr><th class="cell-code">Vận đơn</th><th class="cell-number">COD</th><th class="cell-number">Phí vận chuyển</th><th class="cell-number">Phí hoàn</th><th class="cell-number">Khác</th></tr></thead><tbody>${s.details.map(d=>`<tr><td class="cell-code" data-label="Vận đơn">${link('shipments',d.shipmentcode)}</td><td class="cell-number" data-label="COD">${esc(money(d.codincludedamount))}</td><td class="cell-number" data-label="Phí vận chuyển">${esc(money(d.shippingfeededuction))}</td><td class="cell-number" data-label="Phí hoàn">${esc(money(d.returnfeededuction))}</td><td class="cell-number" data-label="Khác">${esc(money(d.otherdeduction))}</td></tr>`).join('')}</tbody></table></div>`,'')}</div>${s.disputereason?`<div class="section notice">Lý do tranh chấp: ${esc(s.disputereason)}</div>`:''}`;
  }
  return head('Đối soát Shop','Lập đợt, duyệt và ghi nhận thanh toán.',user.role==='ACCOUNTANT'?btn('Tạo đợt đối soát','createSettlement','','primary'):'')+table(rows,[{key:'settlementcode',title:'Mã đợt',render:s=>link('settlements',s.settlementcode)},{key:'shopcode',title:'Shop',render:s=>esc(shopName(s.shopcode))},{key:'settlementperiod',title:'Kỳ',render:s=>esc(s.settlementperiod)},{key:'totalcod',title:'Tổng COD',render:s=>esc(money(settlementTotals(s).totalcod))},{key:'feesdeductions',title:'Khấu trừ',render:s=>esc(money(settlementTotals(s).feesdeductions))},{key:'amountpayable',title:'Phải trả Shop',render:s=>esc(money(settlementTotals(s).amountpayable))},{key:'settlementstatus',title:'Trạng thái',render:s=>tag(s.settlementstatus)}],{status:s=>s.settlementstatus,search:s=>`${s.settlementcode} ${s.shopcode} ${s.settlementperiod}`});
}

function kpiStrip(m) {
  if (m?.completed == null) return '';
  const pct = n => n == null ? '—' : n.toLocaleString('vi-VN')+'%';
  return `<div class="section summary-strip">${[
    ['Tỷ lệ giao thành công',pct(m.deliveryRate),m.delivered+' / '+m.completed+' đơn đã kết thúc, trừ đơn hủy'],
    ['Giao đúng hạn',pct(m.onTimeRate),m.onTime+' / '+m.slaEligible+' đơn giao đủ có thông tin SLA'],
    ['Đơn quá hạn',m.overdue,'Đang xử lý, đã qua hạn giao']
  ].map(([k,v,h])=>`<div class="summary-item"><small>${esc(k)}</small><strong>${esc(v)}</strong><p>${esc(h)}</p></div>`).join('')}</div>`;
}

function reportsPage() {
  if (!summary) return head('Báo cáo quản lý','Đang tải số liệu…');
  const r=summary;
  const amounts = (title,rows)=>panel(title,infoGrid(rows.map(([k,n,isMoney])=>[k,esc(isMoney?money(n):String(n))])));
  const controls=`<form class="dashboard-tools" data-report-filter><div class="field"><label for="report-from">Từ ngày</label><input id="report-from" name="from" type="date" value="${attr(reportFilters.from)}"></div><div class="field"><label for="report-to">Đến ngày</label><input id="report-to" name="to" type="date" value="${attr(reportFilters.to)}"></div><button class="btn primary">Áp dụng</button></form>`;
  return head('Báo cáo quản lý','Theo ngày tạo vận đơn, giờ Việt Nam. Hạn giao tính từ lúc tạo đơn.')+controls+kpiStrip(r.kpi)
    +`<div class="section cols-2">${amounts('Vận hành',[['Vận đơn',r.shipments],['Đã giao đủ kiện',r.delivered],['Kiện đã hoàn',r.returnedParcels],['Kiện trong kho',r.inventoryParcels]])}
    ${r.codCollected==null?'':amounts('COD và nộp tiền',[['COD đã thu',r.codCollected,true],...(r.cashSubmitted==null?[]:[['Tiền đã nộp',r.cashSubmitted,true],['Lần nộp đã xác nhận',r.cashConfirmedCount]])])}
    ${r.settlementCount==null?'':amounts('Đối soát liên quan (toàn đợt)',[['Số đợt',r.settlementCount],['Đã duyệt',r.settlementApprovedCount],['Đã quyết toán',r.settlementPaidAmount,true]])}
    ${panel('Phân bố trạng thái kiện',Object.entries(r.parcelStatusDistribution).map(([k,v])=>`<div class="queue-row">${tag(k)}<strong>${v} kiện</strong></div>`).join('')||empty())}</div>`;
}

function usersPage() {
  return head('Tài khoản người dùng','Tài khoản được lưu trên PostgreSQL và đăng nhập qua backend.',btn('Tạo tài khoản','createUser','','primary'))+(accountError?`<div class="error-box">${esc(accountError)}</div>`:'')+table(accountUsers,[{key:'usercode',title:'Mã',render:u=>`<span class="mono">${esc(u.usercode)}</span>`},{key:'fullname',title:'Họ tên',render:u=>esc(u.fullname)},{key:'username',title:'Tên đăng nhập',render:u=>`<span class="mono">${esc(u.username)}</span>`},{key:'role',title:'Nhóm người dùng',render:u=>esc((u.roles || [u.role]).map(role).join(' / '))},{key:'accountstatus',title:'Trạng thái',render:u=>tag(u.accountstatus)},{key:'actions',title:'Thao tác',render:u=>`<div class="inline-actions">${u.usercode!==user.usercode?btn('Đổi vai trò','changeRole',u.usercode,'small'):''}${btn('Đặt lại mật khẩu','resetPassword',u.usercode,'small')}${u.usercode!==user.usercode?runBtn(u.accountstatus==='ACTIVE'?'Khóa':'Mở','toggleUser',{usercode:u.usercode},'small',`${u.accountstatus==='ACTIVE'?'Khóa':'Mở'} tài khoản ${u.username}?`):''}</div>`}],{status:u=>u.accountstatus,search:u=>`${u.usercode} ${u.username} ${u.fullname} ${u.role}`});
}
function permissionsPage() {
  const pages=Object.keys(PAGE_ACCESS).filter(x=>x!=='tracking'); const roles=Object.keys(ROLE_NAMES);
  return head('Vai trò & quyền','Quyền xem phân hệ được lưu trên backend.')+`<div class="notice">Bảng này bật hoặc tắt quyền xem trong phạm vi vai trò hiện có; quyền thao tác còn tuân theo vai trò nghiệp vụ.</div>${accountError?`<div class="error-box">${esc(accountError)}</div>`:''}<div class="section panel"><div class="table-wrap"><table class="data-table"><thead><tr><th>Phân hệ</th>${roles.map(r=>`<th>${esc(role(r))}</th>`).join('')}</tr></thead><tbody>${pages.map(p=>`<tr><td><strong>${esc(pageTitle(p))}</strong></td>${roles.map(r=>{const baseline=PAGE_ACCESS[p].includes(r),allowed=baseline&&accountRoles.find(x=>x.rolecode===r)?.pages.includes(p);return `<td><label class="center"><input type="checkbox" data-permission="${attr(p)}" data-role="${attr(r)}" ${allowed?'checked':''} ${baseline?'':'disabled'} aria-label="${attr(role(r)+' xem '+pageTitle(p))}"></label></td>`}).join('')}</tr>`).join('')}</tbody></table></div></div>`;
}
function scopesPage() {
  const catalogs=[['Shop','saveShop','shopcode','shopname',state.shops],['Kho','saveFacility','facilitycode','facilityname',state.facilities],['Vùng phục vụ','saveServiceArea','serviceareacode','provincecode',state.serviceAreas],['Tuyến','saveRoute','routecode','sourcefacilitycode',state.routes],['Phương tiện','saveVehicle','vehiclecode','vehicletype',state.vehicles]];
  const catalogHtml=catalogs.map(([title,action,key,name,rows])=>panel(title,`<div class="stack">${rows.length?rows.map(row=>`<div class="queue-row"><div><strong class="mono">${esc(row[key])}</strong><small>${esc(row[name]||'')}</small></div>${btn('Sửa',action,row[key],'small')}</div>`).join(''):empty('Chưa có dữ liệu','Tạo bản ghi đầu tiên để bắt đầu vận hành.')}</div>`,btn('Thêm',action,'','small'))).join('');
  return head('Phạm vi dữ liệu','Tạo danh mục và liên kết tài khoản với Shop, kho, vùng phục vụ.')+`${accountError?`<div class="error-box">${esc(accountError)}</div>`:''}<div class="section cols-2">${catalogHtml}</div><div class="section"><h2>Phạm vi tài khoản</h2>${table(accountUsers,[{key:'usercode',title:'Mã',render:u=>esc(u.usercode)},{key:'fullname',title:'Tài khoản',render:u=>esc(u.fullname)},{key:'role',title:'Vai trò',render:u=>esc((u.roles || [u.role]).map(role).join(' / '))},{key:'shops',title:'Shop',render:u=>esc(u.shops.join(', ')||'—')},{key:'facilities',title:'Kho',render:u=>esc(u.facilities.join(', ')||'—')},{key:'areas',title:'Khu vực',render:u=>esc((u.serviceareacodes||u.areas).join(', ')||'—')},{key:'actions',title:'Thao tác',render:u=>btn('Chỉnh phạm vi','setScope',u.usercode,'small')}],{search:u=>`${u.usercode} ${u.username} ${u.fullname} ${u.shops.join(' ')} ${u.facilities.join(' ')}`})}</div>`;
}
function pageTitle(p){return ({overview:'Dashboard vận hành',shipments:'Vận đơn',pickups:'Lấy hàng',warehouse:'Tiếp nhận kho',inventory:'Tồn kho',trips:'Chuyến vận tải',deliveries:'Giao hàng',returns:'Hoàn hàng',incidents:'Sự cố',cod:'COD',cash:'Nộp tiền',settlements:'Đối soát',reports:'Báo cáo',users:'Tài khoản',permissions:'Vai trò & quyền',scopes:'Phạm vi'})[p]||p}
function denied() {return head('Không có quyền truy cập','Tài khoản này không thể xem dữ liệu hoặc phân hệ được yêu cầu.')+`<div class="error-box">Dữ liệu nằm ngoài phạm vi hoặc mã không tồn tại. <a href="#overview">Về tổng quan</a></div>`}

function field(name,title,value='',opts={}) {
  const required=opts.required?'required':''; const full=opts.full?'full':''; const fieldId=`field-${name}`;
  let input;
  if(opts.options) input=`<select id="${attr(fieldId)}" name="${attr(name)}" ${required}>${options(opts.options,value)}</select>`;
  else if(opts.type==='textarea') input=`<textarea id="${attr(fieldId)}" name="${attr(name)}" ${required} placeholder="${attr(opts.placeholder||'')}">${esc(value)}</textarea>`;
  else input=`<input id="${attr(fieldId)}" name="${attr(name)}" type="${attr(opts.type||'text')}" value="${attr(value)}" ${required} ${opts.min!=null?`min="${attr(opts.min)}"`:''} ${opts.minlength?`minlength="${attr(opts.minlength)}"`:''} ${opts.step?`step="${attr(opts.step)}"`:''} placeholder="${attr(opts.placeholder||'')}">`;
  return `<div class="field ${full}"><label for="${attr(fieldId)}">${esc(title)}${opts.required?' <span class="req">*</span>':''}</label>${input}${opts.help?`<small>${esc(opts.help)}</small>`:''}</div>`;
}
const measurementLabels = {
  weight: 'Khối lượng thực tế (kg)', length: 'Dài thực tế (cm)',
  width: 'Rộng thực tế (cm)', height: 'Cao thực tế (cm)'
};
function receiptMeasurements() {
  return field('measurementreason','Kiểm tra kiện','STANDARD',{full:true,options:[
    ['STANDARD','Kiện thường, đúng khai báo — có thể bỏ qua cân đo'],
    ['BULKY','Hàng cồng kềnh'],['MISMATCH','Sai lệch thông tin khai báo']
  ]}) + '<div class="field full" data-measurement-hint aria-live="polite"></div>' +
    Object.entries(measurementLabels).map(([key,label]) =>
      field('actual'+key,label,'',{type:'number',min:0.01,step:'0.01'})).join('');
}
function updateReceiptMeasurements() {
  const form = dialog.querySelector('#modal-form');
  const reason = form?.elements?.measurementreason;
  if (!reason) return;
  const enabled = ['MATCHED','DAMAGED'].includes(form.elements.reconciliationresult.value);
  const parcel = parcelOf(form.elements.parcelcode.value.trim().toUpperCase());
  const entries = Object.keys(measurementLabels).map(key => [key,form.elements['actual'+key]]);
  const mismatch = entries.some(([key,input]) => input.value && parcel?.[key] != null && Number(input.value) !== Number(parcel[key]));
  const required = enabled && (reason.value !== 'STANDARD' || mismatch);
  const sizing = enabled && parcel?.length == null && entries.some(([key,input]) => key !== 'weight' && input.value);
  const hint = form.querySelector('[data-measurement-hint]');
  hint.style.display = enabled ? '' : 'none';
  hint.textContent = required
    ? (mismatch ? 'Số đo khác khai báo. ' : '') + 'Nhập đủ khối lượng và ba kích thước trước khi nhận.'
    : sizing ? 'Nhập đủ dài, rộng và cao hoặc để trống cả ba.'
    : 'Có thể để trống cả bốn ô. Hệ thống sẽ dùng thông tin Shop khai báo.';
  reason.disabled = !enabled;
  reason.closest('.field').style.display = enabled ? '' : 'none';
  for (const [key,input] of entries) {
    input.disabled = !enabled;
    input.required = required || (sizing && key !== 'weight');
    input.closest('.field').style.display = enabled ? '' : 'none';
    input.labels[0].textContent = measurementLabels[key] + (input.required ? ' *' : '');
  }
}
const section = title => `<div class="form-section">${esc(title)}</div>`;
const shopOptions=()=>state.shops.map(x=>[x.shopcode,`${x.shopcode} · ${x.shopname}`]);
const facilityOptions=()=>state.facilities.map(x=>[x.facilitycode,`${x.facilitycode} · ${x.facilityname}`]);
const assignedFacilityOptions=()=>facilityOptions().filter(([code])=>user.role==='ADMIN'||user.facilities.includes(code));
const parcelOptions=rows=>rows.map(x=>[x.parcelcode,`${x.parcelcode} · ${x.shipmentcode}`]);
const pickupResults=task=>{const rows=(state.pickupTaskParcels||[]).filter(p=>p.pickuptaskcode===task.pickuptaskcode);return rows.length?rows:(task.parcelcodes||[]).map(parcelcode=>({parcelcode,pickupresult:task.pickupresult||null,note:task.note||''}));};
const pickupEligibleParcels=shipmentcode=>state.parcels.filter(p=>p.shipmentcode===shipmentcode&&['CREATED','PICKUP_ASSIGNED'].includes(p.parcelstatus)&&!state.pickupTasks.some(t=>pickupResults(t).some(x=>x.parcelcode===p.parcelcode&&(x.pickupresult==='SUCCESS'||['ASSIGNED','IN_PROGRESS'].includes(t.taskstatus)))));
const activeFacility=code=>state.facilities.some(f=>f.facilitycode===code&&(f.operatingstatus||'ACTIVE')==='ACTIVE');
const coveredFacilities=(shipment,type)=>{const province=shipment?.[type==='PICKUP'?'pickupprovincecode':'deliveryprovincecode'],district=shipment?.[type==='PICKUP'?'pickupdistrictcode':'deliverydistrictcode'];const areas=(state.serviceAreas||[]).filter(a=>a.serviceareastatus==='ACTIVE'&&[type,'BOTH'].includes(a.serviceareatype)&&a.provincecode===province&&(a.districtcode===district||!a.districtcode));const exact=areas.filter(a=>a.districtcode===district&&!!district),selected=exact.length?exact:areas;return state.facilities.filter(f=>activeFacility(f.facilitycode)&&user.facilities.includes(f.facilitycode)&&selected.some(a=>a.facilitycode===f.facilitycode));};
const pickupFacilityOptions=shipmentcode=>coveredFacilities(shipmentOf(shipmentcode),'PICKUP').map(f=>[f.facilitycode,`${f.facilitycode} · ${f.facilityname}`]);
const pickupWorkerOptions=(shipmentcode,facilitycode)=>accountUsers.filter(x=>(x.role==='PICKUP'||(x.role==='SHIPPER'&&x.pickupenabled))&&x.accountstatus==='ACTIVE'&&activeFacility(facilitycode)&&x.facilities.includes(facilitycode)&&x.areas.includes(shipmentOf(shipmentcode)?.pickupprovincecode)).map(x=>[x.usercode,`${x.usercode} · ${x.fullname}`]);
const deliveryParcels=()=>visibleParcels(state,user).filter(x=>x.parcelstatus==='AT_DESTINATION'&&x.currentfacilitycode===x.finalfacilitycode&&coveredFacilities(shipmentOf(x.shipmentcode),'DELIVERY').some(f=>f.facilitycode===x.finalfacilitycode)&&!state.returns.some(r=>r.parcelcode===x.parcelcode&&!['REJECTED','CANCELLED'].includes(r.returnstatus))&&!state.deliveryTasks.some(t=>t.parcelcode===x.parcelcode&&['ASSIGNED','IN_PROGRESS'].includes(t.taskstatus)));
const deliveryWorkerOptions=parcelcode=>{const p=parcelOf(parcelcode),s=p&&shipmentOf(p.shipmentcode);return accountUsers.filter(x=>x.role==='SHIPPER'&&x.accountstatus==='ACTIVE'&&activeFacility(p?.finalfacilitycode)&&x.facilities.includes(p?.finalfacilitycode)&&x.areas.includes(s?.deliveryprovincecode)).map(x=>[x.usercode,`${x.usercode} · ${x.fullname}`]);};
function roleFields(account) {
  const selected = account?.roles || [account?.role || 'SHOP'];
  return `<fieldset class="field full role-options"><legend>Vai trò <span class="req">*</span></legend>
    ${Object.entries(ROLE_NAMES).map(([code,name]) =>
      `<label><input type="checkbox" name="roles" value="${attr(code)}" ${selected.includes(code)?'checked':''}> ${esc(name)}</label>`).join('')}
    <small data-role-summary></small></fieldset>`;
}

function bindBusinessRules(form, action) {
  if (!form?.elements) return;
  const fields = form.elements;
  function required(input, value) {
    input.required = value;
    const label = input.labels[0];
    if (!value) label.querySelector('.req')?.remove();
    else if (!label.querySelector('.req')) label.insertAdjacentHTML('beforeend',' <span class="req">*</span>');
  }
  function refresh() {
    if (action === 'deliveryResult') {
      const failed = fields.deliveryresult.value === 'FAILED';
      const amount = fields.amountcollected;
      if (failed && !amount.readOnly) {
        amount.dataset.previous = amount.value;
        amount.value = '0';
      } else if (!failed && amount.readOnly) amount.value = amount.dataset.previous || '0';
      amount.readOnly = failed;
      required(amount, !failed);
      fields.collectionmethod.disabled = failed;
      fields.deliveryproof.disabled = failed;
      fields.failurereason.disabled = !failed;
      required(fields.deliveryproof, !failed);
      required(fields.failurereason, failed);
      amount.closest('.field').querySelector('small').textContent = failed
        ? 'Giao thất bại không thu tiền.' : 'Nhập số tiền đã thu cho kiện này.';
    }
    if (action === 'pickupResult') {
      for (const input of form.querySelectorAll('[name^="pickupresult:"]')) {
        required(fields.namedItem(input.name.replace('pickupresult:', 'pickupnote:')), input.value === 'FAILED');
      }
    }
    if (action === 'confirmReturnHandover') required(fields.receivedbyname, fields.handoverstatus.value === 'CONFIRMED');
    if (action === 'updateIncident') required(fields.resolution, ['RESOLVED','CLOSED'].includes(fields.incidentstatus.value));
    if (action === 'saveShop') {
      const active = fields.cooperationstatus.value === 'ACTIVE';
      for (const name of ['contactname','contactphone','defaultpickupaddress']) required(fields[name], active);
      fields.contactphone.setCustomValidity(active && !/^0\d{9}$/.test(fields.contactphone.value.trim()) ? 'Nhập 10 chữ số bắt đầu bằng 0.' : '');
    }
    if (action === 'createTrip') {
      const start = fields.scheduleddeparture.valueAsNumber, end = fields.scheduledarrival.valueAsNumber;
      fields.scheduledarrival.setCustomValidity(end <= start ? 'Giờ đến phải sau giờ đi.' : '');
    }
    if (action === 'createUser' || action === 'changeRole') {
      const boxes = [...form.querySelectorAll('input[name=roles]')];
      const removed = boxes.filter(x=>x.defaultChecked && !x.checked).map(x=>role(x.value));
      boxes[0].setCustomValidity(boxes.some(x=>x.checked) ? '' : 'Chọn ít nhất một vai trò.');
      form.querySelector('[data-role-summary]').textContent = action === 'changeRole' && removed.length
        ? 'Sẽ bỏ quyền ' + removed.join(', ') + '.' : 'Có thể chọn nhiều vai trò và chuyển sau khi đăng nhập.';
    }
    const pass = fields.newPassword || fields.password;
    if (pass && pass.type === 'password') {
      pass.setCustomValidity(Array.from(pass.value).length < 12 || new TextEncoder().encode(pass.value).length > 72
        ? 'Mật khẩu cần ít nhất 12 ký tự và không quá 72 byte UTF-8.' : '');
    }
  }
  form.addEventListener('input',refresh);
  form.addEventListener('change',refresh);
  refresh();
}

function modalSpec(type,id) {
  let fields='', title='', action=type, payload={}; const p=parcelOf(id);
  switch(type){
    case 'createShipment': {
      title='Tạo vận đơn';
      const shop=find(state.shops,'shopcode',user.shops[0]);
      const profile=shop?.contactname && shop.contactphone && shop.defaultpickupaddress
        ? [shop.contactname,shop.contactphone,shop.defaultpickupaddress].map(esc).join(' · ')
        : 'Hồ sơ Shop chưa đủ thông tin. Nhờ quản trị viên cập nhật tên liên hệ, điện thoại và địa chỉ lấy hàng.';
      fields=`<div class="field full"><div class="hint"><strong>Người gửi từ hồ sơ Shop</strong><br>${profile}</div></div>`
        +field('receivername','Tên người nhận','',{required:true,placeholder:'Họ và tên'})
        +field('receiverphone','Số điện thoại người nhận','',{type:'tel',required:true,placeholder:'Di động hoặc máy bàn'})
        +field('receiveraddress','Địa chỉ giao hàng','',{required:true,full:true,placeholder:'Số nhà, đường, phường/xã, tỉnh/thành'})
        +field('parceldescription','Hàng hóa','',{required:true,full:true,placeholder:'Ví dụ 2 chiếc áo'})
        +field('weight','Khối lượng (kg)','',{type:'number',min:0.01,step:'0.01',required:true,placeholder:'0.5'})
        +field('codamount','Thu hộ COD (₫)','',{type:'number',min:0,step:1,required:true,placeholder:'Nhập 0 nếu không thu hộ'})
        +`<div class="field full"><div class="notice" data-quote aria-live="polite">Nhập địa chỉ và khối lượng để tạm tính cước. Shop trả phí, kho sẽ đo kích thước.</div></div>`;
      break;
    }
    case 'editShipment': {const s=shipmentOf(id);if(state.parcels.some(parcel=>parcel.shipmentcode===id && parcel.length===null)){title='Sửa người nhận';payload={shipmentcode:id};fields=field('receivername','Tên người nhận',s.receivername,{required:true})+field('receiverphone','Số điện thoại người nhận',s.receiverphone,{required:true})+field('receiveraddress','Địa chỉ giao hàng',s.receiveraddress,{required:true,full:true});break;}title=`Sửa vận đơn ${id}`;payload={shipmentcode:id};fields=`<div class="field full"><div class="hint">Chỉ sửa thông tin người nhận khi mọi kiện vẫn ở trạng thái mới tạo. Mã tỉnh/quận nhận được dùng đồng thời cho địa chỉ giao.</div></div>`+field('receivername','Tên người nhận',s.receivername,{required:true})+field('receiverphone','Điện thoại người nhận',s.receiverphone,{required:true})+field('receiverprovincecode','Tỉnh nhận / giao',s.receiverprovincecode,{required:true})+field('receiverdistrictcode','Quận/huyện nhận / giao',s.receiverdistrictcode,{required:true})+field('receiveraddress','Địa chỉ người nhận',s.receiveraddress,{required:true,full:true})+field('deliveryaddress','Địa chỉ giao',s.deliveryaddress,{required:true,full:true});break;}
    case 'createPickup': {
      title='Phân công lấy hàng';payload=id?{shipmentcode:id}:{};
      const shipments=state.shipments.filter(s=>pickupEligibleParcels(s.shipmentcode).length&&pickupFacilityOptions(s.shipmentcode).length),shipmentcode=id||shipments[0]?.shipmentcode,facilities=pickupFacilityOptions(shipmentcode);
      if(!id)fields+=field('shipmentcode','Vận đơn',shipmentcode,{options:shipments.map(s=>[s.shipmentcode,s.shipmentcode]),required:true});
      fields+=field('sourcefacilitycode','Kho nguồn',facilities[0]?.[0],{options:facilities,required:true})+field('assignedusercode','Nhân viên lấy','',{options:pickupWorkerOptions(shipmentcode,facilities[0]?.[0]),required:true})+field('scheduledpickuptime','Thời gian dự kiến','',{type:'datetime-local'})+'<div class="field full"><div class="hint">Chỉ phân công các kiện chưa lấy thành công và chưa thuộc nhiệm vụ lấy đang hoạt động.</div></div>';break;
    }
    case 'pickupResult': {
      const task=find(state.pickupTasks,'pickuptaskcode',id);title=`Kết quả lấy hàng ${id}`;payload={pickuptaskcode:id};
      fields=pickupResults(task).map(row=>section(`Kiện ${row.parcelcode}`)+(row.pickupresult==='SUCCESS'?`<div class="field full"><div class="hint">${esc(row.parcelcode)} · Đã lấy thành công${row.note?' · '+esc(row.note):''}</div></div>`:field(`pickupresult:${row.parcelcode}`,'Kết quả',row.pickupresult||'',{options:[['','Chưa ghi nhận'],['SUCCESS','Lấy thành công'],['FAILED','Không lấy được']]})+field(`pickupnote:${row.parcelcode}`,'Ghi chú/lý do',row.note||'',{type:'textarea',full:true,help:'Nếu thất bại, ghi rõ không gặp người gửi, bị từ chối hoặc lý do khác.'}))).join('');break;
    }
    case 'receiptConfirm':
    case 'closeReceivingSession': {
      const sources=receivingSources();
      let scanned=p?.parcelcode||'',selected='';
      if(id.startsWith('PICKUP:')||id.startsWith('TRIP:'))selected=id;
      else if(id.includes(':')){const [tripcode,parcelcode]=id.split(':');selected=`TRIP:${tripcode}`;scanned=parcelcode;}
      else if(scanned)selected=sources.find(source=>source.parcelcodes.includes(scanned))?.value||'';
      const source=sources.find(source=>source.value===selected);
      title=type==='receiptConfirm'?'Đối chiếu tiếp nhận':'Chốt kiểm đếm nguồn đến';
      fields=field('source','Nguồn bàn giao',selected,{options:[['','Chọn nhiệm vụ / chuyến'],...sources.map(source=>[source.value,`${source.code} · ${facilityName(source.facilitycode)}`])],required:true})+field('facilitycode','Kho nhận',source?.facilitycode||user.facilities[0],{options:state.facilities.filter(x=>user.facilities.includes(x.facilitycode)).map(x=>[x.facilitycode,x.facilityname]),required:true});
      if(type==='receiptConfirm')fields+=field('parcelcode','Mã kiện quét / nhập',scanned,{required:true,help:'Cho phép ghi nhận mã lạ; hệ thống không tự tạo kiện.'})+field('reconciliationresult','Kết quả đối chiếu','MATCHED',{options:['MATCHED','MISSING','EXTRA','WRONG_CODE','WRONG_FACILITY','DAMAGED','PENDING_REVIEW'].map(x=>[x,label(x)]),required:true})+field('parcelcondition','Tình trạng thực nhận','NORMAL',{options:[['NORMAL','Bình thường'],['DAMAGED','Hư hỏng']]})+receiptMeasurements()+field('discrepancydescription','Mô tả sai lệch','',{type:'textarea',full:true});
      else fields+='<div class="field full"><div class="notice">Chỉ chốt sau khi kiểm đếm xong. Kiện dự kiến chưa được nhận hợp lệ sẽ được ghi thiếu; trạng thái kiện không đổi.</div></div>';
      break;
    }
    case 'resolveReceipt': {
      const receipt=find(state.receipts,'warehousereceiptcode',id);title=`Xử lý sai lệch ${id}`;payload={warehousereceiptcode:id};
      fields=field('resolution','Kết quả xử lý','',{type:'textarea',full:true,required:true});
      if(receipt?.reconciliationresult==='PENDING_REVIEW'){fields+=field('reconciliationresult','Kết luận đối chiếu','',{options:[['','Chỉ ghi chú'],...(user.role==='MANAGER'?['MISSING','EXTRA','WRONG_CODE','WRONG_FACILITY']:['MATCHED','DAMAGED','MISSING','EXTRA','WRONG_CODE','WRONG_FACILITY']).map(x=>[x,label(x)])]})+field('parcelcode','Mã kiện xác minh',receipt.parcelcode||'',{help:'Mã hợp lệ sau xác minh; nhận khớp phải thuộc danh sách nguồn.'});
        if(user.role==='WAREHOUSE') fields+=receiptMeasurements();
      }
      else fields+='<div class="field full"><div class="hint">Ghi chú không đổi phiếu sai lệch thành nhận khớp. Kiện thiếu được tìm thấy phải đối chiếu tiếp nhận riêng.</div></div>';
      break;
    }
    case 'recordMeasurements': title=`Cân đo kiện ${id}`;payload={parcelcode:id};fields=field('actualweight','Khối lượng thực tế (kg)',p?.actualweight||p?.weight||'',{type:'number',min:0.01,step:'0.01',required:true})+field('actuallength','Dài thực tế (cm)',p?.actuallength||'',{type:'number',min:0.01,step:'0.01',required:true})+field('actualwidth','Rộng thực tế (cm)',p?.actualwidth||'',{type:'number',min:0.01,step:'0.01',required:true})+field('actualheight','Cao thực tế (cm)',p?.actualheight||'',{type:'number',min:0.01,step:'0.01',required:true});break;
    case 'sortParcel': title=`Phân loại kiện ${id}`;payload={parcelcode:id};fields='<div class="field full"><div class="hint">Hệ thống xác định kho đích từ tỉnh/quận giao và vùng phục vụ, rồi chọn chặng trên tuyến hoạt động. Hàng hoàn đi về kho nhận hoàn đã được duyệt.</div></div>'+field('storagelocation','Vị trí lưu tại kho',p?.storagelocation||'');break;
    case 'createTrip': title='Tạo chuyến vận tải';fields=field('routecode','Tuyến','',{options:state.routes.filter(r=>(r.routestatus||'ACTIVE')==='ACTIVE'&&user.facilities.includes(r.sourcefacilitycode)).map(r=>[r.routecode,`${r.routecode} · ${facilityName(r.sourcefacilitycode)} · ${facilityName(r.destinationfacilitycode)}`]),required:true})+field('vehiclecode','Phương tiện','',{options:state.vehicles.filter(v=>v.vehiclestatus==='AVAILABLE').map(v=>[v.vehiclecode,`${v.vehiclecode} · ${v.vehicletype} · ${v.payloadcapacity} kg / ${v.volumecapacity} m³`]),required:true})+field('scheduleddeparture','Dự kiến đi (giờ Việt Nam)','',{type:'datetime-local',required:true})+field('scheduledarrival','Dự kiến đến (giờ Việt Nam)','',{type:'datetime-local',required:true});break;
    case 'addTripParcel': {
      const trip=find(state.trips,'tripcode',id),route=find(state.routes,'routecode',trip?.routecode);
      title=`Gán kiện vào ${id}`;payload={tripcode:id};fields=field('parcelcode','Kiện đã phân loại đúng chặng','',{options:parcelOptions(visibleParcels(state,user).filter(x=>x.currentfacilitycode===route?.sourcefacilitycode&&['AT_SOURCE_FACILITY','AT_TRANSIT_FACILITY','RETURN_APPROVED','RETURN_IN_TRANSIT'].includes(x.parcelstatus)&&x.nextroutecode===trip.routecode&&!blockingIncident(state,x.parcelcode)&&!state.trips.some(t=>['PLANNED','READY','DEPARTED','ARRIVED'].includes(t.tripstatus)&&t.parcels.some(tp=>tp.parcelcode===x.parcelcode&&!['REMOVED','UNLOADED'].includes(tp.parceltripstatus))))),required:true});break;
    }
    case 'removeTripParcel':
    case 'tripUnload': {const [tripcode,parcelcode]=id.split(':');title=type==='tripUnload'?`Dỡ kiện ${parcelcode}`:`Bỏ kiện ${parcelcode}`;payload={tripcode,parcelcode};fields=field('reason','Lý do','',{type:'textarea',full:true,required:true});break;}
    case 'cancelTrip': title=`Hủy chuyến ${id}`;payload={tripcode:id};fields=field('reason','Lý do hủy','',{type:'textarea',full:true,required:true});break;
    case 'saveShop': {const shop=find(state.shops,'shopcode',id)||{};title=id?'Cập nhật Shop':'Thêm Shop';payload=id?{shopcode:id}:{};if(!id)fields+=field('shopcode','Mã Shop','',{required:true});fields+=field('shopname','Tên Shop',shop.shopname||'',{required:true})+field('contactname','Người liên hệ',shop.contactname||'')+field('contactphone','Điện thoại',shop.contactphone||'')+field('defaultpickupaddress','Địa chỉ lấy mặc định',shop.defaultpickupaddress||'',{full:true})+field('cooperationstatus','Trạng thái',shop.cooperationstatus||'ACTIVE',{options:[['ACTIVE','Hoạt động'],['INACTIVE','Ngừng hoạt động']]});break;}
    case 'saveFacility': {const f=find(state.facilities,'facilitycode',id)||{};title=id?'Cập nhật kho':'Thêm kho';payload=id?{facilitycode:id}:{};if(!id)fields+=field('facilitycode','Mã kho','',{required:true});fields+=field('facilityname','Tên kho',f.facilityname||'',{required:true})+field('provincecode','Mã tỉnh',f.provincecode||'',{required:true})+field('districtcode','Mã quận/huyện',f.districtcode||'')+field('address','Địa chỉ',f.address||'',{required:true,full:true})+field('facilitytype','Loại kho',f.facilitytype||'BRANCH',{options:[['HUB','Kho trung chuyển'],['BRANCH','Kho chi nhánh']]})+field('operatingstatus','Trạng thái',f.operatingstatus||'ACTIVE',{options:[['ACTIVE','Hoạt động'],['INACTIVE','Ngừng hoạt động']]});break;}
    case 'saveServiceArea': {const a=find(state.serviceAreas||[],'serviceareacode',id)||{};title=id?'Cập nhật vùng phục vụ':'Thêm vùng phục vụ';payload=id?{serviceareacode:id}:{};if(!id)fields+=field('serviceareacode','Mã vùng','',{required:true});fields+=field('facilitycode','Kho phụ trách',a.facilitycode||'',{options:assignedFacilityOptions(),required:true})+field('provincecode','Mã tỉnh',a.provincecode||'',{required:true})+field('districtcode','Mã quận/huyện',a.districtcode||'',{required:true})+field('serviceareatype','Phạm vi phục vụ',a.serviceareatype||'BOTH',{options:[['PICKUP','Lấy hàng'],['DELIVERY','Giao hàng'],['BOTH','Lấy và giao hàng']]})+field('serviceareastatus','Trạng thái',a.serviceareastatus||'ACTIVE',{options:[['ACTIVE','Hoạt động'],['INACTIVE','Ngừng hoạt động']]});break;}
    case 'saveVehicle': {const v=find(state.vehicles,'vehiclecode',id)||{};title=id?'Cập nhật phương tiện':'Thêm phương tiện';payload=id?{vehiclecode:id}:{};if(!id)fields+=field('vehiclecode','Mã phương tiện','',{required:true});fields+=field('vehicletype','Loại phương tiện',v.vehicletype||'',{required:true})+field('payloadcapacity','Tải trọng (kg)',v.payloadcapacity||'',{type:'number',min:0.01,step:'0.01',required:true})+field('volumecapacity','Sức chứa (m³)',v.volumecapacity||'',{type:'number',min:0.01,step:'0.01',required:true})+field('vehiclestatus','Trạng thái',v.vehiclestatus||'AVAILABLE',{options:v.vehiclestatus==='IN_USE'?[['IN_USE','Đang sử dụng']]:[['AVAILABLE','Sẵn sàng'],['MAINTENANCE','Bảo trì'],['INACTIVE','Ngừng hoạt động']],required:true});break;}
    case 'saveRoute': {const r=find(state.routes,'routecode',id)||{};title=id?'Cập nhật tuyến':'Thêm tuyến';payload=id?{routecode:id}:{};if(!id)fields+=field('routecode','Mã tuyến','',{required:true});fields+=field('sourcefacilitycode','Kho đi',r.sourcefacilitycode||'',{options:assignedFacilityOptions(),required:true})+field('destinationfacilitycode','Kho đến',r.destinationfacilitycode||'',{options:facilityOptions(),required:true})+field('distance','Khoảng cách (km)',r.distance||'',{type:'number',min:0.01,step:'0.01',required:true})+field('estimatedtraveltime','Thời gian dự kiến (phút)',r.estimatedtraveltime||'',{type:'number',min:0.01,step:'0.01',required:true})+field('routestatus','Trạng thái',r.routestatus||'ACTIVE',{options:[['ACTIVE','Hoạt động'],['INACTIVE','Ngừng hoạt động']]});break;}
    case 'assignDelivery': {title='Phân công giao hàng';payload=id?{parcelcode:id}:{};const parcels=deliveryParcels(),parcelcode=id||parcels[0]?.parcelcode;if(!id)fields+=field('parcelcode','Kiện',parcelcode,{options:parcelOptions(parcels),required:true});fields+=field('shipperusercode','Shipper','',{options:deliveryWorkerOptions(parcelcode),required:true});break;}
    case 'reassignDelivery': title=`Đổi Shipper cho ${id}`;payload={deliverytaskcode:id};fields=field('shipperusercode','Shipper mới','',{options:deliveryWorkerOptions(find(state.deliveryTasks,'deliverytaskcode',id)?.parcelcode),required:true});break;
    case 'deliveryResult': {const t=find(state.deliveryTasks,'deliverytaskcode',id),sh=shipmentOf(parcelOf(t.parcelcode).shipmentcode);const collected=state.deliveryAttempts.filter(a=>a.deliveryresult==='SUCCESS'&&state.deliveryTasks.some(x=>x.deliverytaskcode===a.deliverytaskcode&&state.parcels.some(p=>p.parcelcode===x.parcelcode&&p.shipmentcode===sh.shipmentcode))).reduce((n,a)=>n+Number(a.amountcollected),0);title=`Kết quả giao ${id}`;payload={deliverytaskcode:id};fields=field('deliveryresult','Kết quả','SUCCESS',{options:[['SUCCESS','Giao thành công'],['FAILED','Giao thất bại']],required:true})+field('deliveryproof','Bằng chứng giao','',{help:'Mô tả biên nhận hoặc mã tham chiếu bằng chứng.'})+field('failurereason','Lý do thất bại','',{type:'textarea',full:true})+field('amountcollected','Tiền thực thu (₫)',Math.max(0,Number(sh.codamount)-collected),{type:'number',min:0,required:true,help:'Phần COD còn lại của vận đơn; có thể phân bổ theo từng kiện.'})+field('collectionmethod','Phương thức','CASH',{options:[['CASH','Tiền mặt'],['TRANSFER','Chuyển khoản']]})+field('note','Ghi chú','',{type:'textarea',full:true});break;}
    case 'createReturn': title='Tạo yêu cầu hoàn';fields=field('parcelcode','Kiện','',{options:parcelOptions(visibleParcels(state,user).filter(x=>x.parcelstatus==='AT_DESTINATION'&&!state.returns.some(r=>r.parcelcode===x.parcelcode&&!['REJECTED','CANCELLED'].includes(r.returnstatus)))),required:true})+field('returnreason','Lý do hoàn','',{type:'textarea',full:true,required:true})+field('returnfacilitycode','Kho nhận hoàn',state.facilities.find(f=>f.operatingstatus==='ACTIVE')?.facilitycode||'',{options:facilityOptions(),required:true})+field('returnrecipienttype','Bên nhận hoàn','SHOP',{options:[['SHOP','Shop'],['SENDER','Người gửi']],required:true})+field('returnaddress','Địa chỉ nhận lại','',{required:true,full:true})+field('returnfee','Phí hoàn (₫)','',{type:'number',min:0,help:'Chỉ nhập phí hoàn đã được xác nhận.'})+field('returnfeepayer','Bên trả phí hoàn','SHOP',{options:[['SHOP','Shop'],['RECEIVER','Người nhận']]});break;
    case 'cancelReturn': title=`Hủy yêu cầu hoàn ${id}`;payload={returnrequestcode:id};fields=field('reason','Lý do hủy','',{type:'textarea',full:true,required:true})+'<div class="field full"><div class="hint">Chỉ hủy khi chưa bắt đầu vận chuyển hoàn. Nếu kiện đã được gán hoặc xếp lên xe, cần dỡ và bỏ kiện khỏi chuyến trước khi phân công giao lại.</div></div>';break;
    case 'createReturnHandover': title=`Lập phiếu bàn giao hoàn ${id}`;payload={returnrequestcode:id};fields=field('recipienttype','Bên nhận hoàn',find(state.returns,'returnrequestcode',id)?.returnrecipienttype||'SHOP',{options:[['SHOP','Shop'],['SENDER','Người gửi']],required:true})+field('recipientname','Tên người nhận dự kiến','')+field('recipientphone','Số điện thoại người nhận dự kiến','')+'<div class="field full"><div class="hint">Lập phiếu chưa hoàn tất yêu cầu hoàn. Cần xác nhận bàn giao thực tế sau đó.</div></div>';break;
    case 'confirmReturnHandover': title=`Xác nhận bàn giao ${id}`;payload={returnhandovercode:id};fields=field('handoverstatus','Kết quả','CONFIRMED',{options:[['CONFIRMED','Đã bàn giao thực tế'],['REJECTED','Bị từ chối']]})+field('receivedbyname','Tên người nhận thực tế','',{required:true})+field('receivedbyphone','Số điện thoại người nhận','')+field('handoverproof','Bằng chứng/biên nhận','',{type:'textarea',full:true});break;
    case 'createIncident': title='Báo sự cố';fields=field('parcelcode','Kiện','',{options:parcelOptions(visibleParcels(state,user)),required:true})+field('incidenttype','Loại sự cố','',{options:[['Hư hỏng','Hư hỏng'],['Mất kiện','Mất kiện'],['Sai tuyến','Sai tuyến'],['Chậm giao','Chậm giao'],['Khác','Khác']],required:true})+field('description','Mô tả','',{type:'textarea',full:true,required:true})+field('blocksflow','Chặn luồng vận hành','false',{options:[['false','Không'],['true','Có']]});break;
    case 'updateIncident': title=`Xử lý sự cố ${id}`;payload={incidentcode:id};fields=field('incidentstatus','Trạng thái',find(state.incidents,'incidentcode',id)?.incidentstatus,{options:['OPEN','IN_PROGRESS','RESOLVED','CLOSED'].map(x=>[x,label(x)]),required:true})+field('resolution','Kết quả xử lý','',{type:'textarea',full:true});break;
    case 'createCash': title='Tạo lần nộp COD';fields=field('codtransactioncode','Giao dịch COD','',{options:state.codTransactions.filter(c=>c.shipperusercode===user.usercode).map(c=>[c.codtransactioncode,`${c.codtransactioncode} · ${money(c.amountcollected)}`]),required:true})+field('amountsubmitted','Số thực nộp (₫)','',{type:'number',min:1,required:true});break;
    case 'createSettlement': title='Tạo đợt đối soát';fields=field('shopcode','Shop','',{options:shopOptions(),required:true})+field('settlementperiod','Kỳ đối soát (MM/YYYY)',new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Ho_Chi_Minh',month:'2-digit',year:'numeric'}).format(new Date()),{required:true})+field('shipmentcodes','Mã vận đơn','',{type:'textarea',full:true,required:true,help:'Nhập các mã vận đơn cùng Shop, cách nhau bằng dấu phẩy. Mỗi đơn chưa thuộc đợt đã chốt.'})+`<div class="field full"><div class="hint">Phí vận chuyển và phí hoàn lấy từ dữ liệu vận đơn; công thức cước cần được cấu hình riêng.</div></div>`;break;
    case 'disputeSettlement': title=`Báo tranh chấp ${id}`;payload={settlementcode:id};fields=field('reason','Lý do tranh chấp','',{type:'textarea',full:true,required:true});break;
    case 'createUser': title='Tạo tài khoản';fields=field('username','Tên đăng nhập','',{required:true})+field('fullname','Họ tên','',{required:true})+roleFields()+field('password','Mật khẩu ban đầu','',{type:'password',required:true,minlength:12,help:'Ít nhất 12 ký tự, tối đa 72 byte UTF-8.'});break;
    case 'resetPassword': title=`Đặt lại mật khẩu ${id}`;payload={usercode:id};fields=field('password','Mật khẩu mới','',{type:'password',required:true,minlength:12,help:'Ít nhất 12 ký tự, tối đa 72 byte UTF-8.'});break;
    case 'changePassword': title='Đổi mật khẩu';fields=field('currentPassword','Mật khẩu hiện tại','',{type:'password',required:true})+field('newPassword','Mật khẩu mới','',{type:'password',required:true,minlength:12,help:'Ít nhất 12 ký tự, tối đa 72 byte UTF-8.'});break;
    case 'changeRole': title=`Đổi vai trò ${id}`;payload={usercode:id};fields=roleFields(find(accountUsers,'usercode',id));break;
    case 'setScope': {const u=find(accountUsers,'usercode',id);title=`Phạm vi ${u.username}`;payload={usercode:id};fields=field('field','Loại phạm vi','shops',{options:[['shops','Shop'],['facilities','Kho'],['areas','Vùng phục vụ']],required:true})+field('values','Danh sách mã (cách nhau bằng dấu phẩy)',u.shops.join(', '),{full:true,help:'Nhập mã đúng như danh mục Shop, kho hoặc vùng phục vụ.'});break;}
    default: return null;
  }
  return {title,action,payload,fields};
}

let quoteVersion=0, quoteTimer;
document.addEventListener('input', e=>{
  if(e.target.name && e.target.form && dialog.contains(e.target)) refreshQuote(e.target.form);
});
function refreshQuote(element) {
  const output=element.querySelector('[data-quote]');
  if(!output) return;
  const version=++quoteVersion;
  clearTimeout(quoteTimer);
  const form=new FormData(element);
  delete element.dataset.quoteid;
  const body={receiveraddress:form.get('receiveraddress'),weight:form.get('weight')};
  if(Object.values(body).some(v=>!v)){output.textContent='Nhập địa chỉ và khối lượng để tạm tính cước. Shop trả phí, kho sẽ đo kích thước.';return;}
  output.textContent='Đang tính cước…';
  quoteTimer=setTimeout(async()=>{
    try {
      const q=await apiRequest('/shipments/quote',{method:'POST',body});
      if(version!==quoteVersion || !element.isConnected) return;
      element.dataset.quoteid=q.quoteid;
      output.textContent=`Shop trả cước tạm tính ${money(q.fee)} · ${q.billablekg} kg tính cước · Hạn giao ${q.hours} giờ từ lúc tạo. Báo giá có hiệu lực 15 phút. Kho sẽ cập nhật cước theo số đo thực tế.`;
    } catch(error) { if(version===quoteVersion) output.textContent=error.message; }
  },300);
}

function canCreateShipment() {
  return Boolean(user?.role === 'SHOP' && user.shops?.length && canView(user, 'shipments', state));
}

async function openPetShipment(draft, isCurrent) {
  if (!canCreateShipment() || saving) throw new Error('Chưa thể mở biểu mẫu tạo vận đơn.');
  if (!dialog.open) {
    if (!await ensureOperations()) throw new Error('Chưa tải được dữ liệu tạo đơn. Hãy thử lại.');
    if (!isCurrent() || !canCreateShipment()) return;
    if (!dialog.open) openModal('createShipment', '', true);
  }
  if (!applyCurrentDraft || dialog.dataset.action !== 'createShipment') {
    throw new Error('Hãy đóng biểu mẫu hiện tại trước khi tạo vận đơn.');
  }
  if (draft && isCurrent()) return applyCurrentDraft(draft);
}

function openModal(type,id='',fromPet=false) {
  dialog.dataset.size=type==='createShipment'?'wide':'standard';
  if(type==='help') {
    dialog.innerHTML=`<div class="modal-head"><h2 id="modal-title">Làm việc với FAMI Ship</h2><button class="icon-btn" data-close aria-label="Đóng">${icon('close')}</button></div><div class="modal-content"><ol class="help-steps"><li><strong>Chọn phân hệ ở menu trái</strong><p>Các mục con hiển thị theo vai trò và phạm vi tài khoản của bạn.</p></li><li><strong>Tìm đúng công việc cần xử lý</strong><p>Dùng tab trạng thái, từ khóa và khoảng ngày. Lưu bộ lọc để dùng lại ở lần làm việc sau.</p></li><li><strong>Mở chi tiết để thao tác</strong><p>Nhấn mã bản ghi để xem thông tin, lịch sử và các thao tác được phép ở trạng thái hiện tại.</p></li><li><strong>Xuất danh sách khi cần</strong><p>Chọn các dòng, điều chỉnh cột và xuất CSV. Dữ liệu xuất tuân theo bộ lọc và phạm vi đang xem.</p></li></ol><div class="hint">Tài khoản và phiên đăng nhập dùng backend. Dữ liệu nghiệp vụ được lưu trên PostgreSQL.</div></div><div class="modal-foot"><button class="btn primary" data-close>Đã hiểu</button></div>`;
    dialog.showModal();return;
  }
  if(type==='saveView') {
    dialog.innerHTML=`<div class="modal-head"><h2 id="modal-title">Lưu bộ lọc danh sách</h2><button class="icon-btn" data-close aria-label="Đóng">${icon('close')}</button></div><form data-save-filter><div class="modal-content">${field('name','Tên bộ lọc','',{required:true,help:'Lưu các điều kiện đã áp dụng, riêng cho tài khoản và phân hệ hiện tại.'})}<div class="form-error" role="alert"></div></div><div class="modal-foot"><button class="btn" type="button" data-close>Hủy</button><button class="btn primary">Lưu bộ lọc</button></div></form>`;
    dialog.showModal();dialog.querySelector('input').focus();return;
  }
  const spec=modalSpec(type,id);if(!spec)return;
  dialog.dataset.action=spec.action;dialog.dataset.payload=JSON.stringify(spec.payload);
  dialog.innerHTML=`<div class="modal-head"><h2 id="modal-title">${esc(spec.title)}</h2><button type="button" class="icon-btn" data-close aria-label="Đóng">${icon('close')}</button></div><form id="modal-form"><div class="modal-content"><div class="form-grid">${spec.fields}</div><div class="form-error" id="modal-error" role="alert"></div></div><div class="modal-foot"><button type="button" class="btn" data-close>Hủy</button><button type="submit" class="btn primary">Lưu</button></div></form>`;
  if (type === 'createShipment' && user.role === 'SHOP') {
    if (!fromPet) shipmentPet?.reset();
    const demo = state.features?.aiShipment ? state.features.aiShipmentDemo : null;
    applyCurrentDraft = attachShipmentDraft(dialog, demo, apiRequest, refreshQuote);
    shipmentPet?.attach(dialog.querySelector('.modal-head'));
    dialog.addEventListener('close', () => {
      applyCurrentDraft = null;
      shipmentPet?.reset();
      shipmentPet?.attach(document.body);
    }, { once: true });
  }
  bindBusinessRules(dialog.querySelector('#modal-form'), type);
  if (type === 'receiptConfirm' || type === 'resolveReceipt') {
    const form = dialog.querySelector('#modal-form');
    form.addEventListener('input', updateReceiptMeasurements);
    updateReceiptMeasurements();
  }
  dialog.showModal();
  dialog.querySelector('#modal-form input, #modal-form select, #modal-form textarea')?.focus();
}

function render() {
  tableContext=null;
  const {page,id}=key();
  shipmentPet?.update(user?.usercode + '|' + user?.shops?.[0], page !== 'tracking' && canCreateShipment());
  if(page==='tracking'){app.innerHTML=trackingPage();return;}
  if(!user){app.innerHTML=login();return;}
  if(workspaceError){app.innerHTML=shell(head('Không tải được dữ liệu',workspaceError)+`<div class="error-box"><button class="btn primary" type="button" data-workspace-retry>Thử lại</button></div>`);return;}
  if(!canView(user,page,state)){app.innerHTML=shell(denied());return;}
  let content;
  switch(page){
    case 'overview':content=overview();break;case 'shipments':content=shipmentsPage(id);break;case 'pickups':content=pickupsPage(id);break;
    case 'warehouse':content=warehousePage(id);break;case 'inventory':content=inventoryPage();break;case 'trips':content=tripsPage(id);break;
    case 'deliveries':content=deliveriesPage(id);break;case 'returns':content=returnsPage(id);break;case 'incidents':content=incidentsPage(id);break;
    case 'cod':content=codPage(id);break;case 'cash':content=cashPage(id);break;case 'settlements':content=settlementsPage(id);break;
    case 'reports':content=reportsPage();break;case 'users':content=usersPage();break;case 'permissions':content=permissionsPage();break;case 'scopes':content=scopesPage();break;
    default:content=denied();
  }
  app.innerHTML=shell(content);
}

function toast(message,error=false){const el=document.querySelector('#toast');el.textContent=message;el.className=error?'show error':'show';clearTimeout(ui.toastTimer);ui.toastTimer=setTimeout(()=>el.className='',3600)}
async function loadWorkspace(forceOperations=false) {
  const version=++readVersion;
  const page=key().page;
  const current=user;
  try {
    let data=blankState(), overview=null, report=null, ready=false;
    if(!forceOperations && ['overview','login'].includes(page) && canView(current,'overview',state))
      overview=await apiRequest('/dashboard?'+new URLSearchParams(dashboardFilters));
    else if(!forceOperations && page==='reports' && canView(current,'reports',state))
      report=await apiRequest('/reports/summary?'+new URLSearchParams(reportFilters));
    else {
      const id=key().id;
      const query=page==='shipments' && id ? 'shipment='+encodeURIComponent(id)
        : page==='returns' && id ? 'return='+encodeURIComponent(id)
        : page==='warehouse' ? 'history=reviews' : 'history=none';
      data=await fetchOperations(apiRequest,query);
      ready=true;
    }
    if(version!==readVersion || user!==current) return;
    if(!forceOperations){dashboard=overview;summary=report;}
    operationsReady=ready;
    state=data;workspaceError='';dashboardUpdated=new Date();
  } catch (error) {
    if(version!==readVersion || user!==current) return;
    state=blankState();operationsReady=false;workspaceError=error.message;throw error;
  }
}
async function refreshSummary() {
  try {await loadWorkspace();} catch { /* render offers retry */ }
  render();
}
async function ensureOperations() {
  if(!operationsReady) {
    try { await loadWorkspace(true);await loadAccountData(); } catch {render();return false;}
  }
  return operationsReady;
}
async function loadAccountData() {
  accountError = '';
  if (user?.role === 'ADMIN' && operationsReady) {
    try { [accountUsers, accountRoles] = await Promise.all([apiRequest('/users'), apiRequest('/roles')]); }
    catch (error) { accountUsers = []; accountRoles = []; accountError = error.message; }
  } else if (user?.role === 'DISPATCH' && operationsReady) {
    try {
      const [pickups, shippers] = await Promise.all([apiRequest('/users?role=PICKUP'), apiRequest('/users?role=SHIPPER')]);
      accountUsers = [...pickups.filter(x=>!shippers.some(s=>s.usercode===x.usercode && s.pickupenabled)), ...shippers];
    } catch { accountUsers = []; }
  } else { accountUsers = []; accountRoles = []; }
  const profiles = [user, ...accountUsers].filter(Boolean);
  const codes = new Set(profiles.map(x => x.usercode));
  state.users = [...state.users.filter(x => !codes.has(x.usercode)), ...profiles];
}

const accountEndpoints = {
  createUser: p => ['POST', '/users', p],
  resetPassword: p => ['PUT', `/users/${encodeURIComponent(p.usercode)}/password`, { password: p.password }],
  toggleUser: p => ['POST', `/users/${encodeURIComponent(p.usercode)}/toggle`],
  changeRole: p => ['PUT', `/users/${encodeURIComponent(p.usercode)}/role`, { roles: p.roles }],
  setScope: p => ['PUT', `/users/${encodeURIComponent(p.usercode)}/scope`, { field: p.field, values: p.values }],
  setPermission: p => ['PUT', `/roles/${encodeURIComponent(p.role)}/permissions`, { page: p.page, allowed: p.allowed }],
  changePassword: p => ['POST', '/auth/change-password', { currentPassword: p.currentPassword, newPassword: p.newPassword }],
};

const codePath = (prefix, code, suffix = '') => `${prefix}/${encodeURIComponent(code)}${suffix}`;
const operationEndpoints = {
  createShipment: p => ['POST', '/shipments', p],
  editShipment: p => ['PATCH', codePath('/shipments', p.shipmentcode), p],
  cancelShipment: p => ['POST', codePath('/shipments', p.shipmentcode, '/cancel'), p],
  createPickup: p => ['POST', '/pickup-tasks', p],
  pickupResult: p => ['POST', codePath('/pickup-tasks', p.pickuptaskcode, '/result'), p],
  pickupHandover: p => ['POST', codePath('/pickup-tasks', p.pickuptaskcode, '/handover'), p],
  receiptConfirm: p => ['POST', '/receipts', p],
  closeReceivingSession: p => ['POST', '/receipts/close-session', p],
  resolveReceipt: p => ['POST', codePath('/receipts', p.warehousereceiptcode, '/resolve'), p],
  sortParcel: p => ['POST', codePath('/parcels', p.parcelcode, '/sort'), p],
  recordMeasurements: p => ['POST', codePath('/parcels', p.parcelcode, '/measure'), p],
  releaseHeldParcel: p => ['POST', codePath('/parcels', p.parcelcode, '/release'), p],
  receiveFailedDelivery: p => ['POST', codePath('/parcels', p.parcelcode, '/receive-failed'), p],
  saveShop: p => ['PUT', codePath('/shops', p.shopcode), p],
  saveFacility: p => ['PUT', codePath('/facilities', p.facilitycode), p],
  saveServiceArea: p => ['PUT', codePath('/service-areas', p.serviceareacode), p],
  saveRoute: p => ['PUT', codePath('/routes', p.routecode), p],
  saveVehicle: p => ['PUT', codePath('/vehicles', p.vehiclecode), p],
  createTrip: p => ['POST', '/trips', p],
  addTripParcel: p => ['POST', codePath('/trips', p.tripcode, '/parcels'), p],
  tripReady: p => ['POST', codePath('/trips', p.tripcode, '/ready'), p],
  tripLoad: p => ['POST', codePath('/trips', p.tripcode, '/load'), p],
  tripUnload: p => ['POST', codePath('/trips', p.tripcode, '/unload'), p],
  removeTripParcel: p => ['POST', codePath('/trips', p.tripcode, '/remove-parcel'), p],
  cancelTrip: p => ['POST', codePath('/trips', p.tripcode, '/cancel'), p],
  tripDepart: p => ['POST', codePath('/trips', p.tripcode, '/depart'), p],
  tripArrive: p => ['POST', codePath('/trips', p.tripcode, '/arrive'), p],
  tripReceive: p => ['POST', codePath('/trips', p.tripcode, '/receive'), p],
  assignDelivery: p => ['POST', '/delivery-tasks', p],
  reassignDelivery: p => ['POST', codePath('/delivery-tasks', p.deliverytaskcode, '/reassign'), p],
  startDelivery: p => ['POST', codePath('/delivery-tasks', p.deliverytaskcode, '/start'), p],
  cancelDelivery: p => ['POST', codePath('/delivery-tasks', p.deliverytaskcode, '/cancel'), p],
  deliveryResult: p => ['POST', codePath('/delivery-tasks', p.deliverytaskcode, '/attempts'), p],
  createReturn: p => ['POST', '/returns', p],
  decideReturn: p => ['POST', codePath('/returns', p.returnrequestcode, '/decide'), p],
  departReturn: p => ['POST', codePath('/returns', p.returnrequestcode, '/depart'), p],
  receiveReturn: p => ['POST', codePath('/returns', p.returnrequestcode, '/receive'), p],
  cancelReturn: p => ['POST', codePath('/returns', p.returnrequestcode, '/cancel'), p],
  createReturnHandover: p => ['POST', codePath('/returns', p.returnrequestcode, '/handovers'), p],
  confirmReturnHandover: p => ['POST', codePath('/return-handovers', p.returnhandovercode, '/confirm'), p],
  createIncident: p => ['POST', '/incidents', p],
  updateIncident: p => ['PATCH', codePath('/incidents', p.incidentcode), p],
  createCash: p => ['POST', '/cash-handovers', p],
  confirmCash: p => ['POST', codePath('/cash-handovers', p.cashhandovercode, '/confirm'), p],
  createSettlement: p => ['POST', '/settlements', p],
  submitSettlement: p => ['POST', codePath('/settlements', p.settlementcode, '/submit'), p],
  approveSettlement: p => ['POST', codePath('/settlements', p.settlementcode, '/approve'), p],
  checkPayout: p => ['POST', codePath('/settlements', p.settlementcode, '/payout-check'), p],
  markSettlementPaid: p => ['POST', codePath('/settlements', p.settlementcode, '/paid'), p],
  disputeSettlement: p => ['POST', codePath('/settlements', p.settlementcode, '/dispute'), p],
};

async function execute(action,payload){
  if(saving) return;
  saving=true;
  let mutationCompleted=false;
  try {
    if (accountEndpoints[action]) {
      const [method, path, body] = accountEndpoints[action](payload);
      await apiRequest(path, { method, body });
      mutationCompleted=true;
      if (dialog.open) dialog.close();
      if (action === 'changePassword' || action === 'resetPassword' && payload.usercode === user.usercode) {
        clearAuthToken(); user = null; accountUsers = []; location.hash = '#login'; render();
        return;
      }
      user = await apiRequest('/auth/me'); await loadWorkspace(); await loadAccountData(); render(); toast('Đã cập nhật tài khoản.');
      return;
    }
    const endpoint = operationEndpoints[action];
    if (!endpoint) throw new Error(`Thao tác ${action} chưa có API lưu vào cơ sở dữ liệu.`);
    const [method, path, body] = endpoint(payload);
    const finance=/^\/(cash-handovers|settlements)(\/|$)/.test(path);
    let result;
    if (action === 'createShipment') {
      const form = dialog.querySelector('#modal-form');
      body.quoteid = form.dataset.quoteid;
      try {
        result = await submitShipment([user.usercode,user.shops[0]],body,apiRequest);
      } catch (error) {
        if (error.status === 409 || !body.quoteid) refreshQuote(form);
        throw error;
      }
    } else result = finance ? await financialRequest(user.usercode,path,body) : await apiRequest(path, { method, body });
    mutationCompleted=true;
    await loadWorkspace();
    if (dialog.open) dialog.close();
    const detail = ({ createShipment: ['shipments', 'shipmentcode'], createPickup: ['pickups', 'pickuptaskcode'], createTrip: ['trips', 'tripcode'], assignDelivery: ['deliveries', 'deliverytaskcode'], createReturn: ['returns', 'returnrequestcode'], createIncident: ['incidents', 'incidentcode'], createCash: ['cash', 'cashhandovercode'], createSettlement: ['settlements', 'settlementcode'] })[action];
    if (detail && result?.[detail[1]]) { location.hash = `#${detail[0]}/${result[detail[1]]}`; ui.query=''; ui.status=''; ui.from=''; ui.pageNo=1; }
    else render();
    if (result?.recovered) return toast('Đã tìm thấy vận đơn ' + result.shipmentcode + ' của lần gửi trước. Các chỉnh sửa sau đó chưa được lưu.');
    toast(result?.payout ? 'Giao dịch mô phỏng · '+({PENDING:'Chờ xác minh',FAILED:'Thất bại',SUCCEEDED:'Thành công'})[result.payout.status] : 'Đã lưu vào cơ sở dữ liệu.',result?.payout?.status==='FAILED');
  } catch(error) {
    if (error.status === 401) { clearAuthToken(); user = null; accountUsers = []; if (dialog.open) dialog.close(); location.hash = '#login'; render(); return; }
    if (mutationCompleted) { if (dialog.open) dialog.close(); workspaceError=error.message; render(); toast('Đã lưu, nhưng chưa tải lại được dữ liệu. Hãy thử lại.',true); return; }
    const target=dialog.open?dialog.querySelector('#modal-error'):null;if(target)target.textContent=error.message;else toast(error.message,true);
  } finally {saving=false;}
}

document.addEventListener('submit',async e=>{
  const form=e.target;if(!(form instanceof HTMLFormElement))return;
  if(form.matches('[data-login]')){
    e.preventDefault();const data=Object.fromEntries(new FormData(form));const error=form.querySelector('#login-error');
    const submit=form.querySelector('[type=submit]');submit.disabled=true;error.textContent='';
    try {user=await loginAccount(data.username,data.password);dashboardFilters={from:'',to:'',shop:'',facility:'',status:''};reportFilters={from:'',to:''};await loadWorkspace();await loadAccountData();dashboardExpanded=false;location.hash='#overview';render();}
    catch(err){error.textContent=err.message;submit.disabled=false;}
    return;
  }
  if(form.matches('[data-track]')){e.preventDefault();const data=Object.fromEntries(new FormData(form));try{ui.publicResult=await apiRequest('/public/tracking',{method:'POST',body:{code:String(data.shipmentcode||'').trim().toUpperCase(),receiverphone:String(data.receiverphone||'').trim()},token:null});render();}catch(error){form.querySelector('#track-error').textContent=error.status===404?'Không tìm thấy vận đơn khớp mã và số điện thoại.':error.message;ui.publicResult=null;}return}
  if(form.matches('[data-quick]')){e.preventDefault();if(!await ensureOperations())return;const code=String(new FormData(form).get('code')||'').trim().toUpperCase();const s=state.shipments.find(x=>x.shipmentcode===code)||state.shipments.find(x=>state.parcels.some(p=>p.parcelcode===code&&p.shipmentcode===x.shipmentcode));if(!s||!visibleShipments(state,user).some(x=>x.shipmentcode===s.shipmentcode)){toast('Không tìm thấy mã trong phạm vi của bạn.',true);return}location.hash=`#shipments/${s.shipmentcode}`;return}
  if(form.matches('[data-report-filter]')){
    e.preventDefault();const values=Object.fromEntries(new FormData(form));
    if(values.from&&values.to&&values.from>values.to){toast('Khoảng ngày không hợp lệ.',true);return;}
    reportFilters=values;await refreshSummary();return;
  }
  if(form.matches('[data-dashboard-filter]')){e.preventDefault();const values=Object.fromEntries(new FormData(form));if(values.from&&values.to&&values.from>values.to){toast('Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.',true);return}dashboardFilters={from:'',to:'',shop:'',facility:'',status:'',...values};dashboardExpanded=false;await refreshSummary();return}
  if(form.matches('[data-filter]')){e.preventDefault();const data=Object.fromEntries(new FormData(form));if(data.from&&data.to&&data.from>data.to){toast('Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.',true);return}Object.assign(ui,{query:String(data.query||'').trim(),status:String(data.status||''),from:String(data.from||''),to:String(data.to||''),pageNo:1,savedView:'',selected:new Set()});render();return}
  if(form.matches('[data-save-filter]')){e.preventDefault();const name=String(new FormData(form).get('name')||'').trim();const prefs=listPrefs();if(!name||name.length>40||prefs.views.some(v=>v.name===name)){form.querySelector('.form-error').textContent='Nhập tên riêng, tối đa 40 ký tự, chưa trùng bộ lọc đã lưu.';return}prefs.views.push({name,query:ui.query,status:ui.status,from:ui.from,to:ui.to,view:ui.view});try{saveListPrefs(prefs);ui.savedView=name;dialog.close();render();toast('Đã lưu bộ lọc.')}catch{form.querySelector('.form-error').textContent='Trình duyệt không cho lưu bộ lọc.'}return}
  if(form.id==='modal-form'){
    e.preventDefault();const data=Object.fromEntries(new FormData(form));
    if (['createUser','changeRole'].includes(dialog.dataset.action)) data.roles = new FormData(form).getAll('roles');
    if (dialog.dataset.action === 'deliveryResult' && data.deliveryresult === 'FAILED') data.amountcollected = 0;
    if(data.source){const [kind,code]=data.source.split(':');data[kind==='PICKUP'?'pickuptaskcode':'tripcode']=code;delete data.source;}
    if(!data.reconciliationresult)delete data.reconciliationresult;
    if(dialog.dataset.action==='editShipment'){data.deliveryprovincecode=data.receiverprovincecode;data.deliverydistrictcode=data.receiverdistrictcode;}
    if(dialog.dataset.action==='pickupResult'){
      data.parcels=Object.keys(data).filter(key=>key.startsWith('pickupresult:')&&data[key]).map(key=>{const parcelcode=key.slice('pickupresult:'.length);return {parcelcode,pickupresult:data[key],note:data[`pickupnote:${parcelcode}`]||''};});
      for(const key of Object.keys(data))if(key.startsWith('pickupresult:')||key.startsWith('pickupnote:'))delete data[key];
    }
    execute(dialog.dataset.action,{...JSON.parse(dialog.dataset.payload||'{}'),...data});return;
  }
});
document.addEventListener('click',async e=>{
  const target=e.target.closest('[data-modal],[data-run],[data-close],[data-logout],[data-copy],[data-sort],[data-page],[data-toggle-menu],[data-workspace-retry]');if(!target)return;
  if(target.hasAttribute('data-workspace-retry')){try{await loadWorkspace();await loadAccountData();render();}catch(error){render();}return}
  if(target.dataset.modal){if(!['changePassword','help','saveView'].includes(target.dataset.modal)&&!await ensureOperations())return;openModal(target.dataset.modal,target.dataset.id||'');return}
  if(target.dataset.run){if(target.dataset.confirm&&!window.confirm(target.dataset.confirm))return;execute(target.dataset.run,JSON.parse(target.dataset.payload||'{}'));return}
  if(target.hasAttribute('data-close')){dialog.close();return}
  if(target.hasAttribute('data-logout')){await logoutAccount().catch(()=>{});user=null;++readVersion;operationsReady=false;dashboard=null;summary=null;state=blankState();accountUsers=[];accountRoles=[];location.hash='#login';render();return}
  if(target.dataset.copy){try{await navigator.clipboard.writeText(target.dataset.copy);toast(`Đã sao chép ${target.dataset.copy}.`)}catch{toast('Không thể sao chép. Hãy chọn mã và sao chép thủ công.',true)}return}
  if(target.dataset.sort){if(ui.sort===target.dataset.sort)ui.dir*=-1;else{ui.sort=target.dataset.sort;ui.dir=1}render();return}
  if(target.dataset.page){ui.pageNo+=target.dataset.page==='next'?1:-1;render();return}
  if(target.hasAttribute('data-toggle-menu')){document.querySelector('#sidebar')?.classList.toggle('open');return}
});
document.addEventListener('click',async e=>{
  const t=e.target.closest('[data-view],[data-saved-view],[data-more-filters],[data-clear-filters],[data-save-view],[data-delete-view],[data-export],[data-clear-selection]');if(!t)return;
  if(t.hasAttribute('data-more-filters')){ui.advanced=!ui.advanced;document.querySelector('.advanced-filters').hidden=!ui.advanced;t.setAttribute('aria-expanded',String(ui.advanced));return}
  if(t.hasAttribute('data-save-view')){openModal('saveView');return}
  if(t.hasAttribute('data-export')){exportList(t.dataset.export==='selected');return}
  if(t.hasAttribute('data-clear-filters'))clearList();
  if(t.hasAttribute('data-view'))Object.assign(ui,{view:t.dataset.view,status:'',savedView:'',pageNo:1,selected:new Set()});
  if(t.hasAttribute('data-saved-view')){const v=listPrefs().views.find(v=>v.name===t.dataset.savedView);if(v)Object.assign(ui,v,{savedView:v.name,pageNo:1,selected:new Set(),advanced:!!(v.from||v.to)});}
  if(t.hasAttribute('data-delete-view')){const prefs=listPrefs();prefs.views=prefs.views.filter(v=>v.name!==ui.savedView);saveListPrefs(prefs);ui.savedView='';}
  if(t.hasAttribute('data-clear-selection'))ui.selected.clear();
  render();
});
document.addEventListener('click',async e=>{
  const target=e.target.closest('[data-dashboard-reset],[data-dashboard-refresh],[data-dashboard-expand],[data-dashboard-status],[data-dashboard-facility],[data-dashboard-period]');if(!target||!user)return;
  if(target.hasAttribute('data-dashboard-reset')){dashboardFilters={from:'',to:'',shop:'',facility:'',status:''};dashboardExpanded=false;}
  if(target.hasAttribute('data-dashboard-refresh')){await refreshSummary();return;}
  if(target.hasAttribute('data-dashboard-expand'))dashboardExpanded=!dashboardExpanded;
  if(target.hasAttribute('data-dashboard-status'))dashboardFilters.status=target.dataset.dashboardStatus;
  if(target.hasAttribute('data-dashboard-facility'))dashboardFilters.facility=target.dataset.dashboardFacility;
  if(target.hasAttribute('data-dashboard-period')){const day=target.dataset.dashboardPeriod;if(day.length===7){dashboardFilters.from=day+'-01';const end=new Date(day+'-01T00:00:00Z');end.setUTCMonth(end.getUTCMonth()+1);end.setUTCDate(0);dashboardFilters.to=end.toISOString().slice(0,10);}else dashboardFilters.from=dashboardFilters.to=day;}
  if(!target.hasAttribute('data-dashboard-expand')){await refreshSummary();return;}
  render();
});
document.addEventListener('change',e=>{
  if (e.target.dataset?.activeRole !== undefined) {
    selectRole(e.target.value);
    history.replaceState(null, '', '#overview');
    location.reload();
    return;
  }
  const target=e.target;
  if(dialog.open&&dialog.dataset.action==='setScope'&&target.name==='field'){
    const code=JSON.parse(dialog.dataset.payload||'{}').usercode,profile=find(accountUsers,'usercode',code);
    const values=target.value==='areas'?profile?.serviceareacodes:profile?.[target.value];
    const input=dialog.querySelector('[name=values]');if(input)input.value=(values||[]).join(', ');
    return;
  }
  if(dialog.open&&dialog.dataset.action==='createPickup'&&['shipmentcode','sourcefacilitycode'].includes(target.name)){
    const shipmentcode=dialog.querySelector('[name=shipmentcode]')?.value||JSON.parse(dialog.dataset.payload||'{}').shipmentcode,facility=dialog.querySelector('[name=sourcefacilitycode]'),worker=dialog.querySelector('[name=assignedusercode]');
    if(target.name==='shipmentcode')facility.innerHTML=options(pickupFacilityOptions(shipmentcode));
    worker.innerHTML=options(pickupWorkerOptions(shipmentcode,facility.value));return;
  }
  if(dialog.open&&dialog.dataset.action==='assignDelivery'&&target.name==='parcelcode'){dialog.querySelector('[name=shipperusercode]').innerHTML=options(deliveryWorkerOptions(target.value));return;}
  if(target.name==='source'&&dialog.open){const source=receivingSources().find(s=>s.value===target.value);const facility=dialog.querySelector('[name=facilitycode]');if(source&&facility)facility.value=source.facilitycode;return}
  if(target.matches('[data-permission]')){execute('setPermission',{page:target.dataset.permission,role:target.dataset.role,allowed:target.checked});return}
  if(target.matches('[data-select-row]')){target.checked?ui.selected.add(target.dataset.selectRow):ui.selected.delete(target.dataset.selectRow);render();return}
  if(target.matches('[data-select-page]')&&tableContext){tableContext.pageRows.forEach(r=>{const id=String(r[tableContext.idKey]);target.checked?ui.selected.add(id):ui.selected.delete(id)});render();return}
  if(target.matches('[data-column]')){const prefs=listPrefs();prefs.hidden=target.checked?prefs.hidden.filter(k=>k!==target.dataset.column):[...prefs.hidden,target.dataset.column];saveListPrefs(prefs);render();document.querySelector('.column-picker').open=true;return}
});
window.addEventListener('hashchange',async()=>{
  if (dialog.open && applyCurrentDraft) dialog.close();
  clearList();
  if (user && authToken()) {
    try { user = await apiRequest('/auth/me'); await loadWorkspace(); if (operationsReady && ['ADMIN','DISPATCH'].includes(user.role)) await loadAccountData(); }
    catch (error) { if (error.status === 401) { clearAuthToken(); user = null; accountUsers = []; location.hash = '#login'; } }
  }
  render();window.scrollTo(0,0);
});

async function initialize() {
  shipmentPet = mountShipmentPet({ openShipment: openPetShipment, currentForm: () => applyCurrentDraft });
  sessionStorage.removeItem('fami-ship-user');
  sessionStorage.removeItem('nelms-user');
  sessionStorage.removeItem('fami-ship-login-at');
  sessionStorage.removeItem('nelms-login-at');
  if (authToken()) {
    try { user = await apiRequest('/auth/me'); await loadWorkspace(); await loadAccountData(); }
    catch { clearAuthToken(); user = null; }
  }
  if (user && (!location.hash || location.hash === '#login')) location.hash = '#overview';
  else if (!user && key().page !== 'tracking') location.hash = '#login';
  render();
}
initialize();
