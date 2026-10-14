/**
 * File: jwt-auth.guard.ts
 *
 * Purpose:
 * Primary route protection guard enforcing JWT authentication on all non-public endpoints.
 *
 * Why this file exists:
 * Inspects incoming requests for valid Bearer tokens, permits routes explicitly decorated with @Public(),
 * and intercepts authentication results from Passport. When tokens are expired (e.g. after the 24-hour session
 * window) or passwords expire/change, it returns HTTP 403 Forbidden so clients can redirect users to the login screen.
 *
 * Important:
 * - When token expiration occurs (TokenExpiredError), throws ForbiddenException (403).
 * - When no token or corrupted token is provided, throws UnauthorizedException (401).
 * - Re-throws ForbiddenException from JwtStrategy (e.g. password changed or account disabled).
 *
 * Related features:
 * Global Guard pipeline, Session Expiration, Auto-Logout.
 */
import {
  Injectable,
  ExecutionContext,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { IS_PUBLIC_KEY } from '../common/decorators/public.decorator';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private reflector: Reflector) {
    super();
  }

  canActivate(context: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }
    return super.canActivate(context);
  }

  /**
   * Function: handleRequest
   *
   * Why:
   * Customizes Passport's error handling to distinguish between unauthenticated requests (401)
   * and expired session/password tokens (403).
   *
   * Business rule:
   * Sessions expire after 24 hours. When a token is expired or password has expired/changed,
   * the request must return HTTP 403 Forbidden, signalling client apps to redirect to login.
   *
   * Important / Constraints:
   * - Missing / completely invalid tokens must return 401 Unauthorized.
   * - Expired tokens and changed passwords must return 403 Forbidden.
   */
  handleRequest(err: any, user: any, info: any, context: ExecutionContext) {
    if (err instanceof ForbiddenException) {
      throw err;
    }

    // WHY: If JWT has expired (after 24h lifetime), return 403 Forbidden as required by session policy
    if (
      info?.name === 'TokenExpiredError' ||
      info?.message?.toLowerCase().includes('expired')
    ) {
      throw new ForbiddenException(
        'Session or password has expired. Please log in again.',
      );
    }

    if (err) {
      throw err;
    }

    if (!user) {
      throw new UnauthorizedException(
        info?.message || 'Authentication required.',
      );
    }

    return user;
  }
}

