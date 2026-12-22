import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { AuthService } from './auth/auth.service.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  configureApp(app);

  // Lets Nest close DB connections and stop the scheduler cleanly on SIGTERM (docker stop).
  app.enableShutdownHooks();

  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  Logger.log(`PulseBoard API listening on http://localhost:${port}/api`, 'Bootstrap');
  if (!app.get(AuthService).required) {
    Logger.warn('ADMIN_PASSWORD is not set: anyone who can reach the API can change monitors', 'Bootstrap');
  }
}
await bootstrap();
