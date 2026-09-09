import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Response } from 'express';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  catch(exception: any, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    let message = 'Internal server error';
    let errors: any = null;

    if (exception instanceof HttpException) {
      const resContent = exception.getResponse();
      if (typeof resContent === 'object' && resContent !== null) {
        const anyRes = resContent as any;
        message = anyRes.message || exception.message;
        errors =
          anyRes.errors ||
          (Array.isArray(anyRes.message) ? anyRes.message : null);
      } else {
        message = exception.message;
      }
    } else if (exception instanceof Error) {
      message = exception.message;
    }

    // In production, we'd log the stack trace to a logging system
    console.error('[ExceptionFilter]', exception);

    response.status(status).json({
      statusCode: status,
      message: Array.isArray(errors) ? 'Validation failed' : message,
      errors: Array.isArray(errors) ? errors : undefined,
      timestamp: new Date().toISOString(),
    });
  }
}
