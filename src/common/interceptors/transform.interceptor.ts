import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

export interface ResponseStructure<T> {
  success: boolean;
  data: T;
}

@Injectable()
export class TransformInterceptor<T> implements NestInterceptor<
  T,
  ResponseStructure<T> | T
> {
  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<ResponseStructure<T> | T> {
    return next.handle().pipe(
      map((data) => {
        const httpCtx = context.switchToHttp();
        const request = httpCtx.getRequest();

        // Bypass interceptor formatting for health check endpoints or Swagger UI assets
        if (request.url.endsWith('/health') || request.url.includes('/docs')) {
          return data;
        }

        // If the data is already formatted, skip wrapping
        if (
          data &&
          typeof data === 'object' &&
          'success' in data &&
          'data' in data
        ) {
          return data;
        }

        return {
          success: true,
          data: data ?? ({} as T),
        };
      }),
    );
  }
}
