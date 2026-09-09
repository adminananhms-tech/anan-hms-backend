/**
 * File: roles.guard.ts
 *
 * Purpose:
 * Enforces role-level access control on specific routes or controllers
 * decorated with @Roles(). This is the coarse-grained layer of the
 * two-layer auth system (Roles → Permissions).
 *
 * Why this file exists:
 * Some operations (e.g., creating users, updating clinic settings) must be
 * completely blocked for non-admin roles regardless of permission configuration.
 * RolesGuard provides an absolute role block that cannot be overridden by
 * the per-clinic Permissions system.
 *
 * Important:
 * - SUPER_ADMIN always bypasses role checks and can access all routes.
 * - RolesGuard runs BEFORE PermissionsGuard in the guard chain.
 * - Do not remove the SUPER_ADMIN bypass — it is required for platform management.
 * - Routes without @Roles() are not checked by this guard and proceed to
 *   PermissionsGuard (or are publicly accessible if also decorated with @Public()).
 *
 * Related features:
 * User Management (Invite, Create, Reset Password), Clinic Settings, Admin operations.
 */
import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@clinic-management/types';
import { ROLES_KEY } from '../decorators/roles.decorator';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  /**
   * Function: canActivate
   *
   * Why:
   * Checks whether the currently authenticated user holds one of the roles
   * listed in @Roles() on the route handler or controller class.
   *
   * Business rule:
   * - Routes without @Roles() are not checked here (returns true).
   * - SUPER_ADMIN bypasses the check unconditionally.
   * - Any other role not listed in @Roles() receives a 403 ForbiddenException.
   *
   * Side effect:
   * Does not call the database — purely in-memory check using the JWT-decoded
   * role from request.user. Changing JWT payload structure would break this.
   */
  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    // If the route has no @Roles() decorator, allow it to proceed.
    // PermissionsGuard handles the finer-grained check downstream.
    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user = request.user;
    if (!user) {
      return false;
    }

    // SUPER_ADMIN has unrestricted platform access across all routes and clinics.
    // This bypass must remain — removing it would prevent platform admins from
    // accessing administrative routes.
    if (user.role === UserRole.SUPER_ADMIN) {
      return true;
    }

    const hasRole = requiredRoles.includes(user.role);
    if (!hasRole) {
      throw new ForbiddenException(
        'You do not have permission to access this resource.',
      );
    }

    return true;
  }
}
