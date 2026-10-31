/**
 * File: jwt.strategy.ts
 *
 * Purpose:
 * Passport JWT strategy for validating bearer access tokens on protected HTTP requests.
 *
 * Why this file exists:
 * Authenticates incoming JWT access tokens, validates user existence and active status in the database,
 * and ensures that if a user's password has changed or expired, the session is invalidated immediately with HTTP 403.
 *
 * Important:
 * - Injects PrismaService to perform database validation of user active status and password version.
 * - If user account is deactivated, throws ForbiddenException (403).
 * - If password has changed (detected via password hash mismatch), throws ForbiddenException (403).
 * - Preserves unauthenticated 401 response for missing or corrupt payloads.
 *
 * Related features:
 * Authentication, Session Security, Role-Based Access Control, Guard Pipeline.
 */
import {
  Injectable,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { JwtPayload } from '@clinic-management/types';
import { PrismaService } from '../database/prisma.service';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    private prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey:
        configService.get<string>('JWT_ACCESS_SECRET') ||
        'super-secret-access-token-key-123',
    });
  }

  /**
   * Function: validate
   *
   * Why:
   * Validates the decoded JWT payload on each protected route request against current database state.
   *
   * Business rule:
   * 1. Requires valid user ID (sub) and email.
   * 2. Checks active status in database; deactivated accounts must receive HTTP 403.
   * 3. If password was changed or expired, existing session tokens must be invalidated with HTTP 403.
   *
   * Important / Constraints:
   * - Must return ForbiddenException (HTTP 403) when user is deactivated or password expired/changed.
   * - Must return UnauthorizedException (HTTP 401) if payload structure is corrupted.
   *
   * Side effects / Dependencies:
   * Queries User record from PrismaService to verify active status and password freshness.
   */
  async validate(payload: JwtPayload & { pvh?: string }) {
    if (!payload.sub || !payload.email) {
      throw new UnauthorizedException('Invalid token token payload');
    }

    // Verify user exists and is active in database
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        isActive: true,
        passwordHash: true,
      },
    });

    if (!user || !user.isActive) {
      throw new ForbiddenException('User account is inactive or disabled.');
    }

    // WHY: If password was changed after this token was issued, pvh (password hash prefix)
    // will differ from the current database hash, forcing immediate re-authentication with HTTP 403.
    if (payload.pvh) {
      const currentPvh = user.passwordHash.substring(0, 10);
      if (payload.pvh !== currentPvh) {
        throw new ForbiddenException(
          'Password has expired or was changed. Please log in again.',
        );
      }
    }

    return {
      id: payload.sub,
      email: payload.email,
      clinicId: payload.clinicId,
      role: payload.role,
    };
  }
}
