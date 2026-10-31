import { Test, TestingModule } from '@nestjs/testing';
import { PermissionsService } from './permissions.service';
import { PrismaService } from '../../database/prisma.service';
import {
  UserRole,
  Permission,
  MASTER_PERMISSION_CATALOG,
  UserContext,
  ROLE_PERMISSIONS,
} from '@clinic-management/types';
import { BadRequestException, ForbiddenException } from '@nestjs/common';

describe('PermissionsService (Complete Role & Permission Matrix Tests)', () => {
  let service: PermissionsService;

  const mockPrisma: any = {
    clinicRolePermission: {
      findMany: jest.fn(),
      deleteMany: jest.fn(),
      createMany: jest.fn(),
    },
    auditLog: {
      create: jest.fn(),
    },
    $transaction: jest.fn(async (cb: any) => cb(mockPrisma)),
  };

  const mockAdminUser: UserContext = {
    id: 'admin-123',
    email: 'admin@clinic.com',
    clinicId: 'clinic-1',
    role: UserRole.CLINIC_ADMIN,
  };

  const mockSuperAdminUser: UserContext = {
    id: 'super-admin-999',
    email: 'superadmin@saas.com',
    role: UserRole.SUPER_ADMIN,
  };

  const mockDoctorUser: UserContext = {
    id: 'doc-123',
    email: 'doctor@clinic.com',
    clinicId: 'clinic-1',
    role: UserRole.DOCTOR,
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PermissionsService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<PermissionsService>(PermissionsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('getCatalog', () => {
    it('should return master permission catalog and unique modules', () => {
      const result = service.getCatalog();
      expect(result.catalog).toBeDefined();
      expect(result.modules.length).toBeGreaterThan(0);
      expect(result.total).toBe(MASTER_PERMISSION_CATALOG.length);
      expect(result.modules).toContain('Dashboard');
      expect(result.modules).toContain('Patients');
      expect(result.modules).toContain('Consultations');
      expect(result.modules).toContain('Billing');
      expect(result.modules).toContain('Roles & Permissions');
    });
  });

  describe('getRolePermissions - Default matrix validation for ALL roles', () => {
    it('should return default permissions for DOCTOR when uncustomized', async () => {
      mockPrisma.clinicRolePermission.findMany.mockResolvedValue([]);
      const res = await service.getRolePermissions('clinic-1', UserRole.DOCTOR);
      expect(res.role).toBe(UserRole.DOCTOR);
      expect(res.isCustomized).toBe(false);
      expect(res.permissions).toEqual(ROLE_PERMISSIONS[UserRole.DOCTOR]);
      expect(res.permissions).toContain(Permission.CONSULTATION_VIEW);
      expect(res.permissions).toContain(Permission.PRESCRIPTION_CREATE);
      expect(res.permissions).not.toContain(Permission.CLINIC_SETTINGS_UPDATE);
    });

    it('should return default permissions for RECEPTIONIST when uncustomized', async () => {
      mockPrisma.clinicRolePermission.findMany.mockResolvedValue([]);
      const res = await service.getRolePermissions(
        'clinic-1',
        UserRole.RECEPTIONIST,
      );
      expect(res.role).toBe(UserRole.RECEPTIONIST);
      expect(res.isCustomized).toBe(false);
      expect(res.permissions).toContain(Permission.APPOINTMENT_CREATE);
      expect(res.permissions).toContain(Permission.INVOICE_CREATE);
      expect(res.permissions).toContain(Permission.PAYMENT_CREATE);
      expect(res.permissions).not.toContain(Permission.CONSULTATION_FINALIZE);
    });

    it('should return default permissions for LAB_STAFF when uncustomized', async () => {
      mockPrisma.clinicRolePermission.findMany.mockResolvedValue([]);
      const res = await service.getRolePermissions(
        'clinic-1',
        UserRole.LAB_STAFF,
      );
      expect(res.role).toBe(UserRole.LAB_STAFF);
      expect(res.isCustomized).toBe(false);
      expect(res.permissions).toContain(Permission.LAB_VIEW);
      expect(res.permissions).toContain(Permission.LAB_ENTER_RESULTS);
      expect(res.permissions).toContain(Permission.LAB_PUBLISH_REPORT);
      expect(res.permissions).not.toContain(Permission.INVOICE_CREATE);
    });

    it('should return default permissions for PATIENT when uncustomized', async () => {
      mockPrisma.clinicRolePermission.findMany.mockResolvedValue([]);
      const res = await service.getRolePermissions(
        'clinic-1',
        UserRole.PATIENT,
      );
      expect(res.role).toBe(UserRole.PATIENT);
      expect(res.isCustomized).toBe(false);
      expect(res.permissions).toContain(Permission.PRESCRIPTION_VIEW);
      expect(res.permissions).toContain(Permission.APPOINTMENT_VIEW);
      expect(res.permissions).not.toContain(Permission.PATIENT_UPDATE);
    });

    it('should return default permissions for CLINIC_ADMIN when uncustomized', async () => {
      mockPrisma.clinicRolePermission.findMany.mockResolvedValue([]);
      const res = await service.getRolePermissions(
        'clinic-1',
        UserRole.CLINIC_ADMIN,
      );
      expect(res.role).toBe(UserRole.CLINIC_ADMIN);
      expect(res.isCustomized).toBe(false);
      expect(res.permissions).toContain(Permission.ROLES_PERMISSIONS_MANAGE);
      expect(res.permissions).toContain(Permission.CLINIC_SETTINGS_UPDATE);
      expect(res.permissions).toContain(Permission.REVENUE_AUDIT_RESOLVE);
    });

    it('should throw BadRequestException if clinicId is missing', async () => {
      await expect(
        service.getRolePermissions('', UserRole.DOCTOR),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('getAllRolePermissions', () => {
    it('should return full role permissions dictionary for all active clinic roles', async () => {
      mockPrisma.clinicRolePermission.findMany.mockResolvedValue([]);
      const res = await service.getAllRolePermissions('clinic-1');

      expect(res[UserRole.CLINIC_ADMIN]).toBeDefined();
      expect(res[UserRole.DOCTOR]).toBeDefined();
      expect(res[UserRole.RECEPTIONIST]).toBeDefined();
      expect(res[UserRole.LAB_STAFF]).toBeDefined();
      expect(res[UserRole.PATIENT]).toBeDefined();
    });
  });

  describe('updateRolePermissions & Data Scopes', () => {
    it('should save custom permissions and data scopes into database and audit log', async () => {
      mockPrisma.clinicRolePermission.findMany.mockResolvedValue([]);
      mockPrisma.clinicRolePermission.deleteMany.mockResolvedValue({
        count: 0,
      });
      mockPrisma.clinicRolePermission.createMany.mockResolvedValue({
        count: 2,
      });
      mockPrisma.auditLog.create.mockResolvedValue({});

      await service.updateRolePermissions(
        'clinic-1',
        UserRole.DOCTOR,
        mockAdminUser,
        {
          permissions: [Permission.PATIENT_VIEW, Permission.CONSULTATION_VIEW],
          scopes: { [Permission.PATIENT_VIEW]: 'OWN' },
        },
      );

      expect(mockPrisma.clinicRolePermission.deleteMany).toHaveBeenCalled();
      expect(mockPrisma.clinicRolePermission.createMany).toHaveBeenCalledWith({
        data: [
          {
            clinicId: 'clinic-1',
            role: UserRole.DOCTOR,
            permission: Permission.PATIENT_VIEW,
            scope: 'OWN',
            assignedBy: mockAdminUser.id,
          },
          {
            clinicId: 'clinic-1',
            role: UserRole.DOCTOR,
            permission: Permission.CONSULTATION_VIEW,
            scope: 'ALL',
            assignedBy: mockAdminUser.id,
          },
        ],
      });
      expect(mockPrisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'ROLE_PERMISSIONS_UPDATED',
            entity: 'ROLE_PERMISSIONS',
            clinicId: 'clinic-1',
            userId: mockAdminUser.id,
          }),
        }),
      );
    });

    it('should allow SUPER_ADMIN to configure role permissions', async () => {
      mockPrisma.clinicRolePermission.findMany.mockResolvedValue([]);
      mockPrisma.clinicRolePermission.deleteMany.mockResolvedValue({
        count: 0,
      });
      mockPrisma.clinicRolePermission.createMany.mockResolvedValue({
        count: 1,
      });
      mockPrisma.auditLog.create.mockResolvedValue({});

      await service.updateRolePermissions(
        'clinic-1',
        UserRole.RECEPTIONIST,
        mockSuperAdminUser,
        {
          permissions: [Permission.APPOINTMENT_VIEW],
        },
      );

      expect(mockPrisma.clinicRolePermission.createMany).toHaveBeenCalled();
    });

    it('should reject non-admin users (e.g. DOCTOR) with ForbiddenException', async () => {
      await expect(
        service.updateRolePermissions(
          'clinic-1',
          UserRole.RECEPTIONIST,
          mockDoctorUser,
          { permissions: [Permission.APPOINTMENT_VIEW] },
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should enforce safety lockout rule for CLINIC_ADMIN', async () => {
      await expect(
        service.updateRolePermissions(
          'clinic-1',
          UserRole.CLINIC_ADMIN,
          mockAdminUser,
          {
            // Missing CLINIC_SETTINGS, ROLES_PERMISSIONS_MANAGE, etc.
            permissions: [Permission.PATIENT_VIEW],
          },
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('resetRolePermissions', () => {
    it('should delete custom overrides, create audit log, and return system defaults', async () => {
      mockPrisma.clinicRolePermission.deleteMany.mockResolvedValue({
        count: 5,
      });
      mockPrisma.auditLog.create.mockResolvedValue({});
      mockPrisma.clinicRolePermission.findMany.mockResolvedValue([]);

      const res = await service.resetRolePermissions(
        'clinic-1',
        UserRole.DOCTOR,
        mockAdminUser,
      );

      expect(mockPrisma.clinicRolePermission.deleteMany).toHaveBeenCalled();
      expect(mockPrisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'ROLE_PERMISSIONS_RESET',
            entity: 'ROLE_PERMISSIONS',
            clinicId: 'clinic-1',
          }),
        }),
      );
      expect(res.isCustomized).toBe(false);
      expect(res.permissions).toEqual(ROLE_PERMISSIONS[UserRole.DOCTOR]);
    });

    it('should reject non-admin reset requests with ForbiddenException', async () => {
      await expect(
        service.resetRolePermissions(
          'clinic-1',
          UserRole.DOCTOR,
          mockDoctorUser,
        ),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('checkPermission', () => {
    it('should always return allowed: true for SUPER_ADMIN', async () => {
      const result = await service.checkPermission(
        'clinic-1',
        UserRole.SUPER_ADMIN,
        Permission.CLINIC_SETTINGS_UPDATE,
      );
      expect(result.allowed).toBe(true);
      expect(result.scope).toBe('ALL');
    });

    it('should return allowed: true and scope: ALL for default allowed permission', async () => {
      mockPrisma.clinicRolePermission.findMany.mockResolvedValue([]);
      const result = await service.checkPermission(
        'clinic-1',
        UserRole.DOCTOR,
        Permission.CONSULTATION_CREATE,
      );
      expect(result.allowed).toBe(true);
      expect(result.scope).toBe('ALL');
    });

    it('should return allowed: false for disallowed permission', async () => {
      mockPrisma.clinicRolePermission.findMany.mockResolvedValue([]);
      const result = await service.checkPermission(
        'clinic-1',
        UserRole.LAB_STAFF,
        Permission.INVOICE_CREATE,
      );
      expect(result.allowed).toBe(false);
    });

    it('should respect custom DB overrides and custom scopes', async () => {
      mockPrisma.clinicRolePermission.findMany.mockResolvedValue([
        { permission: 'PATIENT_VIEW', scope: 'OWN' },
      ]);

      const result = await service.checkPermission(
        'clinic-1',
        UserRole.DOCTOR,
        Permission.PATIENT_VIEW,
      );
      expect(result.allowed).toBe(true);
      expect(result.scope).toBe('OWN');
    });
  });
});
