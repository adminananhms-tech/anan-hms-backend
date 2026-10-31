/**
 * File: permissions.guard.ts
 *
 * Purpose:
 * Enforces fine-grained permission checks on route handlers based on the
 * @RequirePermissions() decorator. Supports both static (role default) and
 * dynamic (per-clinic, database-driven) permission resolution.
 *
 * Why this file exists:
 * Role-based access control alone (RolesGuard) is too coarse for a multi-tenant
 * clinic SaaS where individual clinics can customize which actions each role
 * can perform. This guard adds a second check layer — permissions — on top of
 * role checks.
 *
 * Business rule:
 * - SUPER_ADMIN always has all permissions and bypasses all checks.
 * - If clinic-level custom permissions exist in the DB, they take precedence
 *   over the static ROLE_PERMISSIONS defaults.
 * - If no custom permissions are found, the static defaults from ROLE_PERMISSIONS
 *   are used as a safe fallback.
 *
 * Important:
 * - This guard is applied globally in app.module.ts alongside RolesGuard.
 * - PermissionsService is injected as @Optional() to prevent circular dependency
 *   issues. If it is unavailable, the guard falls back to static defaults.
 *   Do not make it a required dependency without resolving the circular reference.
 *
 * WARNING:
 * Modifying the fallback logic or removing the SUPER_ADMIN bypass affects
 * every protected route in the application. Test all role-permission flows
 * after any change.
 *
 * Related features:
 * Role & Permission Management, Clinic Settings, all admin-restricted operations.
 */
import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Optional,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  UserRole,
  Permission,
  ROLE_PERMISSIONS,
} from '@clinic-management/types';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';
import { PermissionsService } from '../../permissions/services/permissions.service';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private reflector: Reflector,
    // @Optional() prevents a circular dependency error between PermissionsModule
    // and the CommonModule that registers this guard globally.
    // If PermissionsService is unavailable, the guard degrades gracefully to static defaults.
    @Optional() private permissionsService?: PermissionsService,
  ) {}

  /**
   * Function: canActivate
   *
   * Why:
   * Called by NestJS before every request that hits a route with @RequirePermissions().
   * Resolves the required permissions from the decorator, reads the authenticated user
   * from the request, then checks whether the user holds all required permissions.
   *
   * Business rule:
   * - Routes without @RequirePermissions() are always allowed (returns true early).
   * - Unauthenticated requests are rejected (returns false, triggers 401).
   * - SUPER_ADMIN bypasses the check unconditionally.
   * - Clinic-level custom permissions (from DB) override static role defaults.
   *
   * Related behavior:
   * Works in conjunction with JwtAuthGuard (which populates request.user)
   * and RolesGuard (which checks the role first).
   */
  canActivate(context: ExecutionContext): boolean | Promise<boolean> {
    const requiredPermissions = this.reflector.getAllAndOverride<Permission[]>(
      PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );

    // If no @RequirePermissions() decorator is present, the route is not
    // permission-gated. Allow access without a check.
    if (!requiredPermissions || requiredPermissions.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user = request.user;

    // Unauthenticated requests must not reach permission checks.
    // JwtAuthGuard should have already rejected them, but this is a safety net.
    if (!user) {
      return false;
    }

    // Super Admin retains root platform clearance across all clinics and operations.
    // This bypass must remain in place — removing it would lock out platform admins.
    if (user.role === UserRole.SUPER_ADMIN) {
      return true;
    }

    // If the PermissionsService is available and the user has a clinic context,
    // perform a dynamic DB lookup for clinic-customized permissions.
    // This enables per-clinic role customization without code changes.
    if (this.permissionsService && user.clinicId) {
      return this.checkDynamicPermissions(user, requiredPermissions);
    }

    // Fallback to static ROLE_PERMISSIONS when no dynamic service is available.
    // This ensures the guard remains functional even without DB connectivity.
    const userPermissions = (ROLE_PERMISSIONS[user.role as UserRole] ||
      []) as string[];
    const hasAllPermissions = requiredPermissions.every((permission) =>
      userPermissions.includes(permission),
    );

    if (!hasAllPermissions) {
      throw new ForbiddenException(
        'You do not have the required permissions to access this operation.',
      );
    }

    return true;
  }

  /**
   * Function: checkDynamicPermissions
   *
   * Why:
   * Fetches clinic-specific custom permissions from the database to support
   * per-clinic permission customization managed via the Roles & Permissions UI.
   *
   * Business rule:
   * If a clinic has configured custom permissions for this role, those override
   * the static defaults from ROLE_PERMISSIONS entirely. If the DB lookup fails
   * (e.g., network error), falls back to static defaults to preserve availability.
   *
   * Important:
   * - Do not cache the result here without a cache invalidation mechanism,
   *   or permission changes made via the Roles & Permissions UI will not
   *   take effect until the cache expires.
   *
   * Related features:
   * Roles & Permissions Management → clinic-level role customization.
   */
  private async checkDynamicPermissions(
    user: any,
    requiredPermissions: Permission[],
  ): Promise<boolean> {
    let userPermissions: string[] = [];
    try {
      const roleData = await this.permissionsService!.getRolePermissions(
        user.clinicId,
        user.role as UserRole,
      );
      userPermissions = roleData.permissions;
    } catch {
      // Fallback to static role permissions if the DB lookup fails.
      // This prevents a database error from locking out all users.
      userPermissions = (ROLE_PERMISSIONS[user.role as UserRole] ||
        []) as string[];
    }

    const hasAllPermissions = requiredPermissions.every((permission) =>
      userPermissions.includes(permission),
    );

    if (!hasAllPermissions) {
      throw new ForbiddenException(
        'You do not have the required permissions to access this operation.',
      );
    }

    return true;
  }
}
