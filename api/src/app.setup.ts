import { ValidationPipe } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { Application, NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { appRole, workerRoutesOnly } from './app-role.js';
import { requestLogging } from './common/request-logging.js';

/**
 * Applies the app-wide HTTP configuration. Shared by main.ts and the HTTP
 * end-to-end tests, so the tests exercise exactly what production runs.
 */
export function configureApp(app: INestApplication): void {
  // Every route lives under /api, so Nginx (and the Vite dev proxy) can forward
  // one prefix to the API and serve everything else as the React app.
  app.setGlobalPrefix('api');

  // A request ID on every response, and one structured log line per request.
  app.use(requestLogging);

  if (appRole() === 'worker') app.use(workerRoutesOnly);

  // Render's static-site rewrite buffers streamed responses, so the deployed page opens
  // the event stream on the API's own URL. Only this read-only route, without cookies or
  // tokens, accepts that one origin; everything else stays same-origin (no CORS).
  const eventsOrigin = process.env.EVENTS_ALLOWED_ORIGIN;
  if (eventsOrigin) {
    app.use('/api/events', (req: Request, res: Response, next: NextFunction) => {
      res.setHeader('Vary', 'Origin');
      if (req.headers.origin === eventsOrigin)
        res.setHeader('Access-Control-Allow-Origin', eventsOrigin);
      next();
    });
  }

  // Other sites (e.g. the owner's portfolio) may read the public status feed, and only it:
  // GET /api/status, never its sub-routes or any other endpoint.
  const statusOrigins = (process.env.STATUS_ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  if (statusOrigins.length) {
    app.use('/api/status', (req: Request, res: Response, next: NextFunction) => {
      if (req.method === 'GET' && (req.path === '/' || req.path === '')) {
        res.setHeader('Vary', 'Origin');
        const origin = req.headers.origin;
        if (origin && statusOrigins.includes(origin)) res.setHeader('Access-Control-Allow-Origin', origin);
      }
      next();
    });
  }

  // Standard security headers (nosniff, frame-ancestors, HSTS, a CSP for Swagger UI...).
  app.use(helmet());

  // The API always sits behind a proxy (nginx, Render), so the client's IP, used by the
  // rate limiter, comes from X-Forwarded-For. shortcut: a client can spoof that header
  // to dodge the limit; trust only the known proxy hop count if abuse appears.
  (app.getHttpAdapter().getInstance() as Application).set('trust proxy', true);

  // Every request body and query is validated against its DTO:
  // unknown fields are rejected (400) and values are converted to their declared types.
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );

  // Interactive API docs at /api/docs (OpenAPI JSON at /api/docs-json).
  const openApi = new DocumentBuilder()
    .setTitle('PulseBoard API')
    .setDescription(
      'Uptime monitoring and public status pages: monitors, scheduled HTTP checks, ' +
        'incidents, uptime and latency analytics.',
    )
    .setVersion('1.0')
    // Changes need a token from POST /api/auth/login when ADMIN_PASSWORD is set.
    .addBearerAuth()
    .addSecurityRequirements('bearer')
    .build();
  SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, openApi));
}
