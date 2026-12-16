import { config } from './config.js';
import { createApp } from './app.js';

createApp().listen(config.port, () => console.log(`FAMI Ship API: http://localhost:${config.port}`));
