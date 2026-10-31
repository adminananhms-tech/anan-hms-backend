import { HttpException, HttpStatus } from '@nestjs/common';
import { ERROR_CODES, getErrorInfo } from '@clinic-management/config';

export class AppException extends HttpException {
  public readonly errorCode: string;
  public readonly customDetails?: any;

  constructor(
    errorCode: string,
    customMessage?: string,
    customStatus?: number,
    details?: any,
  ) {
    const errorInfo = getErrorInfo(
      errorCode,
      customMessage,
      customStatus || HttpStatus.BAD_REQUEST,
    );
    const message = customMessage || errorInfo.message;
    const statusCode = customStatus || errorInfo.statusCode;

    super(
      {
        success: false,
        statusCode,
        errorCode,
        message,
        details,
      },
      statusCode,
    );

    this.errorCode = errorCode;
    this.customDetails = details;
  }
}

export class NotFoundAppException extends AppException {
  constructor(
    errorCode: string = ERROR_CODES.NOT_FOUND,
    customMessage?: string,
  ) {
    super(errorCode, customMessage, HttpStatus.NOT_FOUND);
  }
}

export class ForbiddenAppException extends AppException {
  constructor(
    errorCode: string = ERROR_CODES.FORBIDDEN,
    customMessage?: string,
  ) {
    super(errorCode, customMessage, HttpStatus.FORBIDDEN);
  }
}

export class BadRequestAppException extends AppException {
  constructor(
    errorCode: string = ERROR_CODES.BAD_REQUEST,
    customMessage?: string,
    details?: any,
  ) {
    super(errorCode, customMessage, HttpStatus.BAD_REQUEST, details);
  }
}

export class UnauthorizedAppException extends AppException {
  constructor(
    errorCode: string = ERROR_CODES.UNAUTHORIZED,
    customMessage?: string,
  ) {
    super(errorCode, customMessage, HttpStatus.UNAUTHORIZED);
  }
}

export class ConflictAppException extends AppException {
  constructor(
    errorCode: string = ERROR_CODES.CONFLICT,
    customMessage?: string,
  ) {
    super(errorCode, customMessage, HttpStatus.CONFLICT);
  }
}
