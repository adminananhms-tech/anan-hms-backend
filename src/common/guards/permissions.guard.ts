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
    @Optional() private permissionsService?: PermissionsService,
  ) {}

  canActivate(context: ExecutionContext): boolean | Promise<boolean> {
    const requiredPermissions = this.reflector.getAllAndOverride<Permission[]>(
      PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!requiredPermissions || requiredPermissions.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user = request.user;
    if (!user) {
      return false;
    }

    // Super Admin retains root platform clearance
    if (user.role === UserRole.SUPER_ADMIN) {
      return true;
    }

    // If dynamic permissions service is available, perform dynamic DB lookup
    if (this.permissionsService && user.clinicId) {
      return this.checkDynamicPermissions(user, requiredPermissions);
    }

    const userPermissions = (ROLE_PERMISSIONS[user.role as UserRole] || []) as string[];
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
      userPermissions = (ROLE_PERMISSIONS[user.role as UserRole] || []) as string[];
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

