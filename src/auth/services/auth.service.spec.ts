import { Test, TestingModule } from '@nestjs/testing';
import { AuthService } from './auth.service';
import { PrismaService } from '../../database/prisma.service';
import { JwtService } from '@nestjs/jwt';
import {
  UserRole,
  Permission,
  ROLE_PERMISSIONS,
} from '@clinic-management/types';
import { UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';

describe('AuthService (Dynamic Permissions & Authentication Testing)', () => {
  let service: AuthService;
  let prisma: any;
  let jwt: any;

  const mockUser = {
    id: 'user-doc-1',
    email: 'doctor@clinic.com',
    passwordHash: 'hashed_password',
    firstName: 'John',
    lastName: 'Doe',
    isActive: true,
    status: 'ACTIVE',
    clinics: [
      {
        clinicId: 'clinic-1',
        role: 'DOCTOR',
        status: 'ACTIVE',
        clinic: {
          id: 'clinic-1',
          name: 'Apex Health Clinic',
          status: 'ACTIVE',
        },
      },
    ],
  };

  beforeEach(async () => {
    prisma = {
      user: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn(),
      },
      clinicUser: {
        findUnique: jest.fn().mockResolvedValue({
          clinicId: 'clinic-1',
          userId: 'user-doc-1',
          role: 'DOCTOR',
          clinic: {
            id: 'clinic-1',
            name: 'Apex Health Clinic',
          },
        }),
      },
      clinicRolePermission: {
        findMany: jest.fn(),
      },
      refreshToken: {
        create: jest.fn(),
        updateMany: jest.fn(),
      },
    };

    jwt = {
      sign: jest.fn().mockReturnValue('mocked_jwt_token'),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        { provide: JwtService, useValue: jwt },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('login - Dynamic Permission Resolution', () => {
    it('should login successfully and return default permissions when uncustomized', async () => {
      prisma.user.findUnique.mockResolvedValue(mockUser);
      prisma.user.findFirst.mockResolvedValue(mockUser);
      jest.spyOn(bcrypt, 'compare').mockImplementation(async () => true);
      prisma.clinicRolePermission.findMany.mockResolvedValue([]);
      prisma.refreshToken.create.mockResolvedValue({ id: 'rt-1' });

      const response = await service.login({
        email: 'doctor@clinic.com',
        password: 'Password123!',
      });

      expect(response.accessToken).toBe('mocked_jwt_token');
      expect(response.role).toBe(UserRole.DOCTOR);
      expect(response.permissions).toEqual(ROLE_PERMISSIONS[UserRole.DOCTOR]);
      expect(response.scopes?.[Permission.CONSULTATION_VIEW]).toBe('ALL');
    });

    it('should login and return customized permissions and scopes from database', async () => {
      prisma.user.findUnique.mockResolvedValue(mockUser);
      prisma.user.findFirst.mockResolvedValue(mockUser);
      jest.spyOn(bcrypt, 'compare').mockImplementation(async () => true);
      prisma.clinicRolePermission.findMany.mockResolvedValue([
        { permission: 'PATIENT_VIEW', scope: 'OWN' },
        { permission: 'CONSULTATION_VIEW', scope: 'ALL' },
      ]);
      prisma.refreshToken.create.mockResolvedValue({ id: 'rt-1' });

      const response = await service.login({
        email: 'doctor@clinic.com',
        password: 'Password123!',
      });

      expect(response.role).toBe(UserRole.DOCTOR);
      expect(response.permissions).toEqual([
        'PATIENT_VIEW',
        'CONSULTATION_VIEW',
      ]);
      expect(response.scopes?.['PATIENT_VIEW']).toBe('OWN');
      expect(response.scopes?.['CONSULTATION_VIEW']).toBe('ALL');
    });

    it('should login successfully when providing a phone number as identifier', async () => {
      const mockPhoneUser = {
        ...mockUser,
        phone: '+919876543210',
      };
      prisma.user.findFirst.mockResolvedValue(mockPhoneUser);
      jest.spyOn(bcrypt, 'compare').mockImplementation(async () => true);
      prisma.clinicRolePermission.findMany.mockResolvedValue([]);
      prisma.refreshToken.create.mockResolvedValue({ id: 'rt-1' });

      const response = await service.login({
        email: '+91 98765 43210',
        password: 'Password123!',
      });

      expect(response.accessToken).toBe('mocked_jwt_token');
      expect(response.role).toBe(UserRole.DOCTOR);
      expect(prisma.user.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            OR: expect.arrayContaining([
              expect.objectContaining({ phone: { equals: '+91 98765 43210' } }),
              expect.objectContaining({ phone: { equals: '919876543210' } }),
              expect.objectContaining({ phone: { endsWith: '9876543210' } }),
            ]),
          }),
        }),
      );
    });

    it('should login successfully when providing an exact custom username as identifier', async () => {
      const mockUsernameUser = {
        ...mockUser,
        username: 'dr_watson',
      };
      prisma.user.findFirst.mockResolvedValue(mockUsernameUser);
      jest.spyOn(bcrypt, 'compare').mockImplementation(async () => true);
      prisma.clinicRolePermission.findMany.mockResolvedValue([]);
      prisma.refreshToken.create.mockResolvedValue({ id: 'rt-1' });

      const response = await service.login({
        email: 'dr_watson',
        password: 'Password123!',
      });

      expect(response.accessToken).toBe('mocked_jwt_token');
      expect(prisma.user.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            OR: expect.arrayContaining([
              expect.objectContaining({
                username: { equals: 'dr_watson', mode: 'insensitive' },
              }),
            ]),
          }),
        }),
      );
    });

    it('should throw UnauthorizedException if password does not match', async () => {
      prisma.user.findUnique.mockResolvedValue(mockUser);
      prisma.user.findFirst.mockResolvedValue(mockUser);
      jest.spyOn(bcrypt, 'compare').mockImplementation(async () => false);

      await expect(
        service.login({
          email: 'doctor@clinic.com',
          password: 'WrongPassword!',
        }),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('getMe - User Profile and Active Permissions', () => {
    it('should return user info with permissions for active clinic', async () => {
      prisma.user.findUnique.mockResolvedValue(mockUser);
      prisma.clinicRolePermission.findMany.mockResolvedValue([
        { permission: 'PATIENT_VIEW', scope: 'ALL' },
      ]);

      const result = await service.getMe('user-doc-1', 'clinic-1');

      expect(result.user.id).toBe('user-doc-1');
      expect(result.role).toBe('DOCTOR');
      expect(result.permissions).toEqual(['PATIENT_VIEW']);
      expect(result.scopes?.['PATIENT_VIEW']).toBe('ALL');
    });
  });
});
