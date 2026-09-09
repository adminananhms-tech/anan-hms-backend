import { Injectable, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { AsyncLocalStorage } from 'async_hooks';
import * as crypto from 'crypto';

export const requestStore = new AsyncLocalStorage<Map<string, any>>();

@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction) {
    const store = new Map<string, any>();

    // Check if client provided x-request-id, otherwise generate one
    const rawId = req.headers['x-request-id'] || req.headers['request-id'];
    const requestId =
      typeof rawId === 'string'
        ? rawId
        : `req_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;

    store.set('requestId', requestId);

    // Set response header
    res.setHeader('x-request-id', requestId);

    requestStore.run(store, () => {
      next();
    });
  }
}

export function getRequestId(): string | undefined {
  const store = requestStore.getStore();
  return store?.get('requestId');
}
