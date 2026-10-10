/**
 * File: api/index.ts
 *
 * Purpose:
 * Vercel Serverless Function entry point for the Anan HMS NestJS Backend.
 *
 * Why this file exists:
 * Adapts NestJS to run on Vercel's serverless runtime using ExpressAdapter, caching the
 * initialized NestJS application instance across warm lambdas for optimal performance.
 *
 * Important:
 * - Re-uses the bootstrapped Express server instance across warm serverless invocations.
 * - Enforces the same validation pipes, filters, CORS, and security middleware as main.ts.
 *
 * Related features:
 * Vercel Serverless Hosting, All API endpoints.
 */
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { ExpressAdapter } from '@nestjs/platform-express';
import express, { Express, Request, Response } from 'express';
import { ValidationPipe } from '@nestjs/common';
import { GlobalExceptionFilter } from '../src/common/filters/global-exception.filter';
import { TransformInterceptor } from '../src/common/interceptors/transform.interceptor';
import helmet from 'helmet';

const server: Express = express();
let isAppInitialized = false;

server.get('/', (req, res) => {
  res.json({
    status: 'ok',
    service: 'Anan HMS API',
    message: 'Backend is active and running',
    health: '/api/health',
  });
});

async function bootstrapServerless() {
  if (!isAppInitialized) {
    const app = await NestFactory.create(AppModule, new ExpressAdapter(server));

    app.use(
      helmet({
        contentSecurityPolicy: false,
        crossOriginEmbedderPolicy: false,
      }),
    );

    app.setGlobalPrefix('api');

    app.enableCors({
      origin: '*',
      credentials: true,
    });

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

    app.useGlobalFilters(new GlobalExceptionFilter());
    app.useGlobalInterceptors(new TransformInterceptor());

    await app.init();
    isAppInitialized = true;
  }
}

export default async function handler(req: Request, res: Response) {
  await bootstrapServerless();
  server(req, res);
}
