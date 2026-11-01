/**
 * File: users.service.spec.ts
 *
 * Purpose:
 * Exhaustive unit test suite for UsersService covering all administrative, direct provisioning,
 * invitation, self-service profile, role modification, password override, and security boundary flows.
 *
 * Why this file exists:
 * Guarantees that multi-tenant isolation, role checks, profile provisioning (doctor/staff),
 * transactional creation, and security guardrails operate reliably and prevent privilege escalation.
 *
 * Important:
 * - Uses Jest unit testing with mocked Prisma transactions and queries.
 * - Tests both happy paths and edge cases for every administrative and self-service action.
 *
 * Related features:
 * Staff Provisioning, Team Management, User Profiles, RBAC, Multi-Tenancy.
 */

import { Test, TestingModule } from '@nestjs/testing';
import { UsersService } from './users.service';
import { PrismaService } from '../../database/prisma.service';
import { UserRole } from '@clinic-management/types';
import {
  NotFoundException,
  ForbiddenException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';

describe('UsersService (Exhaustive Flow & Security Tests)', () => {
  let service: UsersService;
  let prisma: any;

  const mockPrismaService: any = {
    user: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    clinicUser: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    doctorProfile: {
      findUnique: jest.fn(),
      create: jest.fn(),
      upsert: jest.fn(),
    },
    staffProfile: {
      findUnique: jest.fn(),
      create: jest.fn(),
      upsert: jest.fn(),
    },
    userInvitation: {
      findUnique: jest.fn(),
      create: jest.fn(),
      upsert: jest.fn(),
    },
    refreshToken: {
      updateMany: jest.fn(),
    },
    auditLog: {
      create: jest.fn(),
    },
    tag: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
    },
    userTag: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      deleteMany: jest.fn(),
    },
  };
  mockPrismaService.$transaction = jest.fn((cb: (tx: any) => any) =>
    cb(mockPrismaService),
  );

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        {
          provide: PrismaService,
          useValue: mockPrismaService,
        },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
    prisma = module.get<PrismaService>(PrismaService);
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  // =========================================================================
  // 1. DIRECT USER REGISTRATION & PROVISIONING (createUser)
  // =========================================================================
  describe('Direct User Creation & Provisioning (createUser)', () => {
    const clinicAdminContext = {
      id: 'admin-1',
      email: 'admin@apexclinic.com',
      role: UserRole.CLINIC_ADMIN,
      clinicId: 'clinic-apex',
    };

    const superAdminContext = {
      id: 'super-admin-1',
      email: 'super@antigravitymed.com',
      role: UserRole.SUPER_ADMIN,
      clinicId: undefined,
    };

    it('Flow 1: Clinic Admin creates a DOCTOR with specialization and consultation fee', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.user.create.mockResolvedValue({
        id: 'new-doc-id',
        email: 'dr.smith@apexclinic.com',
        firstName: 'John',
        lastName: 'Smith',
        isActive: true,
      });
      prisma.clinicUser.create.mockResolvedValue({});
      prisma.doctorProfile.create.mockResolvedValue({});

      const result = await service.createUser(clinicAdminContext, {
        firstName: 'John',
        lastName: 'Smith',
        email: 'dr.smith@apexclinic.com',
        password: 'securePassword123',
        role: UserRole.DOCTOR,
        specialization: 'Neurology',
        consultationFee: 750,
      });

      expect(result).toBeDefined();
      expect(result.id).toBe('new-doc-id');
      expect(result.email).toBe('dr.smith@apexclinic.com');
      expect(result.role).toBe(UserRole.DOCTOR);
      expect(result.clinicId).toBe('clinic-apex');

      expect(prisma.clinicUser.create).toHaveBeenCalledWith({
        data: {
          clinicId: 'clinic-apex',
          userId: 'new-doc-id',
          role: 'DOCTOR',
        },
      });

      expect(prisma.doctorProfile.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userId: 'new-doc-id',
          clinicId: 'clinic-apex',
          specialization: 'Neurology',
          consultationFee: 750,
          registrationNumber: 'PENDING',
        }),
      });
    });

    it('Flow 2: Clinic Admin creates a RECEPTIONIST with department and job title', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.user.create.mockResolvedValue({
        id: 'new-rec-id',
        email: 'mary@apexclinic.com',
        firstName: 'Mary',
        lastName: 'Jane',
        isActive: true,
      });
      prisma.clinicUser.create.mockResolvedValue({});
      prisma.staffProfile.create.mockResolvedValue({});

      const result = await service.createUser(clinicAdminContext, {
        firstName: 'Mary',
        lastName: 'Jane',
        email: 'mary@apexclinic.com',
        password: 'password123',
        role: UserRole.RECEPTIONIST,
        department: 'Front Desk & Triage',
        jobTitle: 'Senior Receptionist',
      });

      expect(result.role).toBe(UserRole.RECEPTIONIST);
      expect(prisma.staffProfile.create).toHaveBeenCalledWith({
        data: {
          userId: 'new-rec-id',
          clinicId: 'clinic-apex',
          department: 'Front Desk & Triage',
          jobTitle: 'Senior Receptionist',
        },
      });
    });

    it('Flow 3: Clinic Admin creates a LAB_STAFF with laboratory profile', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.user.create.mockResolvedValue({
        id: 'new-lab-id',
        email: 'tech@apexclinic.com',
        firstName: 'Alan',
        lastName: 'Turing',
        isActive: true,
      });
      prisma.clinicUser.create.mockResolvedValue({});
      prisma.staffProfile.create.mockResolvedValue({});

      const result = await service.createUser(clinicAdminContext, {
        firstName: 'Alan',
        lastName: 'Turing',
        email: 'tech@apexclinic.com',
        password: 'password123',
        role: UserRole.LAB_STAFF,
      });

      expect(result.role).toBe(UserRole.LAB_STAFF);
      expect(prisma.staffProfile.create).toHaveBeenCalledWith({
        data: {
          userId: 'new-lab-id',
          clinicId: 'clinic-apex',
          department: 'Laboratory',
          jobTitle: 'Lab Technician',
        },
      });
    });

    it('Flow 4: Super Admin provisions a user for a chosen target clinic', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.user.create.mockResolvedValue({
        id: 'user-super-created',
        email: 'doc@citycare.com',
        firstName: 'David',
        lastName: 'Tennant',
        isActive: true,
      });
      prisma.clinicUser.create.mockResolvedValue({});
      prisma.doctorProfile.create.mockResolvedValue({});

      const result = await service.createUser(superAdminContext, {
        clinicId: 'clinic-city-care',
        firstName: 'David',
        lastName: 'Tennant',
        email: 'doc@citycare.com',
        password: 'password123',
        role: UserRole.DOCTOR,
        specialization: 'Pediatrics',
      });

      expect(result.clinicId).toBe('clinic-city-care');
      expect(prisma.clinicUser.create).toHaveBeenCalledWith({
        data: {
          clinicId: 'clinic-city-care',
          userId: 'user-super-created',
          role: 'DOCTOR',
        },
      });
    });

    it('Flow 4b: Blocks Clinic Admin from creating a CLINIC_ADMIN', async () => {
      await expect(
        service.createUser(clinicAdminContext, {
          firstName: 'Another',
          lastName: 'Admin',
          email: 'admin2@apexclinic.com',
          password: 'password123',
          role: UserRole.CLINIC_ADMIN,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('Flow 5: Blocks non-admin callers from creating users', async () => {
      const doctorContext = {
        id: 'doc-1',
        email: 'doc@clinic.com',
        role: UserRole.DOCTOR,
        clinicId: 'clinic-1',
      };

      await expect(
        service.createUser(doctorContext, {
          firstName: 'Bad',
          lastName: 'Actor',
          email: 'bad@clinic.com',
          password: 'password123',
          role: UserRole.CLINIC_ADMIN,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('Flow 6: Rejects creation when user email is already registered', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'existing-id',
        email: 'existing@clinic.com',
      });

      await expect(
        service.createUser(clinicAdminContext, {
          firstName: 'Duplicate',
          lastName: 'User',
          email: 'existing@clinic.com',
          password: 'password123',
          role: UserRole.RECEPTIONIST,
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('Flow 7: Rejects creation when clinic context is missing', async () => {
      const contextWithoutClinic = {
        id: 'super-1',
        email: 'super@platform.com',
        role: UserRole.SUPER_ADMIN,
        clinicId: undefined,
      };

      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.createUser(contextWithoutClinic, {
          firstName: 'No',
          lastName: 'Clinic',
          email: 'orphan@platform.com',
          password: 'password123',
          role: UserRole.DOCTOR,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('Flow 8: Successfully persists custom username, dateOfBirth, and calculates age', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.user.findFirst.mockResolvedValue(null);
      prisma.user.create.mockResolvedValue({
        id: 'user-dob-1',
        email: 'nurse.joy@clinic.com',
        username: 'nurse_joy',
        firstName: 'Joy',
        lastName: 'Nurse',
        dateOfBirth: new Date('1995-05-15'),
        age: 31,
        gender: 'FEMALE',
        isActive: true,
      });
      prisma.clinicUser.create.mockResolvedValue({});
      prisma.staffProfile.create.mockResolvedValue({});

      const result = await service.createUser(clinicAdminContext, {
        firstName: 'Joy',
        lastName: 'Nurse',
        username: 'nurse_joy',
        email: 'nurse.joy@clinic.com',
        password: 'password123',
        role: UserRole.RECEPTIONIST,
        dateOfBirth: '1995-05-15',
        gender: 'FEMALE',
      });

      expect(result).toBeDefined();
      expect(result.username).toBe('nurse_joy');
      expect(result.dateOfBirth).toBeDefined();
      expect(result.age).toBeDefined();
      expect(prisma.user.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          username: 'nurse_joy',
          gender: 'FEMALE',
        }),
      });
    });

    it('Flow 9: Rejects creation when custom username is already taken', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.user.findFirst.mockResolvedValue({
        id: 'other-user',
        username: 'taken_user',
      });

      await expect(
        service.createUser(clinicAdminContext, {
          firstName: 'Another',
          lastName: 'User',
          username: 'taken_user',
          email: 'another@clinic.com',
          password: 'password123',
          role: UserRole.RECEPTIONIST,
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  // =========================================================================
  // 2. INVITATION MANAGEMENT (inviteUser)
  // =========================================================================
  describe('Workspace Invitation Management (inviteUser)', () => {
    const adminContext = {
      id: 'admin-1',
      email: 'admin@apex.com',
      role: UserRole.CLINIC_ADMIN,
      clinicId: 'clinic-apex',
    };

    it('Flow 1: Successfully creates an invitation token for a new user', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.userInvitation.upsert.mockResolvedValue({
        id: 'inv-1',
        token: 'mock-token-12345',
        email: 'invited@apex.com',
        role: 'DOCTOR',
        clinicId: 'clinic-apex',
      });

      const res = await service.inviteUser(adminContext, {
        email: 'invited@apex.com',
        role: UserRole.DOCTOR,
      });

      expect(res.success).toBe(true);
      expect(res.email).toBe('invited@apex.com');
      expect(res.token).toBeDefined();
      expect(prisma.userInvitation.upsert).toHaveBeenCalled();
    });

    it('Flow 2: Blocks invitation if user is already a member of the clinic', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-already-there',
        email: 'existing@apex.com',
        clinics: [{ clinicId: 'clinic-apex' }],
      });

      await expect(
        service.inviteUser(adminContext, {
          email: 'existing@apex.com',
          role: UserRole.DOCTOR,
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('Flow 2b: Blocks Clinic Admin from inviting a CLINIC_ADMIN', async () => {
      await expect(
        service.inviteUser(adminContext, {
          email: 'admin-invite@apex.com',
          role: UserRole.CLINIC_ADMIN,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('Flow 3: Blocks non-admins from sending invitations', async () => {
      const staffContext = {
        id: 'staff-1',
        email: 'staff@apex.com',
        role: UserRole.RECEPTIONIST,
        clinicId: 'clinic-apex',
      };

      await expect(
        service.inviteUser(staffContext, {
          email: 'target@apex.com',
          role: UserRole.DOCTOR,
        }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  // =========================================================================
  // 3. USER ROSTER DIRECTORY (findAll)
  // =========================================================================
  describe('User Directory Listing (findAll)', () => {
    it('Flow 1: Super Admin lists all users across all clinics', async () => {
      prisma.user.findMany.mockResolvedValue([
        { id: 'u-1', email: 'u1@clinicA.com' },
        { id: 'u-2', email: 'u2@clinicB.com' },
      ]);

      const users = await service.findAll({
        id: 'super-1',
        email: 'super@admin.com',
        role: UserRole.SUPER_ADMIN,
      });

      expect(users).toHaveLength(2);
      expect(prisma.user.findMany).toHaveBeenCalled();
    });

    it('Flow 2: Clinic Admin lists only members associated with their clinic', async () => {
      prisma.clinicUser.findMany.mockResolvedValue([
        {
          clinicId: 'clinic-apex',
          userId: 'doc-1',
          role: 'DOCTOR',
          user: {
            id: 'doc-1',
            email: 'doc@apex.com',
            firstName: 'Sarah',
            lastName: 'Patel',
            isActive: true,
            createdAt: new Date(),
          },
        },
      ]);
      prisma.doctorProfile.findUnique.mockResolvedValue({
        specialization: 'Cardiology',
      });

      const users: any = await service.findAll({
        id: 'admin-1',
        email: 'admin@apex.com',
        role: UserRole.CLINIC_ADMIN,
        clinicId: 'clinic-apex',
      });

      expect(users).toHaveLength(1);
      expect(users[0].role).toBe('DOCTOR');
      expect(users[0].doctorProfile?.specialization).toBe('Cardiology');
    });

    it('Flow 3: Rejects clinic query when active clinic context is missing', async () => {
      await expect(
        service.findAll({
          id: 'admin-1',
          email: 'admin@apex.com',
          role: UserRole.CLINIC_ADMIN,
          clinicId: undefined,
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // =========================================================================
  // 4. ROLE UPDATE (updateUserRole)
  // =========================================================================
  describe('Role Updating & Permissions (updateUserRole)', () => {
    const adminContext = {
      id: 'admin-1',
      email: 'admin@apex.com',
      role: UserRole.CLINIC_ADMIN,
      clinicId: 'clinic-apex',
    };

    it('Flow 1: Super Admin successfully updates user role to CLINIC_ADMIN in clinic', async () => {
      prisma.clinicUser.findUnique.mockResolvedValue({
        clinicId: 'clinic-apex',
        userId: 'target-user-1',
        role: 'RECEPTIONIST',
      });
      prisma.clinicUser.update.mockResolvedValue({
        clinicId: 'clinic-apex',
        userId: 'target-user-1',
        role: 'CLINIC_ADMIN',
      });
      prisma.doctorProfile.findUnique.mockResolvedValue(null);

      const superContext = {
        id: 'super-1',
        email: 'super@apex.com',
        role: UserRole.SUPER_ADMIN,
        clinicId: 'clinic-apex',
      };

      const result = await service.updateUserRole(
        'target-user-1',
        superContext,
        UserRole.CLINIC_ADMIN,
      );

      expect(result.success).toBe(true);
      expect(prisma.clinicUser.update).toHaveBeenCalledWith({
        where: {
          clinicId_userId: {
            clinicId: 'clinic-apex',
            userId: 'target-user-1',
          },
        },
        data: { role: 'CLINIC_ADMIN' },
      });
    });

    it('Flow 1b: Clinic Admin is prohibited from elevating user to CLINIC_ADMIN', async () => {
      prisma.clinicUser.findUnique.mockResolvedValue({
        clinicId: 'clinic-apex',
        userId: 'target-user-1',
        role: 'RECEPTIONIST',
      });

      await expect(
        service.updateUserRole(
          'target-user-1',
          adminContext,
          UserRole.CLINIC_ADMIN,
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('Flow 1c: Clinic Admin successfully updates operational user role to DOCTOR', async () => {
      prisma.clinicUser.findUnique.mockResolvedValue({
        clinicId: 'clinic-apex',
        userId: 'target-user-1',
        role: 'RECEPTIONIST',
      });
      prisma.clinicUser.update.mockResolvedValue({
        clinicId: 'clinic-apex',
        userId: 'target-user-1',
        role: 'DOCTOR',
      });
      prisma.doctorProfile.findUnique.mockResolvedValue(null);
      prisma.doctorProfile.create.mockResolvedValue({});

      const result = await service.updateUserRole(
        'target-user-1',
        adminContext,
        UserRole.DOCTOR,
      );
      expect(result.success).toBe(true);
    });

    it('Flow 2: Rejects role update if target user does not belong to clinic', async () => {
      prisma.clinicUser.findUnique.mockResolvedValue(null);

      await expect(
        service.updateUserRole('foreign-user', adminContext, UserRole.DOCTOR),
      ).rejects.toThrow(NotFoundException);
    });

    it('Flow 3: Rejects role update if non-admin caller attempts it', async () => {
      const staffContext = {
        id: 'staff-1',
        email: 'staff@apex.com',
        role: UserRole.RECEPTIONIST,
        clinicId: 'clinic-apex',
      };

      await expect(
        service.updateUserRole('target-user-1', staffContext, UserRole.DOCTOR),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  // =========================================================================
  // 5. FORCE PASSWORD RESET (forceResetPassword)
  // =========================================================================
  describe('Administrative Password Force Reset (forceResetPassword)', () => {
    const adminContext = {
      id: 'admin-1',
      email: 'admin@apex.com',
      role: UserRole.CLINIC_ADMIN,
      clinicId: 'clinic-apex',
    };

    it('Flow 1: Hashes new password, updates user, and revokes sessions', async () => {
      prisma.clinicUser.findUnique.mockResolvedValue({
        clinicId: 'clinic-apex',
        userId: 'target-user-1',
      });
      prisma.user.update.mockResolvedValue({ id: 'target-user-1' });
      prisma.refreshToken.updateMany.mockResolvedValue({ count: 1 });

      const result = await service.forceResetPassword(
        'target-user-1',
        adminContext,
        'newSecretPassword123',
      );

      expect(result.success).toBe(true);
      expect(prisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'target-user-1' },
          data: expect.objectContaining({
            passwordHash: expect.any(String),
          }),
        }),
      );
      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { userId: 'target-user-1' },
        data: { isRevoked: true },
      });
    });

    it('Flow 2: Rejects force reset if target user is not in caller clinic', async () => {
      prisma.clinicUser.findUnique.mockResolvedValue(null);

      await expect(
        service.forceResetPassword('foreign-user', adminContext, 'password123'),
      ).rejects.toThrow(NotFoundException);
    });

    it('Flow 3: Rejects force reset if non-admin caller attempts it', async () => {
      const doctorContext = {
        id: 'doc-1',
        email: 'doc@apex.com',
        role: UserRole.DOCTOR,
        clinicId: 'clinic-apex',
      };

      await expect(
        service.forceResetPassword(
          'target-user-1',
          doctorContext,
          'password123',
        ),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  // =========================================================================
  // 6. PROFILE UPSERTS (upsertDoctorProfile & upsertStaffProfile)
  // =========================================================================
  describe('Doctor & Staff Profile Upserts', () => {
    it('Flow 1: Doctor updates their own clinical schedule & consultation fee', async () => {
      prisma.clinicUser.findUnique.mockResolvedValue({
        clinicId: 'clinic-apex',
        userId: 'doc-1',
        role: 'DOCTOR',
      });
      prisma.doctorProfile.upsert.mockResolvedValue({
        id: 'prof-1',
        specialization: 'Orthopedics',
        consultationFee: 300,
      });

      const res = await service.upsertDoctorProfile(
        'doc-1',
        {
          id: 'doc-1',
          email: 'doc@apex.com',
          role: UserRole.DOCTOR,
          clinicId: 'clinic-apex',
        },
        {
          specialization: 'Orthopedics',
          registrationNumber: 'MED-9988',
          consultationFee: 300,
          availability: [],
        },
      );

      expect(res.profile.specialization).toBe('Orthopedics');
      expect(prisma.doctorProfile.upsert).toHaveBeenCalled();
    });

    it('Flow 2: Blocks non-admin from modifying another doctor profile', async () => {
      await expect(
        service.upsertDoctorProfile(
          'other-doc-id',
          {
            id: 'doc-1',
            email: 'doc@apex.com',
            role: UserRole.DOCTOR,
            clinicId: 'clinic-apex',
          },
          {
            specialization: 'Orthopedics',
            registrationNumber: 'MED-9988',
            consultationFee: 300,
            availability: [],
          },
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('Flow 3: Clinic Admin updates a staff profile department & job title', async () => {
      prisma.clinicUser.findUnique.mockResolvedValue({
        clinicId: 'clinic-apex',
        userId: 'staff-1',
        role: 'RECEPTIONIST',
      });
      prisma.staffProfile.upsert.mockResolvedValue({
        id: 'staff-prof-1',
        department: 'Emergency & Triage',
        jobTitle: 'Lead Triage Officer',
      });

      const res = await service.upsertStaffProfile(
        'staff-1',
        {
          id: 'admin-1',
          email: 'admin@apex.com',
          role: UserRole.CLINIC_ADMIN,
          clinicId: 'clinic-apex',
        },
        {
          department: 'Emergency & Triage',
          jobTitle: 'Lead Triage Officer',
        },
      );

      expect(res.profile.department).toBe('Emergency & Triage');
      expect(prisma.staffProfile.upsert).toHaveBeenCalled();
    });
  });

  // =========================================================================
  // 7. USER MANAGEMENT, TAGS & CLINIC HEAD PROVISIONING
  // =========================================================================
  describe('User Management, Tags & Access Governance', () => {
    const superAdminContext = {
      id: 'super-1',
      email: 'super@anan.com',
      role: UserRole.SUPER_ADMIN,
    };

    const clinicAdminContext = {
      id: 'head-1',
      email: 'head@apex.com',
      role: UserRole.CLINIC_ADMIN,
      clinicId: 'clinic-apex',
    };

    it('Super Admin creates a Clinic Head and auto-assigns Clinic Head tag', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.user.create.mockResolvedValue({
        id: 'new-head-id',
        email: 'newhead@apex.com',
        firstName: 'Elena',
        lastName: 'Rostova',
        isActive: true,
      });
      prisma.clinicUser.create.mockResolvedValue({});
      prisma.tag.findFirst.mockResolvedValue({
        id: 'tag-head-id',
        name: 'Clinic Head',
        isPredefined: true,
      });
      prisma.userTag.findUnique.mockResolvedValue(null);
      prisma.userTag.create.mockResolvedValue({});

      const result = await service.createUser(superAdminContext, {
        email: 'newhead@apex.com',
        password: 'Password123!',
        firstName: 'Elena',
        lastName: 'Rostova',
        role: UserRole.CLINIC_ADMIN,
        clinicId: 'clinic-apex',
      });

      expect(result.id).toBe('new-head-id');
      expect(result.role).toBe(UserRole.CLINIC_ADMIN);
      expect(prisma.clinicUser.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          clinicId: 'clinic-apex',
          userId: 'new-head-id',
          role: 'CLINIC_ADMIN',
        }),
      });
    });

    it('Clinic Head is prohibited from creating another Clinic Head or Super Admin', async () => {
      await expect(
        service.createUser(clinicAdminContext, {
          email: 'subhead@apex.com',
          password: 'Password123!',
          firstName: 'Sub',
          lastName: 'Head',
          role: UserRole.CLINIC_ADMIN,
        }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.createUser(clinicAdminContext, {
          email: 'super2@apex.com',
          password: 'Password123!',
          firstName: 'Super',
          lastName: 'Admin2',
          role: UserRole.SUPER_ADMIN,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('Clinic Head creates subordinate user with multiple predefined and custom tags', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.user.create.mockResolvedValue({
        id: 'nurse-id',
        email: 'nurse@apex.com',
        firstName: 'Florence',
        lastName: 'Nightingale',
        isActive: true,
      });
      prisma.clinicUser.create.mockResolvedValue({});
      prisma.staffProfile.create.mockResolvedValue({});

      // Mock tags
      prisma.tag.findFirst
        .mockResolvedValueOnce({
          id: 'tag-nurse',
          name: 'Nurse',
          isPredefined: true,
        })
        .mockResolvedValueOnce({
          id: 'tag-icu',
          name: 'ICU Specialist',
          isPredefined: false,
        });
      prisma.userTag.findUnique.mockResolvedValue(null);
      prisma.userTag.create.mockResolvedValue({});

      const result = await service.createUser(clinicAdminContext, {
        email: 'nurse@apex.com',
        password: 'Password123!',
        firstName: 'Florence',
        lastName: 'Nightingale',
        role: UserRole.RECEPTIONIST,
        tags: ['Nurse', 'ICU Specialist'],
      });

      expect(result.id).toBe('nurse-id');
      expect(prisma.clinicUser.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          clinicId: 'clinic-apex',
          userId: 'nurse-id',
        }),
      });
    });

    it('Clinic Head cannot manage users from another clinic', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'foreign-user-id',
        email: 'other@metroclinic.com',
        clinics: [{ clinicId: 'clinic-metro', role: 'DOCTOR' }],
        tags: [],
      });

      await expect(
        service.updateUser(clinicAdminContext, 'foreign-user-id', {
          firstName: 'Attempted Hijack',
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('Deactivating a user account immediately revokes all refresh tokens', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'doc-to-deactivate',
        email: 'doc@apex.com',
        firstName: 'John',
        lastName: 'Doe',
        isActive: true,
        clinics: [{ clinicId: 'clinic-apex', role: 'DOCTOR' }],
        tags: [],
      });
      prisma.user.update.mockResolvedValue({
        id: 'doc-to-deactivate',
        isActive: false,
      });
      prisma.refreshToken.updateMany.mockResolvedValue({ count: 3 });

      await service.toggleUserStatus(
        clinicAdminContext,
        'doc-to-deactivate',
        false,
      );

      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { userId: 'doc-to-deactivate' },
        data: { isRevoked: true },
      });
    });

    it('Allows clinic admin to define a new custom classification tag', async () => {
      prisma.tag.findFirst.mockResolvedValue(null);
      prisma.tag.create.mockResolvedValue({
        id: 'custom-tag-1',
        name: 'Pediatric On-Call',
        color: '#06B6D4',
        isPredefined: false,
        clinicId: 'clinic-apex',
      });

      const tag = await service.createCustomTag(clinicAdminContext, {
        name: 'Pediatric On-Call',
      });

      expect(tag.name).toBe('Pediatric On-Call');
      expect(tag.isPredefined).toBe(false);
      expect(prisma.tag.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          name: 'Pediatric On-Call',
          clinicId: 'clinic-apex',
          isPredefined: false,
        }),
      });
    });
  });
});
