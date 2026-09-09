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
    logger: new AppLoggerService(),
  });

  const logger = new Logger('Bootstrap');

  // Security Hardening: Helmet HTTP Headers
  app.use(
    helmet({
      contentSecurityPolicy: false, // For Swagger UI compatibility in dev
      crossOriginEmbedderPolicy: false,
    }),
  );

  // Set global API prefix
  app.setGlobalPrefix('api');

  // Enable CORS
  app.enableCors({
    origin: '*', // For development
    credentials: true,
  });

  // Enable shutdown hooks for graceful termination
  app.enableShutdownHooks();

  // Global validation pipe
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

  // Global exception filter and success response interceptor
  app.useGlobalFilters(new GlobalExceptionFilter());
  app.useGlobalInterceptors(new TransformInterceptor());

  // Configure Swagger Documentation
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
