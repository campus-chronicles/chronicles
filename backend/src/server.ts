import { createApp } from './app';
import { config } from './config';

const server = createApp().listen(config.port, '0.0.0.0', () => console.log(`Campus Chronicles API listening on 0.0.0.0:${config.port}`));
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => server.close(() => process.exit(0)));
