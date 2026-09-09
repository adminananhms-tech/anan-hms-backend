import { Test, TestingModule } from '@nestjs/testing';
import { UsersService } from './users.service';
import { PrismaService } from '../../database/prisma.service';
import { UserRole } from '@clinic-management/types';
import { NotFoundException } from '@nestjs/common';

describe('UsersService (Self Profile & User Management Tests)', () => {
  let service: UsersService;
  let prisma: any;

  const mockPrismaService = {
    user: {
      findUnique: jest.fn(),
      update: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
    },
    auditLog: {
      create: jest.fn(),
    },
    doctorProfile: {
      upsert: jest.fn(),
    },
    staffProfile: {
      upsert: jest.fn(),
    },
    clinicUser: {
      findMany: jest.fn(),
      update: jest.fn(),
    },
  };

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

  describe('Self Profile Management (Every Role)', () => {
    const mockDoctorUser = {
      id: 'doc-user-123',
      email: 'doctor@clinic.com',
      firstName: 'Sarah',
      lastName: 'Patel',
      phone: '+1 555-0199',
      avatarUrl: 'https://images.unsplash.com/doctor.jpg',
      gender: 'Female',
      address: '123 Health Ave, Suite 4',
      dateOfBirth: new Date('1985-05-15'),
      isActive: true,
      createdAt: new Date('2025-01-01'),
      updatedAt: new Date('2025-02-01'),
      clinics: [
        {
          clinicId: 'clinic-1',
          role: 'DOCTOR',
          clinic: {
            id: 'clinic-1',
            name: 'Metro City Health Clinic',
            phone: '555-1000',
            email: 'admin@metroclinic.com',
            address: '100 Metro Way',
          },
        },
      ],
      doctorProfile: {
        id: 'doc-prof-1',
        specialization: 'Cardiology',
        qualification: 'MBBS, MD Cardiology',
        registrationNumber: 'MED-9921',
        consultationFee: 150,
        duration: 30,
        availability: [{ day: 'Monday', startTime: '09:00', endTime: '17:00' }],
      },
      staffProfile: null,
    };

    it('should retrieve own profile with role-specific details for Doctor', async () => {
      prisma.user.findUnique.mockResolvedValue(mockDoctorUser);

      const profile = await service.getMyProfile({
        id: 'doc-user-123',
        email: 'doctor@clinic.com',
        role: UserRole.DOCTOR,
        clinicId: 'clinic-1',
      });

      expect(profile).toBeDefined();
      expect(profile.id).toBe('doc-user-123');
      expect(profile.firstName).toBe('Sarah');
      expect(profile.lastName).toBe('Patel');
      expect(profile.role).toBe(UserRole.DOCTOR);
      expect(profile.clinic?.name).toBe('Metro City Health Clinic');
      expect(profile.doctorProfile?.specialization).toBe('Cardiology');
      expect(profile.doctorProfile?.qualification).toBe('MBBS, MD Cardiology');
    });

    it('should throw NotFoundException if profile does not exist', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.getMyProfile({
          id: 'non-existent',
          email: 'none@clinic.com',
          role: UserRole.PATIENT,
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('should update personal profile fields and generate an audit log', async () => {
      prisma.user.findUnique
        .mockResolvedValueOnce(mockDoctorUser) // for existing lookup
        .mockResolvedValueOnce({
          ...mockDoctorUser,
          firstName: 'Sarah Jane',
          phone: '+1 555-9999',
        }); // for getMyProfile after update

      prisma.user.update.mockResolvedValue({
        ...mockDoctorUser,
        firstName: 'Sarah Jane',
        phone: '+1 555-9999',
      });
      prisma.auditLog.create.mockResolvedValue({});

      const updated = await service.updateMyProfile(
        {
          id: 'doc-user-123',
          email: 'doctor@clinic.com',
          role: UserRole.DOCTOR,
          clinicId: 'clinic-1',
        },
        {
          firstName: 'Sarah Jane',
          phone: '+1 555-9999',
          address: '456 New Health Rd',
        },
      );

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'doc-user-123' },
        data: {
          firstName: 'Sarah Jane',
          phone: '+1 555-9999',
          address: '456 New Health Rd',
        },
      });

      expect(prisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'PROFILE_UPDATED',
            userId: 'doc-user-123',
            clinicId: 'clinic-1',
          }),
        }),
      );

      expect(updated.firstName).toBe('Sarah Jane');
    });

    it('should update or clear profile avatar photo', async () => {
      prisma.user.findUnique
        .mockResolvedValueOnce(mockDoctorUser)
        .mockResolvedValueOnce({
          ...mockDoctorUser,
          avatarUrl: 'https://cdn.example.com/new-avatar.png',
        });
      prisma.user.update.mockResolvedValue({
        ...mockDoctorUser,
        avatarUrl: 'https://cdn.example.com/new-avatar.png',
      });
      prisma.auditLog.create.mockResolvedValue({});

      const res = await service.updateMyAvatar(
        {
          id: 'doc-user-123',
          email: 'doctor@clinic.com',
          role: UserRole.DOCTOR,
          clinicId: 'clinic-1',
        },
        'https://cdn.example.com/new-avatar.png',
      );

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'doc-user-123' },
        data: {
          avatarUrl: 'https://cdn.example.com/new-avatar.png',
        },
      });
      expect(res.avatarUrl).toBe('https://cdn.example.com/new-avatar.png');
    });
  });
});
