import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Every route lives under /api, so Nginx (and the Vite dev proxy) can forward
  // one prefix to the API and serve everything else as the React app.
  app.setGlobalPrefix('api');

  // Every request body and query is validated against its DTO:
  // unknown fields are rejected (400) and values are converted to their declared types.
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );

  // Lets Nest close DB connections and stop the scheduler cleanly on SIGTERM (docker stop).
  app.enableShutdownHooks();

  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  Logger.log(`PulseBoard API listening on http://localhost:${port}/api`, 'Bootstrap');
}
await bootstrap();
