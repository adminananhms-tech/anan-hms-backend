/**
 * File: main.ts
 *
 * Purpose:
 * Application bootstrap entry point for the Clinic Management SaaS backend.
 * Initializes the NestJS application with all global middleware, security
 * hardening, validation, error handling, and API documentation layers.
 *
 * Why this file exists:
 * Centralizes all cross-cutting bootstrap configuration so individual
 * modules remain focused on business logic and do not need to manage
 * global concerns such as security headers, CORS policy, or response shape.
 *
 * Important:
 * - Helmet is intentionally configured without CSP to support Swagger UI in dev.
 *   Enable CSP before deploying to production and configure the policy appropriately.
 * - CORS origin is set to '*' for development. Restrict to FRONTEND_URL in production.
 * - ValidationPipe uses 'whitelist: true' and 'forbidNonWhitelisted: true' to strip
 *   and reject unexpected properties — removing these would allow arbitrary properties
 *   to reach controllers, creating a data integrity risk.
 *
 * Related features:
 * All API routes, auth endpoints, and clinic management operations.
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ValidationPipe, Logger } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';
import { AppLoggerService } from './common/logger/app-logger.service';
import helmet from 'helmet';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    // Replace the default NestJS logger with a structured custom logger
    // that produces consistent JSON-compatible log output across all modules.
    logger: new AppLoggerService(),
  });

  const logger = new Logger('Bootstrap');

  // Security Hardening: Helmet adds security-related HTTP response headers.
  // contentSecurityPolicy: false — disabled here because Swagger UI inlines scripts
  // which would be blocked by a strict CSP. Must be enabled for production.
  // crossOriginEmbedderPolicy: false — avoids issues loading Swagger UI assets.
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
    }),
  );

  // All API routes are served under /api to separate them from future
  // non-API routes or health probes at the root level.
  app.setGlobalPrefix('api');

  // CORS is enabled broadly for local development.
  // In production, replace '*' with the exact frontend origin (FRONTEND_URL).
  // Credentials: true is required for cookie-based auth flows.
  app.enableCors({
    origin: '*',
    credentials: true,
  });

  // Graceful shutdown hooks ensure Prisma connections and any in-flight
  // requests are properly drained before the process exits.
  // Removing this could cause data corruption or dropped requests during
  // deployments or container restarts.
  app.enableShutdownHooks();

  // Global validation pipe enforces DTO schemas on every incoming request.
  // - whitelist: true — strips any properties not declared in the DTO class.
  // - forbidNonWhitelisted: true — throws 400 if unknown properties are sent.
  // - transform: true — automatically coerces incoming primitives to DTO types.
  // WARNING: Do not remove whitelist or forbidNonWhitelisted. They are the
  // primary defense against mass assignment and unexpected property injection.
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
    }),
  );

  // GlobalExceptionFilter catches all unhandled exceptions and formats them
  // into a consistent error response shape (see global-exception.filter.ts).
  // TransformInterceptor wraps successful responses in { success: true, data: ... }.
  // Both must remain registered together to keep the API response contract uniform.
  app.useGlobalFilters(new GlobalExceptionFilter());
  app.useGlobalInterceptors(new TransformInterceptor());

  // Swagger documentation is served at /api/docs.
  // Bearer auth scheme is added so developers can test authenticated endpoints.
  const config = new DocumentBuilder()
    .setTitle('Clinic Management SaaS')
    .setDescription('The Clinic Management SaaS API documentation')
    .setVersion('1.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document);

  const port = process.env.PORT ?? 4000;
  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
  await app.listen(port);

  logger.log(`Frontend Web App : ${frontendUrl}`);
  logger.log(`Backend API      : http://localhost:${port}/api`);
  logger.log(`API Swagger Docs : http://localhost:${port}/api/docs`);
  logger.log(`Health Endpoint  : http://localhost:${port}/api/health`);
}
bootstrap();
