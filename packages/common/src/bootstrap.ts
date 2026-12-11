import { Logger, RequestMethod, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';

import { correlationMiddleware } from './context.js';
import { AllExceptionsFilter } from './errors.js';

export const API_PREFIX = 'api/v1';

export interface BootstrapOptions {
  port: number;
  title: string;
  description: string;
  /** Optional hook to configure the Nest app before it starts listening (e.g. `app.useWebSocketAdapter(...)`). */
  configureApp?: (app: ReturnType<typeof NestFactory.create> extends Promise<infer A> ? A : never) => void | Promise<void>;
}

/**
 * Shared HTTP setup so every service behaves the same: versioned prefix,
 * correlation IDs, validation, one error shape, OpenAPI at /docs, graceful shutdown.
 */
export async function bootstrapService(appModule: unknown, options: BootstrapOptions) {
  // rawBody: signed webhooks (e.g. a payment gateway callback) are verified against the exact bytes received.
  const app = await NestFactory.create(appModule as never, { rawBody: true });
  // Services sit behind the gateway on a private network; trust X-Forwarded-For
  // only from private/loopback hops so req.ip (used for rate limits and audit) is the real client.
  app.getHttpAdapter().getInstance().set('trust proxy', 'loopback, linklocal, uniquelocal');
  app.use(correlationMiddleware);
  app.use(helmet());
  app.setGlobalPrefix(API_PREFIX, {
    exclude: [
      { path: 'health/live', method: RequestMethod.GET },
      { path: 'health/ready', method: RequestMethod.GET },
    ],
  });
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());
  app.enableShutdownHooks();

  if (options.configureApp) await options.configureApp(app);

  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle(options.title)
      .setDescription(options.description)
      .setVersion('1')
      .addBearerAuth()
      .build(),
  );
  SwaggerModule.setup('docs', app, document);

  await app.listen(options.port);
  new Logger('Bootstrap').log(`${options.title} listening on :${options.port}`);
  return app;
}
