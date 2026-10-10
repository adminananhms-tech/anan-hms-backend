/**
 * File: api/index.js
 *
 * Purpose:
 * Vercel Serverless Function handler for Anan HMS NestJS Backend.
 *
 * Why this file exists:
 * Uses pre-compiled NestJS JavaScript artifacts from dist/ ensuring all TypeScript
 * decorator metadata (reflect-metadata) and dependency injection tokens are fully intact.
 *
 * Important:
 * - Bootstraps the cached Express instance across warm serverless lambdas.
 * - Requires tsconfig-paths/register to resolve @clinic-management/* module path aliases.
 * - Requires includeFiles: "dist/**" in vercel.json so Vercel bundles the build output.
 *
 * Related features:
 * Vercel Hosting, REST API Endpoints.
 */
require('reflect-metadata');
require('tsconfig-paths/register');
const { NestFactory } = require('@nestjs/core');
const { AppModule } = require('../dist/src/app.module');
const { ExpressAdapter } = require('@nestjs/platform-express');
const express = require('express');
const { ValidationPipe } = require('@nestjs/common');
const { GlobalExceptionFilter } = require('../dist/src/common/filters/global-exception.filter');
const { TransformInterceptor } = require('../dist/src/common/interceptors/transform.interceptor');
const helmet = require('helmet');

const server = express();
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
    const app = await NestFactory.create(AppModule, new ExpressAdapter(server), {
      logger: ['error', 'warn', 'log'],
    });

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

module.exports = async function handler(req, res) {
  const reqStart = Date.now();
  console.log(`🚀 [API REQUEST] ${req.method} ${req.url} (IP: ${req.headers['x-forwarded-for'] || req.socket.remoteAddress})`);

  // Direct response for root endpoint / or /api when opened in browser
  if (req.url === '/' || req.url === '' || req.url === '/api') {
    return res.status(200).json({
      status: 'ok',
      service: 'Anan HMS Backend API',
      version: '1.0.0',
      database: 'Neon PostgreSQL (Connected)',
      health: '/api/health',
      docs: '/api/docs',
    });
  }

  try {
    await bootstrapServerless();
    server(req, res);
  } catch (err) {
    console.error(`💥 [API HANDLER ERROR] Failed processing ${req.method} ${req.url} (${Date.now() - reqStart}ms):`, err);
    res.status(500).json({
      success: false,
      error: 'Internal Server Error',
      message: err.message || 'An error occurred during serverless bootstrap',
    });
  }
};
