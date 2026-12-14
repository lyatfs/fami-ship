import { find } from '../../ui/primitives.jsx';
import { ROLE_NAMES } from '../../domain/data.js';
import { field } from '../../ui/controls.jsx';

function createUser(_context) {
  const title = 'Tạo tài khoản demo';
  const fields = (
    <>
      {field('username', 'Tên đăng nhập', '', {
        required: true,
      })}
      {field('fullname', 'Họ tên', '', {
        required: true,
      })}
      {field('role', 'Nhóm người dùng', 'SHOP', {
        options: Object.entries(ROLE_NAMES),
        required: true,
      })}
    </>
  );
  return { title, fields };
}

function changeRole(context, id) {
  const { state } = context;
  const title = `Đổi vai trò ${id}`;
  const payload = {
    usercode: id,
  };
  const fields = field('role', 'Nhóm người dùng', find(state.users, 'usercode', id)?.role, {
    options: Object.entries(ROLE_NAMES),
    required: true,
  });
  return { title, payload, fields };
}

function setScope(context, id) {
  const { state } = context;
  const u = find(state.users, 'usercode', id);
  const title = `Phạm vi ${u.username}`;
  const payload = {
    usercode: id,
  };
  const fields = (
    <>
      {field('field', 'Loại phạm vi', 'shops', {
        options: [
          ['shops', 'Shop'],
          ['facilities', 'Kho'],
          ['areas', 'Khu vực'],
        ],
        required: true,
      })}
      {field('values', 'Danh sách mã (cách nhau bằng dấu phẩy)', u.shops.join(', '), {
        full: true,
        help: 'Shop: SHOP001…SHOP005 · Kho: HN01, DN01, HCM01, CT01 · Khu vực: HN, DN, HCM, CT',
      })}
    </>
  );
  return { title, payload, fields };
}

export const accountsForms = { createUser, changeRole, setScope };
