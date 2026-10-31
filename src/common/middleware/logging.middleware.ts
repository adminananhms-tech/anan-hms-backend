/**
 * File: logging.middleware.ts
 *
 * Purpose:
 * HTTP Request and Response telemetry logging middleware for the Anan HMS backend.
 *
 * Why this file exists:
 * Tracks all incoming HTTP requests, execution duration, response status codes,
 * client IP addresses, and logs sanitized request payloads for debugging and audit visibility.
 *
 * Important:
 * - Wraps all processing in try-catch blocks to guarantee middleware never fails requests.
 * - Sanitizes sensitive fields (password, token, secret) to prevent credential leakage in logs.
 *
 * Related features:
 * Telemetry, Vercel Real-time Logs, Security Auditing.
 */
import { Injectable, NestMiddleware, Logger } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';

@Injectable()
export class LoggingMiddleware implements NestMiddleware {
  private readonly logger = new Logger('HTTP');

  use(req: Request, res: Response, next: NextFunction) {
    const { method, originalUrl, ip, headers } = req;
    const startTime = Date.now();
    const userAgent = headers['user-agent'] || 'Unknown-Client';

    // Sanitize request body to prevent logging sensitive authentication credentials
    let sanitizedBody: any = undefined;
    try {
      if (req.body && typeof req.body === 'object') {
        sanitizedBody = { ...req.body };
        const sensitiveKeys = [
          'password',
          'refreshToken',
          'token',
          'secret',
          'passwordHash',
        ];
        for (const key of sensitiveKeys) {
          if (key in sanitizedBody) {
            sanitizedBody[key] = '[REDACTED]';
          }
        }
      }
    } catch {
      sanitizedBody = undefined;
    }

    res.on('finish', () => {
      try {
        const { statusCode } = res;
        const duration = Date.now() - startTime;
        const statusIcon =
          statusCode >= 500 ? '❌' : statusCode >= 400 ? '⚠️' : '✅';

        const bodyInfo =
          sanitizedBody && Object.keys(sanitizedBody).length > 0
            ? ` | Body: ${JSON.stringify(sanitizedBody)}`
            : '';

        const logMsg = `${statusIcon} [${method}] ${originalUrl} -> ${statusCode} (${duration}ms) | IP: ${ip} | UA: ${userAgent.slice(0, 45)}${bodyInfo}`;

        if (statusCode >= 500) {
          this.logger.error(logMsg);
        } else if (statusCode >= 400) {
          this.logger.warn(logMsg);
        } else {
          this.logger.log(logMsg);
        }
      } catch (err: any) {
        this.logger.error(`Failed to record response log: ${err.message}`);
      }
    });

    try {
      next();
    } catch (err: any) {
      this.logger.error(
        `Error in middleware chain for [${method}] ${originalUrl}: ${err.message}`,
      );
      next(err);
    }
  }
}
