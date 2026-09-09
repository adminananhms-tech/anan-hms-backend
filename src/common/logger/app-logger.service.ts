import { Injectable, LoggerService, ConsoleLogger } from '@nestjs/common';
import { getRequestId } from '../middleware/request-id.middleware';

@Injectable()
export class AppLoggerService extends ConsoleLogger implements LoggerService {
  constructor(context?: string) {
    super(context || 'Application', {
      logLevels: ['error', 'warn', 'log'],
    });
  }

  log(message: any, context?: string) {
    // Suppress noisy internal NestJS bootstrap logs (route mapping, module loading)
    const ctx = context || this.context;
    if (
      ctx === 'RouterExplorer' ||
      ctx === 'RoutesResolver' ||
      ctx === 'InstanceLoader' ||
      ctx === 'NestFactory' ||
      ctx === 'WebSocketsController'
    ) {
      return;
    }

    super.log(this.decorateMessage(message), ctx);
  }

  error(message: any, stack?: string, context?: string) {
    super.error(this.decorateMessage(message), stack, context || this.context);
  }

  warn(message: any, context?: string) {
    super.warn(this.decorateMessage(message), context || this.context);
  }

  debug(message: any, context?: string) {
    if (process.env.DEBUG === 'true') {
      super.debug(this.decorateMessage(message), context || this.context);
    }
  }

  verbose(message: any, context?: string) {
    if (process.env.VERBOSE === 'true') {
      super.verbose(this.decorateMessage(message), context || this.context);
    }
  }

  private decorateMessage(message: any): string {
    const requestId = getRequestId();
    const prefix = requestId ? `[${requestId}] ` : '';
    const formatted =
      typeof message === 'object' ? JSON.stringify(message) : message;
    return `${prefix}${formatted}`;
  }
}
