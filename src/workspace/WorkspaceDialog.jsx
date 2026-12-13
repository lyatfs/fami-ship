import {
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
} from '@fluentui/react-components';
import { AppButton, field } from '../ui/controls.jsx';
import { icon } from '../ui/primitives.jsx';

const titleByType = {
  help: 'Làm việc với FAMI Ship',
  saveView: 'Lưu bộ lọc danh sách',
  export: 'Xuất danh sách',
  confirm: 'Xác nhận thao tác',
};

function Help() {
  return (
    <>
      <ol className="help-steps">
        <li>
          <strong>Chọn phân hệ ở menu trái</strong>
          <p>Các mục con hiển thị theo vai trò và phạm vi tài khoản của bạn.</p>
        </li>
        <li>
          <strong>Tìm đúng công việc cần xử lý</strong>
          <p>
            Dùng tab trạng thái, từ khóa và khoảng ngày. Lưu bộ lọc để dùng lại ở lần làm việc
            sau.
          </p>
        </li>
        <li>
          <strong>Mở chi tiết để thao tác</strong>
          <p>
            Nhấn mã bản ghi để xem thông tin, lịch sử và các thao tác được phép ở trạng thái
            hiện tại.
          </p>
        </li>
        <li>
          <strong>Xuất danh sách khi cần</strong>
          <p>Chọn các dòng, điều chỉnh cột và xuất CSV theo phạm vi đang xem.</p>
        </li>
      </ol>
      <p className="hint">
        Dữ liệu mẫu được lưu trong trình duyệt. COD và đối soát là thao tác mô phỏng.
      </p>
    </>
  );
}

export function WorkspaceDialog({ dialog, onClose, execute }) {
  const open = Boolean(dialog);
  const current = dialog ?? {};
  const close = (label) => (
    <AppButton className="btn" onClick={onClose}>
      {label}
    </AppButton>
  );
  const error = current.error ? (
    <div className="form-error" role="alert">
      {current.error}
    </div>
  ) : null;
  let content;
  let actions;

  if (current.type === 'confirm') {
    content = <p>{current.message}</p>;
    actions = (
      <>
        {close('Hủy')}
        <AppButton
          className="btn primary"
          onClick={() => execute(current.action, current.payload, true)}
        >
          Xác nhận
        </AppButton>
      </>
    );
  } else if (current.type === 'help') {
    content = <Help />;
    actions = close('Đã hiểu');
  } else if (current.type === 'export') {
    content = (
      <>
        <p>
          File đã sẵn sàng với <strong>{current.records} bản ghi</strong> và{' '}
          <strong>{current.cols} cột</strong>.
        </p>
        <p className="muted">
          {current.selectedOnly
            ? 'Gồm các dòng bạn đã chọn.'
            : 'Gồm tất cả kết quả phù hợp bộ lọc hiện tại.'}{' '}
          Định dạng CSV hỗ trợ tiếng Việt.
        </p>
        <div className="hint">{current.filename}</div>
      </>
    );
    actions = (
      <>
        {close('Đóng')}
        <a className="btn primary" href={current.href} download={current.filename}>
          {icon('download')}Tải file CSV
        </a>
      </>
    );
  } else if (current.type === 'saveView') {
    content = (
      <form id="save-filter-form" data-save-filter>
        {field('name', 'Tên bộ lọc', '', {
          required: true,
          help: 'Lưu điều kiện đã áp dụng riêng cho tài khoản và phân hệ hiện tại.',
        })}
      </form>
    );
    actions = (
      <>
        {close('Hủy')}
        <AppButton className="btn primary" type="submit" form="save-filter-form">
          Lưu bộ lọc
        </AppButton>
      </>
    );
  } else if (current.action) {
    content = (
      <form id="modal-form">
        <div className="form-grid">{current.fields}</div>
      </form>
    );
    actions = (
      <>
        {close('Hủy')}
        <AppButton className="btn primary" type="submit" form="modal-form">
          Lưu
        </AppButton>
      </>
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(_, data) => {
        if (!data.open) onClose();
      }}
    >
      <DialogSurface
        className={current.type === 'createShipment' ? 'fami-dialog wide' : 'fami-dialog'}
      >
        <DialogBody>
          <DialogTitle
            action={
              <AppButton className="icon-btn" aria-label="Đóng" onClick={onClose}>
                {icon('close')}
              </AppButton>
            }
          >
            {current.title || titleByType[current.type]}
          </DialogTitle>
          <DialogContent>
            {content}
            {error}
          </DialogContent>
          <DialogActions>{actions}</DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
