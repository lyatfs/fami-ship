import Fuse from 'fuse.js';

const normalize = text => text.normalize('NFC').toLocaleLowerCase('vi').trim().replace(/\s+/g, ' ');
const fold = text => normalize(text).normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');

function suggestions(choices, text) {
  const term = fold(text);
  if (term.length < 3) return [];
  const index = new Fuse(choices.map(item => ({ ...item, term: fold(item.name) })), {
    keys: ['term'], threshold: 0.3, ignoreLocation: true,
  });
  return index.search(term, { limit: 3 }).map(({ item }) => ({ code: item.code, name: item.name }));
}

// Only active delivery areas reach this function. Fuzzy matches never populate a code.
export function resolveArea(provinceText, districtText, areas) {
  const fields = {};
  const issues = [];
  const warn = (field, message) => issues.push({ field, message, code: 'AREA_REQUIRED' });
  const provinces = new Set(areas.filter(a => normalize(a.provincename) === normalize(provinceText)).map(a => a.provincecode));
  if (provinces.size !== 1) {
    warn('receiverprovincecode', provinces.size ? 'Có nhiều mã tỉnh cùng tên. Hãy chọn tỉnh nhận.' : 'Kiểm tra tỉnh nhận và phạm vi giao hàng đang hoạt động.');
    return { fields, issues };
  }
  const [province] = provinces;
  fields.receiverprovincecode = province;
  const districts = new Map();
  for (const area of areas) {
    if (area.provincecode === province && area.districtcode && area.districtname) {
      districts.set(area.districtcode, { code: area.districtcode, name: area.districtname });
    }
  }
  const choices = [...districts.values()];
  const exact = districtText ? choices.filter(d => normalize(d.name) === normalize(districtText)) : [];
  if (exact.length === 1) {
    fields.receiverdistrictcode = exact[0].code;
    return { fields, issues };
  }
  warn('receiverdistrictcode', !choices.length ? 'Chưa đối chiếu được mã khu vực. Hãy nhập mã đã kiểm tra.' : 'Chọn khu vực nhận trong tỉnh.');
  const matches = exact.length ? exact.slice(0, 3) : districtText ? suggestions(choices, districtText) : [];
  return { fields, issues, ...(matches.length && { districtChoices: matches }) };
}
