import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { ValidationPipe, VersioningType } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import compression from 'compression';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';
import { PrismaClientExceptionFilter } from './common/filters/prisma-exception.filter';
import { CustomLogger } from './common/logger/custom-logger.service';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: new CustomLogger(),
  });

  // Found-item photos are sent as compressed images inside JSON: allow up to 1 MB per request.
  app.useBodyParser('json', { limit: '1mb' });

  // Enable NestJS shutdown hooks for graceful termination (SIGTERM / SIGINT)
  app.enableShutdownHooks();

  // 0. Helmet: HTTP security headers (Allowing cross-origin file downloads & streams)
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      xDownloadOptions: false,
    }),
  );
  const cookieSecret = process.env.COOKIE_SECRET || 'orvyn-pms-cookie-secret-dev';
  app.use(cookieParser(cookieSecret));
  // Gzip JSON responses: booking and invoice lists shrink about 5-10x over the wire.
  app.use(compression({ threshold: 1024 }));

  // 1. Enable Global API Prefix & URI Versioning (/api/v1/...)
  const prefix = process.env.API_PREFIX || 'api';
  const defaultVersion = process.env.API_VERSION || '1';

  app.setGlobalPrefix(prefix);
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion,
  });

  // 2. CORS configuration (allowing credentials for HTTP-only cookies)
  const origins = process.env.CORS_ORIGINS?.split(',') || [
    'http://localhost:3000',
    'http://localhost:3001',
    'http://localhost:5173',
  ];
  app.enableCors({
    origin: origins,
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    credentials: true,
    exposedHeaders: ['Content-Disposition', 'Content-Length'],
  });

  // 3. Global Pipe for Validation & DTO Transformation
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
    }),
  );

  // 4. Global Exception Filter & Response Transform Interceptor
  app.useGlobalFilters(new HttpExceptionFilter(), new PrismaClientExceptionFilter());
  app.useGlobalInterceptors(new TransformInterceptor());

  // 5. Start Server
  const port = process.env.PORT || 4000;
  await app.listen(port);

  console.log(`🚀 Orvyn PMS Backend API is running on: http://localhost:${port}/${prefix}/v${defaultVersion}`);
}

bootstrap();
