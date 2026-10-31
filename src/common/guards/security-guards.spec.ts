import { Reflector } from '@nestjs/core';
import { PermissionsGuard } from './permissions.guard';
import { TenantGuard } from './tenant.guard';
import { RolesGuard } from './roles.guard';
import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Permission, UserRole } from '@clinic-management/types';
import { PermissionsService } from '../../permissions/services/permissions.service';

describe('Security Guards (Unit & Security Access Testing)', () => {
  let reflector: Reflector;
  let permissionsGuard: PermissionsGuard;
  let dynamicPermissionsGuard: PermissionsGuard;
  let mockPermissionsService: Partial<PermissionsService>;
  let tenantGuard: TenantGuard;
  let rolesGuard: RolesGuard;

  beforeEach(() => {
    reflector = new Reflector();
    mockPermissionsService = {
      getRolePermissions: jest.fn(),
    };
    permissionsGuard = new PermissionsGuard(reflector);
    dynamicPermissionsGuard = new PermissionsGuard(
      reflector,
      mockPermissionsService as PermissionsService,
    );
    tenantGuard = new TenantGuard(reflector);
    rolesGuard = new RolesGuard(reflector);
  });

  const createMockContext = (
    user: any,
    params: any = {},
    query: any = {},
    body: any = {},
    url = '/api/resource',
  ): ExecutionContext => {
    return {
      switchToHttp: () => ({
        getRequest: () => ({
          user,
          params,
          query,
          body,
          url,
        }),
      }),
      getHandler: () => ({}),
      getClass: () => ({}),
    } as any;
  };

  describe('PermissionsGuard (Static Fallback)', () => {
    it('should grant access to SUPER_ADMIN without checking permissions', () => {
      jest
        .spyOn(reflector, 'getAllAndOverride')
        .mockReturnValue([Permission.PATIENT_UPDATE]);

      const context = createMockContext({
        id: 'super-1',
        role: UserRole.SUPER_ADMIN,
      });

      expect(permissionsGuard.canActivate(context)).toBe(true);
    });

    it('should grant access to CLINIC_ADMIN by default for administrative routes', () => {
      jest
        .spyOn(reflector, 'getAllAndOverride')
        .mockReturnValue([Permission.ROLES_PERMISSIONS_MANAGE]);

      const context = createMockContext({
        id: 'admin-1',
        role: UserRole.CLINIC_ADMIN,
        clinicId: 'clinic-1',
      });

      expect(permissionsGuard.canActivate(context)).toBe(true);
    });

    it('should grant access when DOCTOR has default PATIENT_VIEW permission', () => {
      jest
        .spyOn(reflector, 'getAllAndOverride')
        .mockReturnValue([Permission.PATIENT_VIEW]);

      const context = createMockContext({
        id: 'doc-1',
        role: UserRole.DOCTOR,
        clinicId: 'clinic-1',
      });

      expect(permissionsGuard.canActivate(context)).toBe(true);
    });

    it('should grant access when RECEPTIONIST creates appointment', () => {
      jest
        .spyOn(reflector, 'getAllAndOverride')
        .mockReturnValue([Permission.APPOINTMENT_CREATE]);

      const context = createMockContext({
        id: 'rec-1',
        role: UserRole.RECEPTIONIST,
        clinicId: 'clinic-1',
      });

      expect(permissionsGuard.canActivate(context)).toBe(true);
    });

    it('should grant access when LAB_STAFF views lab requests', () => {
      jest
        .spyOn(reflector, 'getAllAndOverride')
        .mockReturnValue([Permission.LAB_VIEW]);

      const context = createMockContext({
        id: 'lab-1',
        role: UserRole.LAB_STAFF,
        clinicId: 'clinic-1',
      });

      expect(permissionsGuard.canActivate(context)).toBe(true);
    });

    it('should reject access with ForbiddenException when role lacks permission', () => {
      jest
        .spyOn(reflector, 'getAllAndOverride')
        .mockReturnValue([Permission.INVOICE_CREATE]);

      const context = createMockContext({
        id: 'lab-1',
        role: UserRole.LAB_STAFF,
        clinicId: 'clinic-1',
      });

      expect(() => permissionsGuard.canActivate(context)).toThrow(
        ForbiddenException,
      );
    });

    it('should return true if route requires no permissions', () => {
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(undefined);

      const context = createMockContext({
        id: 'user-1',
        role: UserRole.PATIENT,
      });

      expect(permissionsGuard.canActivate(context)).toBe(true);
    });

    it('should return false if request has no authenticated user', () => {
      jest
        .spyOn(reflector, 'getAllAndOverride')
        .mockReturnValue([Permission.PATIENT_VIEW]);

      const context = createMockContext(null);

      expect(permissionsGuard.canActivate(context)).toBe(false);
    });
  });

  describe('PermissionsGuard (Dynamic DB Lookup)', () => {
    it('should allow access when permission is dynamically added in database for a role', async () => {
      jest
        .spyOn(reflector, 'getAllAndOverride')
        .mockReturnValue([Permission.INVOICE_CREATE]);

      (
        mockPermissionsService.getRolePermissions as jest.Mock
      ).mockResolvedValue({
        role: UserRole.DOCTOR,
        permissions: [Permission.PATIENT_VIEW, Permission.INVOICE_CREATE],
        scopes: {},
        isCustomized: true,
      });

      const context = createMockContext({
        id: 'doc-1',
        role: UserRole.DOCTOR,
        clinicId: 'clinic-1',
      });

      const result = await dynamicPermissionsGuard.canActivate(context);
      expect(result).toBe(true);
      expect(mockPermissionsService.getRolePermissions).toHaveBeenCalledWith(
        'clinic-1',
        UserRole.DOCTOR,
      );
    });

    it('should block access when a permission was revoked by Clinic Admin in database', async () => {
      jest
        .spyOn(reflector, 'getAllAndOverride')
        .mockReturnValue([Permission.PATIENT_VIEW]);

      (
        mockPermissionsService.getRolePermissions as jest.Mock
      ).mockResolvedValue({
        role: UserRole.DOCTOR,
        permissions: [Permission.CONSULTATION_VIEW], // PATIENT_VIEW revoked
        scopes: {},
        isCustomized: true,
      });

      const context = createMockContext({
        id: 'doc-1',
        role: UserRole.DOCTOR,
        clinicId: 'clinic-1',
      });

      await expect(
        dynamicPermissionsGuard.canActivate(context),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('TenantGuard (Multi-Tenant Isolation)', () => {
    it('should allow request when clinicId matches user clinicId', () => {
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);

      const context = createMockContext(
        { id: 'user-1', role: UserRole.DOCTOR, clinicId: 'clinic-1' },
        {},
        { clinicId: 'clinic-1' },
      );

      expect(tenantGuard.canActivate(context)).toBe(true);
    });

    it('should throw ForbiddenException when user attempts cross-clinic access', () => {
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);

      const context = createMockContext(
        { id: 'attacker-1', role: UserRole.DOCTOR, clinicId: 'clinic-A' },
        {},
        { clinicId: 'clinic-B' }, // Cross-tenant target
      );

      expect(() => tenantGuard.canActivate(context)).toThrow(
        ForbiddenException,
      );
    });

    it('should allow SUPER_ADMIN to access any clinic tenant', () => {
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);

      const context = createMockContext(
        { id: 'super-admin-1', role: UserRole.SUPER_ADMIN },
        {},
        { clinicId: 'any-clinic-tenant' },
      );

      expect(tenantGuard.canActivate(context)).toBe(true);
    });
  });

  describe('RolesGuard (Role-based access control)', () => {
    it('should allow user with matching role', () => {
      jest
        .spyOn(reflector, 'getAllAndOverride')
        .mockReturnValue([UserRole.DOCTOR, UserRole.CLINIC_ADMIN]);

      const context = createMockContext({
        id: 'doc-1',
        role: UserRole.DOCTOR,
        clinicId: 'clinic-1',
      });

      expect(rolesGuard.canActivate(context)).toBe(true);
    });

    it('should reject user with mismatched role', () => {
      jest
        .spyOn(reflector, 'getAllAndOverride')
        .mockReturnValue([UserRole.CLINIC_ADMIN]);

      const context = createMockContext({
        id: 'doc-1',
        role: UserRole.DOCTOR,
        clinicId: 'clinic-1',
      });

      expect(() => rolesGuard.canActivate(context)).toThrow(ForbiddenException);
    });
  });
});
