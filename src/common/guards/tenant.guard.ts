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

  canActivate(context: ExecutionContext): boolean {
    // Bypass tenant check for public endpoints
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

    // Super Admin context bypasses isolation checks
    if (user.role === UserRole.SUPER_ADMIN) {
      return true;
    }

    // Extract clinicId from standard parameter patterns
    const clinicId =
      request.params.clinicId ||
      request.query.clinicId ||
      request.body.clinicId;

    if (clinicId && user.clinicId && clinicId !== user.clinicId) {
      throw new ForbiddenException(
        'Forbidden: You do not have access to this tenant.',
      );
    }

    // If matching endpoint /clinics/:id, cross-check id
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
