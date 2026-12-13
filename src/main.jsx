import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { FluentProvider } from '@fluentui/react-components';
import { MotionConfig } from 'motion/react';
import App from './App.jsx';
import { fetchSampleData } from './domain/data.js';
import { famiTheme } from './ui/theme.js';
import './ui/styles/theme.css';
import './ui/styles/base.css';
import './ui/styles/shell.css';
import './ui/styles/motion.css';
import './ui/styles/entry.css';
import './ui/styles/surfaces.css';
import './ui/styles/tables.css';
import './ui/styles/forms.css';
import './ui/styles/selection.css';
import './ui/styles/dashboard.css';
import './ui/styles/fluent.css';

const root = createRoot(document.getElementById('app'));

function render(content) {
  root.render(
    <StrictMode>
      <FluentProvider theme={famiTheme} className="fami-provider">
        <MotionConfig reducedMotion="user">{content}</MotionConfig>
      </FluentProvider>
    </StrictMode>,
  );
}

render(
  <main className="page" role="status">
    Đang tải dữ liệu mẫu…
  </main>,
);
fetchSampleData(new URL('data/demo.json', document.baseURI)).then(
  (demo) => render(<App demo={demo} />),
  () =>
    render(
      <main className="page">
        <div className="error-box" role="alert">
          Không đọc được dữ liệu mẫu FAMI Ship.{' '}
          <button onClick={() => location.reload()}>Tải lại</button>
        </div>
      </main>,
    ),
);
