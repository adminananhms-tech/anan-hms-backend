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
      log: [
        { emit: 'event', level: 'error' },
        { emit: 'event', level: 'warn' },
      ],
    });
  }

  async onModuleInit() {
    let retries = 5;
    while (retries > 0) {
      try {
        await this.$connect();
        // Warm up connection pool eagerly at startup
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

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
