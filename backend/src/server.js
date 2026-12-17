import { config } from './config.js';
import { createApp } from './app.js';

if (!config.jwtSecret || config.jwtSecret === 'change-me') {
  throw new Error('Cần đặt JWT_SECRET riêng trong backend/.env trước khi chạy API.');
}

createApp().listen(config.port, config.host, () => console.log(`FAMI Ship API: http://${config.host}:${config.port}`));
