import { ConsoleLogger, Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { appRole } from './app-role.js';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { AuthService } from './auth/auth.service.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    // One JSON object per line in production (the Docker image sets NODE_ENV), so log
    // platforms can filter by field; readable coloured text in development.
    logger: new ConsoleLogger({
      json: process.env.NODE_ENV === 'production',
      flattenParams: true,
      redact: ['authorization', 'password', 'target', 'signingSecret'],
    }),
  });
  configureApp(app);

  // Lets Nest close DB connections and stop the scheduler cleanly on SIGTERM (docker stop).
  app.enableShutdownHooks();

  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  Logger.log(
    `PulseBoard (role: ${appRole()}) listening on http://localhost:${port}/api`,
    'Bootstrap',
  );
  if (!app.get(AuthService).required) {
    Logger.warn('ADMIN_PASSWORD is not set: anyone who can reach the API can change monitors', 'Bootstrap');
  }
}
await bootstrap();
