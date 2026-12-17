/**
 * File: health.controller.ts
 *
 * Purpose:
 * Exposes the public `/api/health` endpoint for uptime monitoring and keep-alive pings.
 *
 * Why this file exists:
 * Allows external cron/uptime monitors to verify API availability and keep both
 * the serverless runtime and Neon PostgreSQL connection pool warm.
 *
 * Important:
 * - Publicly accessible without JWT authentication (@Public()).
 * - Uses a lightweight `SELECT 1` query wrapped in try/catch so health checks
 *   report database connectivity without crashing on transient cold-starts.
 *
 * Related features:
 * System Uptime, GitHub Actions Keep-Alive Cron, Vercel Serverless Hosting.
 */
import { Controller, Get } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator';
import { PrismaService } from '../../database/prisma.service';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Function: getHealth
   *
   * Why:
   * Confirms the NestJS API is responsive and executes a minimal database query
   * to prevent Neon PostgreSQL from suspending during idle periods.
   *
   * Business rule:
   * Always returns HTTP 200 with `{ status: 'ok', db: 'connected' | 'degraded' }`.
   */
  @Public()
  @Get()
  @ApiOperation({ summary: 'Get application and database health status' })
  @ApiResponse({ status: 200, description: 'Service is healthy' })
  async getHealth() {
    let db = 'connected';
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      db = 'degraded';
    }

    return {
      status: 'ok',
      db,
      timestamp: new Date().toISOString(),
    };
  }
}
