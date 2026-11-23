import { Test, TestingModule } from '@nestjs/testing';
import { StaffDutyService } from './staff-duty.service';
import { PrismaService } from '../../database/prisma.service';
import { UserRole, UserContext } from '@clinic-management/types';

describe('StaffDutyService', () => {
  let service: StaffDutyService;

  const mockPrisma = {
    clinicUser: {
      findMany: jest.fn(),
    },
    staffDutyStatus: {
      findMany: jest.fn(),
      upsert: jest.fn(),
    },
    staffTask: {
      create: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    emergencyEncounter: {
      updateMany: jest.fn(),
    },
    notification: {
      create: jest.fn(),
    },
  };

  const mockAdminUser: UserContext = {
    id: 'user-admin-1',
    email: 'admin@clinic.com',
    role: UserRole.CLINIC_ADMIN,
    clinicId: 'clinic-1',
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        StaffDutyService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<StaffDutyService>(StaffDutyService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('getAllStaffDutyStatuses', () => {
    it('should return merged staff list with active duty status', async () => {
      mockPrisma.clinicUser.findMany.mockResolvedValue([
        {
          clinicId: 'clinic-1',
          role: 'DOCTOR',
          user: {
            id: 'doc-1',
            firstName: 'Sarah',
            lastName: 'Jenkins',
            email: 'sarah@clinic.com',
            phone: '1234567890',
            isActive: true,
            doctorProfile: { specialization: 'Emergency Medicine' },
            staffProfile: null,
          },
        },
      ]);

      mockPrisma.staffDutyStatus.findMany.mockResolvedValue([
        {
          userId: 'doc-1',
          status: 'AVAILABLE',
          department: 'EMERGENCY',
          station: 'Triage Bay 1',
          lastActive: new Date(),
        },
      ]);

      const result = await service.getAllStaffDutyStatuses(mockAdminUser);
      expect(result).toHaveLength(1);
      expect(result[0].userId).toBe('doc-1');
      expect(result[0].status).toBe('AVAILABLE');
      expect(result[0].station).toBe('Triage Bay 1');
    });
  });

  describe('updateMyDutyStatus', () => {
    it('should upsert caller duty status', async () => {
      mockPrisma.staffDutyStatus.upsert.mockResolvedValue({
        id: 'duty-1',
        clinicId: 'clinic-1',
        userId: 'user-admin-1',
        status: 'AVAILABLE',
        station: 'Admin Room',
      });

      const result = await service.updateMyDutyStatus(mockAdminUser, {
        status: 'AVAILABLE',
        station: 'Admin Room',
      });

      expect(mockPrisma.staffDutyStatus.upsert).toHaveBeenCalled();
      expect(result.status).toBe('AVAILABLE');
    });
  });

  describe('dispatchEmergencyTeam', () => {
    it('should create emergency task and dispatch in-app notifications', async () => {
      mockPrisma.staffTask.create.mockResolvedValue({
        id: 'task-1',
        taskNumber: 'DISPATCH-123456',
      });
      mockPrisma.emergencyEncounter.updateMany.mockResolvedValue({ count: 1 });
      mockPrisma.notification.create.mockResolvedValue({ id: 'notif-1' });

      const result = await service.dispatchEmergencyTeam(mockAdminUser, {
        encounterId: 'encounter-1',
        bedNumber: 'Bed 4',
        emergencyCode: 'CODE_BLUE',
        doctorId: 'doc-1',
      });

      expect(result.success).toBe(true);
      expect(mockPrisma.staffTask.create).toHaveBeenCalled();
      expect(mockPrisma.emergencyEncounter.updateMany).toHaveBeenCalledWith({
        where: { id: 'encounter-1', clinicId: 'clinic-1' },
        data: { doctorId: 'doc-1' },
      });
      expect(mockPrisma.notification.create).toHaveBeenCalled();
    });
  });
});
