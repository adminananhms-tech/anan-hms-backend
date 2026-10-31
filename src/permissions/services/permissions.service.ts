import {
  Injectable,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import {
  UserRole,
  Permission,
  ROLE_PERMISSIONS,
  MASTER_PERMISSION_CATALOG,
  PermissionDefinition,
  RolePermissionsResponse,
  UpdateRolePermissionsDto,
  UserContext,
  PermissionScope,
} from '@clinic-management/types';
import { Role } from '@prisma/client';

@Injectable()
export class PermissionsService {
  constructor(private prisma: PrismaService) {}

  /**
   * Return the master catalog of all available permissions grouped by module
   */
  getCatalog(): {
    catalog: PermissionDefinition[];
    modules: string[];
    total: number;
  } {
    const modules = Array.from(
      new Set(MASTER_PERMISSION_CATALOG.map((p) => p.module)),
    );
    return {
      catalog: MASTER_PERMISSION_CATALOG,
      modules,
      total: MASTER_PERMISSION_CATALOG.length,
    };
  }

  /**
   * Get active permissions and scopes for a specific role in a clinic
   */
  async getRolePermissions(
    clinicId: string,
    role: UserRole,
  ): Promise<RolePermissionsResponse> {
    if (!clinicId) {
      throw new BadRequestException('Clinic context is required.');
    }

    const prismaRole = role as unknown as Role;
    const customPermissions = await this.prisma.clinicRolePermission.findMany({
      where: {
        clinicId,
        role: prismaRole,
      },
    });

    if (customPermissions.length > 0) {
      const permissions = customPermissions.map((cp) => cp.permission);
      const scopes: Record<string, PermissionScope> = {};
      customPermissions.forEach((cp) => {
        scopes[cp.permission] = (cp.scope as PermissionScope) || 'ALL';
      });

      return {
        role,
        permissions,
        scopes,
        isCustomized: true,
      };
    }

    // Return defaults if no clinic customization exists
    const defaultPerms = ROLE_PERMISSIONS[role] || [];
    const scopes: Record<string, PermissionScope> = {};
    defaultPerms.forEach((p) => {
      scopes[p] = 'ALL';
    });

    return {
      role,
      permissions: defaultPerms,
      scopes,
      isCustomized: false,
    };
  }

  /**
   * Get all active permissions for all roles in a clinic
   */
  async getAllRolePermissions(
    clinicId: string,
  ): Promise<Record<string, RolePermissionsResponse>> {
    const roles = [
      UserRole.CLINIC_ADMIN,
      UserRole.DOCTOR,
      UserRole.RECEPTIONIST,
      UserRole.LAB_STAFF,
      UserRole.PATIENT,
    ];

    const result: Record<string, RolePermissionsResponse> = {};
    for (const r of roles) {
      result[r] = await this.getRolePermissions(clinicId, r);
    }
    return result;
  }

  /**
   * Update role permissions for a clinic
   */
  async updateRolePermissions(
    clinicId: string,
    role: UserRole,
    user: UserContext,
    dto: UpdateRolePermissionsDto,
  ): Promise<RolePermissionsResponse> {
    if (!clinicId) {
      throw new BadRequestException('Clinic context is required.');
    }

    if (
      user.role !== UserRole.SUPER_ADMIN &&
      user.role !== UserRole.CLINIC_ADMIN
    ) {
      throw new ForbiddenException(
        'Only Clinic Administrators or Super Admins can configure role permissions.',
      );
    }

    // Safety Rule: Clinic Admin cannot remove root administrative governance permissions from themselves
    if (role === UserRole.CLINIC_ADMIN) {
      const essentialAdminPermissions: Permission[] = [
        Permission.CLINIC_SETTINGS,
        Permission.CLINIC_SETTINGS_UPDATE,
        Permission.ROLES_PERMISSIONS_MANAGE,
        Permission.STAFF_VIEW,
        Permission.USER_MANAGE,
        Permission.DASHBOARD_VIEW,
      ];

      const missingEssential = essentialAdminPermissions.filter(
        (ep) => !dto.permissions.includes(ep),
      );

      if (missingEssential.length > 0) {
        throw new BadRequestException(
          `Cannot remove essential administrative permissions from Clinic Admin: ${missingEssential.join(', ')}.`,
        );
      }
    }

    const prismaRole = role as unknown as Role;

    // Fetch old state for audit logging
    const previous = await this.getRolePermissions(clinicId, role);

    // Run in transaction: replace existing records with new assignments
    await this.prisma.$transaction(async (tx) => {
      await tx.clinicRolePermission.deleteMany({
        where: {
          clinicId,
          role: prismaRole,
        },
      });

      if (dto.permissions.length > 0) {
        const createData = dto.permissions.map((perm) => ({
          clinicId,
          role: prismaRole,
          permission: perm,
          scope: dto.scopes?.[perm] || 'ALL',
          assignedBy: user.id,
        }));

        await tx.clinicRolePermission.createMany({
          data: createData,
        });
      }

      // Record immutable audit log
      await tx.auditLog.create({
        data: {
          clinicId,
          userId: user.id,
          action: 'ROLE_PERMISSIONS_UPDATED',
          entity: 'ROLE_PERMISSIONS',
          entityId: `${clinicId}:${role}`,
          ipAddress: '127.0.0.1',
          userAgent: 'System/PermissionsManager',
          oldValue: {
            role,
            permissions: previous.permissions,
            scopes: previous.scopes,
          },
          newValue: {
            role,
            permissions: dto.permissions,
            scopes: dto.scopes || {},
          },
        },
      });
    });

    return this.getRolePermissions(clinicId, role);
  }

  /**
   * Reset role permissions back to system defaults
   */
  async resetRolePermissions(
    clinicId: string,
    role: UserRole,
    user: UserContext,
  ): Promise<RolePermissionsResponse> {
    if (!clinicId) {
      throw new BadRequestException('Clinic context is required.');
    }

    if (
      user.role !== UserRole.SUPER_ADMIN &&
      user.role !== UserRole.CLINIC_ADMIN
    ) {
      throw new ForbiddenException(
        'Only Clinic Administrators or Super Admins can reset role permissions.',
      );
    }

    const prismaRole = role as unknown as Role;

    await this.prisma.$transaction(async (tx) => {
      await tx.clinicRolePermission.deleteMany({
        where: {
          clinicId,
          role: prismaRole,
        },
      });

      await tx.auditLog.create({
        data: {
          clinicId,
          userId: user.id,
          action: 'ROLE_PERMISSIONS_RESET',
          entity: 'ROLE_PERMISSIONS',
          entityId: `${clinicId}:${role}`,
          ipAddress: '127.0.0.1',
          userAgent: 'System/PermissionsManager',
          newValue: {
            role,
            status: 'RESTORED_TO_SYSTEM_DEFAULT',
          },
        },
      });
    });

    return this.getRolePermissions(clinicId, role);
  }

  /**
   * Check if a specific clinic role has a permission
   */
  async checkPermission(
    clinicId: string,
    role: UserRole,
    requiredPermission: Permission,
  ): Promise<{ allowed: boolean; scope: PermissionScope }> {
    if (role === UserRole.SUPER_ADMIN) {
      return { allowed: true, scope: 'ALL' };
    }

    const rolePerms = await this.getRolePermissions(clinicId, role);
    const allowed = rolePerms.permissions.includes(requiredPermission);
    const scope = rolePerms.scopes[requiredPermission] || 'ALL';

    return { allowed, scope };
  }
}
