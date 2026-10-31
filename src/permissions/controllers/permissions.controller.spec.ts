import { Test, TestingModule } from '@nestjs/testing';
import { PermissionsController } from './permissions.controller';
import { PermissionsService } from '../services/permissions.service';
import {
  UserRole,
  Permission,
  UserContext,
  UpdateRolePermissionsDto,
} from '@clinic-management/types';
import { BadRequestException } from '@nestjs/common';

describe('PermissionsController', () => {
  let controller: PermissionsController;

  const mockPermissionsService = {
    getCatalog: jest.fn(),
    getAllRolePermissions: jest.fn(),
    getRolePermissions: jest.fn(),
    updateRolePermissions: jest.fn(),
    resetRolePermissions: jest.fn(),
  };

  const mockAdminUser: UserContext = {
    id: 'user-admin-1',
    email: 'admin@clinic.com',
    clinicId: 'clinic-1',
    role: UserRole.CLINIC_ADMIN,
  };

  const mockUserWithoutClinic: UserContext = {
    id: 'user-no-clinic',
    email: 'orphan@clinic.com',
    role: UserRole.DOCTOR,
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [PermissionsController],
      providers: [
        { provide: PermissionsService, useValue: mockPermissionsService },
      ],
    }).compile();

    controller = module.get<PermissionsController>(PermissionsController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('getCatalog', () => {
    it('should return master permission catalog', () => {
      const mockCatalogResult = {
        catalog: [],
        modules: ['Dashboard', 'Patients'],
        total: 10,
      };
      mockPermissionsService.getCatalog.mockReturnValue(mockCatalogResult);

      const result = controller.getCatalog();
      expect(result).toEqual(mockCatalogResult);
      expect(mockPermissionsService.getCatalog).toHaveBeenCalledTimes(1);
    });
  });

  describe('getAllRolePermissions', () => {
    it('should return all role permissions for user clinic', async () => {
      const mockAllRolesResult = {
        [UserRole.DOCTOR]: {
          role: UserRole.DOCTOR,
          permissions: [Permission.PATIENT_VIEW],
          scopes: {},
          isCustomized: false,
        },
      };
      mockPermissionsService.getAllRolePermissions.mockResolvedValue(
        mockAllRolesResult,
      );

      const result = await controller.getAllRolePermissions(mockAdminUser);
      expect(result).toEqual(mockAllRolesResult);
      expect(mockPermissionsService.getAllRolePermissions).toHaveBeenCalledWith(
        'clinic-1',
      );
    });

    it('should throw BadRequestException if user has no clinic context', () => {
      expect(() =>
        controller.getAllRolePermissions(mockUserWithoutClinic),
      ).toThrow(BadRequestException);
    });
  });

  describe('getRolePermissions', () => {
    it('should return permissions for specific role with case-insensitive param', async () => {
      const mockRoleResult = {
        role: UserRole.DOCTOR,
        permissions: [Permission.PATIENT_VIEW, Permission.CONSULTATION_VIEW],
        scopes: {},
        isCustomized: false,
      };
      mockPermissionsService.getRolePermissions.mockResolvedValue(
        mockRoleResult,
      );

      const result = await controller.getRolePermissions(
        'doctor',
        mockAdminUser,
      );
      expect(result).toEqual(mockRoleResult);
      expect(mockPermissionsService.getRolePermissions).toHaveBeenCalledWith(
        'clinic-1',
        UserRole.DOCTOR,
      );
    });

    it('should throw BadRequestException if user has no clinicId', () => {
      expect(() =>
        controller.getRolePermissions('DOCTOR', mockUserWithoutClinic),
      ).toThrow(BadRequestException);
    });
  });

  describe('updateRolePermissions', () => {
    it('should update role permissions and scopes', async () => {
      const dto: UpdateRolePermissionsDto = {
        permissions: [Permission.PATIENT_VIEW, Permission.CONSULTATION_VIEW],
        scopes: { [Permission.PATIENT_VIEW]: 'OWN' },
      };
      const mockUpdated = {
        role: UserRole.DOCTOR,
        permissions: dto.permissions,
        scopes: dto.scopes,
        isCustomized: true,
      };
      mockPermissionsService.updateRolePermissions.mockResolvedValue(
        mockUpdated,
      );

      const result = await controller.updateRolePermissions(
        'DOCTOR',
        mockAdminUser,
        dto,
      );
      expect(result).toEqual(mockUpdated);
      expect(mockPermissionsService.updateRolePermissions).toHaveBeenCalledWith(
        'clinic-1',
        UserRole.DOCTOR,
        mockAdminUser,
        dto,
      );
    });

    it('should throw BadRequestException if clinic context is missing', () => {
      const dto: UpdateRolePermissionsDto = { permissions: [] };
      expect(() =>
        controller.updateRolePermissions('DOCTOR', mockUserWithoutClinic, dto),
      ).toThrow(BadRequestException);
    });
  });

  describe('resetRolePermissions', () => {
    it('should reset permissions for role to system default', async () => {
      const mockReset = {
        role: UserRole.DOCTOR,
        permissions: [Permission.PATIENT_VIEW],
        scopes: {},
        isCustomized: false,
      };
      mockPermissionsService.resetRolePermissions.mockResolvedValue(mockReset);

      const result = await controller.resetRolePermissions(
        'DOCTOR',
        mockAdminUser,
      );
      expect(result).toEqual(mockReset);
      expect(mockPermissionsService.resetRolePermissions).toHaveBeenCalledWith(
        'clinic-1',
        UserRole.DOCTOR,
        mockAdminUser,
      );
    });

    it('should throw BadRequestException if clinic context is missing', () => {
      expect(() =>
        controller.resetRolePermissions('DOCTOR', mockUserWithoutClinic),
      ).toThrow(BadRequestException);
    });
  });
});
