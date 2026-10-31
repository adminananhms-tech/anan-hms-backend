import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { ERROR_CODES, getErrorInfo } from '@clinic-management/config';

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('ExceptionFilter');

  catch(exception: any, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let errorCode: string = ERROR_CODES.INTERNAL_SERVER_ERROR;
    let message = 'Internal server error';
    let errors: any[] = [];
    let details: any = undefined;

    // 1. Handle AppException & HttpException
    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const resContent = exception.getResponse();
      if (typeof resContent === 'object' && resContent !== null) {
        const anyRes = resContent as any;
        errorCode =
          anyRes.errorCode ||
          (status === 404
            ? ERROR_CODES.NOT_FOUND
            : status === 403
              ? ERROR_CODES.FORBIDDEN
              : status === 401
                ? ERROR_CODES.UNAUTHORIZED
                : status === 409
                  ? ERROR_CODES.CONFLICT
                  : ERROR_CODES.BAD_REQUEST);
        message = anyRes.message || exception.message;
        details = anyRes.details;
        errors = Array.isArray(anyRes.message)
          ? anyRes.message
          : anyRes.errors || [];
      } else {
        message = exception.message;
      }
    }
    // 2. Handle Prisma Database Exceptions
    else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      switch (exception.code) {
        case 'P2002': // Unique constraint failed
          status = HttpStatus.CONFLICT;
          errorCode = ERROR_CODES.CONFLICT;
          message =
            'A resource with these unique parameters already exists in the clinic database.';
          const target = (exception.meta?.target as string[]) || [];
          errors = target.map((field) => `${field} must be unique`);
          break;
        case 'P2025': // Record not found
          status = HttpStatus.NOT_FOUND;
          errorCode = ERROR_CODES.NOT_FOUND;
          message =
            'The requested database record does not exist or has been removed.';
          break;
        case 'P2003': // Foreign key constraint failed
          status = HttpStatus.BAD_REQUEST;
          errorCode = ERROR_CODES.BAD_REQUEST;
          message = 'Foreign key relational dependency constraint failed.';
          break;
        default:
          status = HttpStatus.BAD_REQUEST;
          errorCode = ERROR_CODES.BAD_REQUEST;
          message = `Database engine query error: ${exception.message}`;
          break;
      }
    }
    // 3. Handle standard JavaScript Error
    else if (exception instanceof Error) {
      message = exception.message;
    }

    // Resolve human-friendly message if available
    const resolvedInfo = getErrorInfo(errorCode, message, status);
    if (!message || message === 'Internal server error') {
      message = resolvedInfo.message;
    }

    // Structured logging with full error trace for Vercel/Cloud log monitors
    try {
      const logPayload = {
        timestamp: new Date().toISOString(),
        method: request.method,
        url: request.url,
        ip: request.ip,
        statusCode: status,
        errorCode,
        errorMessage: message,
        errors: errors.length > 0 ? errors : undefined,
      };

      if (status >= 500) {
        this.logger.error(
          `💥 [API ERROR 500] ${request.method} ${request.url} | Code: ${errorCode} | Message: ${exception?.message || message} | Details: ${JSON.stringify(logPayload)}`,
          exception?.stack ||
            (exception instanceof Error ? exception.stack : undefined),
        );
      } else {
        this.logger.warn(
          `⚠️ [API CLIENT WARN ${status}] ${request.method} ${request.url} | Code: ${errorCode} | Message: ${message}`,
        );
      }
    } catch (logErr: any) {
      console.error('Failed to format exception log:', logErr);
    }

    // Output unified structured error response
    try {
      const isProduction = process.env.NODE_ENV === 'production';
      response.status(status).json({
        success: false,
        statusCode: status,
        errorCode,
        message:
          status === HttpStatus.BAD_REQUEST && errors.length > 0
            ? 'Request validation failed'
            : message,
        details,
        errors: errors.length > 0 ? errors : undefined,
        timestamp: new Date().toISOString(),
        path: request.url,
        stack: !isProduction && status >= 500 ? exception?.stack : undefined,
      });
    } catch (sendErr: any) {
      this.logger.error(
        `Critical: Failed to send error response: ${sendErr.message}`,
      );
      response.status(500).json({
        success: false,
        statusCode: 500,
        errorCode: ERROR_CODES.INTERNAL_SERVER_ERROR,
        message: 'A fatal server error occurred while processing the request',
        timestamp: new Date().toISOString(),
      });
    }
  }
}
