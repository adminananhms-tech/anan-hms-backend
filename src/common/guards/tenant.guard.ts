/**
 * File: tenant.guard.ts
 *
 * Purpose:
 * Enforces multi-tenant data isolation by ensuring authenticated users
 * can only access resources belonging to their own clinic (tenant).
 *
 * Why this file exists:
 * The application is a multi-tenant SaaS where each clinic is a separate
 * tenant. Without this guard, a user with a valid JWT from Clinic A could
 * potentially access or modify data belonging to Clinic B by supplying a
 * different clinicId in the request URL, query, or body.
 *
 * Business rule:
 * - If the clinicId in the request does not match the clinicId encoded in
 *   the user's JWT, the request is rejected with a 403.
 * - SUPER_ADMIN bypasses tenant isolation because they manage all clinics.
 * - Public routes (@Public()) skip tenant checks entirely.
 * - Routes that don't carry a clinicId parameter are not cross-checked.
 *
 * Important:
 * - Removing this guard would break tenant isolation and allow cross-clinic
 *   data access — a critical security vulnerability in multi-tenant systems.
 * - The guard checks both generic clinicId params and the /clinics/:id path.
 * - Do not rely solely on this guard. Services should also validate clinic
 *   membership internally (defense in depth).
 *
 * WARNING:
 * Any change to how clinicId is extracted from requests must be mirrored
 * here or cross-tenant access vulnerabilities may be introduced.
 *
 * Related features:
 * All clinic-scoped API operations: Patients, Appointments, Billing,
 * Consultations, IPD, Lab, Users, Reports.
 */
import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@clinic-management/types';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

@Injectable()
export class TenantGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  /**
   * Function: canActivate
   *
   * Why:
   * Compares the clinicId in the incoming request against the clinicId embedded
   * in the user's JWT. If they differ, the request is denied to prevent
   * cross-tenant data access.
   *
   * Business rule:
   * - Public routes pass through without a tenant check.
   * - SUPER_ADMIN bypasses isolation — they are not bound to any single clinic.
   * - Only clinicId mismatches cause rejection; missing clinicId in the request
   *   does not fail the check (some routes don't carry it).
   *
   * Side effect:
   * This guard does not itself query the database. It relies entirely on the
   * clinicId that was embedded in the JWT at login time. If a user's clinic
   * association changes after token issuance, the old token still passes
   * until it expires — by design, for performance.
   */
  canActivate(context: ExecutionContext): boolean {
    // Bypass tenant check for public endpoints (e.g., /auth/login, /auth/register).
    // These routes are decorated with @Public() and must not require a clinic context.
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user = request.user;

    if (!user) {
      return false;
    }

    // SUPER_ADMIN manages all clinics and must not be constrained to any single
    // clinic tenant. Removing this bypass would prevent platform-level administration.
    if (user.role === UserRole.SUPER_ADMIN) {
      return true;
    }

    // Extract clinicId from the most common request locations.
    // This covers: path params (/clinics/:clinicId/...), query strings (?clinicId=...),
    // and request bodies ({ clinicId: "..." }).
    const clinicId =
      request.params.clinicId ||
      request.query.clinicId ||
      request.body.clinicId;

    // If a clinicId was provided and it does not match the user's JWT clinic,
    // this is a cross-tenant access attempt. Reject it.
    if (clinicId && user.clinicId && clinicId !== user.clinicId) {
      throw new ForbiddenException(
        'Forbidden: You do not have access to this tenant.',
      );
    }

    // Special handling for /clinics/:id routes where the id segment represents
    // the clinic being accessed. Cross-check against the user's clinic.
    const isClinicsRoute = request.url.includes('/clinics/');
    if (
      isClinicsRoute &&
      request.params.id &&
      user.clinicId &&
      request.params.id !== user.clinicId
    ) {
      throw new ForbiddenException(
        'Forbidden: You do not have access to this clinic.',
      );
    }

    return true;
  }
}
