/**
 * File: prisma.service.ts
 *
 * Purpose:
 * Wraps PrismaClient as an injectable NestJS service to manage the database
 * connection lifecycle, connection pool initialization, and graceful shutdown.
 *
 * Why this file exists:
 * NestJS dependency injection requires a plain class instance, not the raw
 * PrismaClient. This service bridges Prisma with the NestJS DI container and
 * adds connection retry logic to survive transient database startup delays
 * (common in containerized deployments where the database starts after the API).
 *
 * Important:
 * - The retry loop in onModuleInit handles temporary connectivity failures.
 *   Do not remove it or replace it with a single $connect() call without
 *   implementing an equivalent retry mechanism in the deployment layer.
 * - onModuleDestroy disconnects cleanly, preventing connection leaks on restart.
 *   Removing it could exhaust database connection pool limits over time.
 *
 * Related features:
 * Every service in the application that performs database operations depends
 * on this service. It is injected into AuthService, UsersService,
 * PermissionsService, AppointmentsService, and all other data-layer services.
 */
import {
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
  Logger,
} from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger('PrismaDatabasePool');

  constructor() {
    super({
      // Emit error and warning events so we can pipe them to the application
      // logger rather than letting Prisma log directly to stdout/stderr.
      // This keeps logging format consistent across the application.
      log: [
        { emit: 'event', level: 'error' },
        { emit: 'event', level: 'warn' },
      ],
    });
  }

  /**
   * Function: onModuleInit
   *
   * Why:
   * Called automatically by NestJS after the module is instantiated.
   * Establishes the Prisma database connection pool and warms it up
   * with a lightweight SELECT 1 query to pre-allocate connections.
   *
   * Business rule:
   * The application should not serve traffic until the database connection
   * is confirmed. The retry loop handles the common containerized deployment
   * scenario where the database becomes available a few seconds after the API.
   *
   * Important:
   * - Retries 5 times with 1.5-second gaps before throwing a fatal error.
   * - If all retries fail, the process exits — intentionally, so the container
   *   orchestrator can restart the service cleanly.
   * - Do not reduce retries below 3 without updating the deployment health check.
   */
  async onModuleInit() {
    let retries = 5;
    while (retries > 0) {
      try {
        await this.$connect();
        // Warm up connection pool eagerly at startup to avoid cold-start latency
        // on the first real API request hitting the database.
        await this.$queryRaw`SELECT 1`;
        break;
      } catch (err: any) {
        retries -= 1;
        if (retries === 0) {
          this.logger.error(
            `❌ Fatal: Database connection pool initialization failed: ${err.message}`,
            err.stack,
          );
          throw err;
        }
        this.logger.warn(
          `⚠️ Database connection attempt failed (${retries} retries remaining): ${err.message}. Retrying...`,
        );
        await new Promise((res) => setTimeout(res, 1500));
      }
    }
  }

  /**
   * Function: onModuleDestroy
   *
   * Why:
   * Called automatically by NestJS when the application is shutting down.
   * Closes the Prisma connection pool cleanly to prevent connection leaks.
   *
   * Side effect:
   * Allows the database server to release pooled connections immediately
   * instead of waiting for TCP timeout, which is especially important in
   * environments with strict connection limits (Supabase PgBouncer, RDS etc.).
   */
  async onModuleDestroy() {
    await this.$disconnect();
  }
}
