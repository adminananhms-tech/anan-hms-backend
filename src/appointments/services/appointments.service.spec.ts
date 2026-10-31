import { Test, TestingModule } from '@nestjs/testing';
import { AppointmentsService } from './appointments.service';
import { PrismaService } from '../../database/prisma.service';
import { UserRole } from '@clinic-management/types';

describe('AppointmentsService (Unit & Queue Transition Tests)', () => {
  let service: AppointmentsService;
  let prisma: any;

  const mockPrismaService = {
    patient: {
      findUnique: jest.fn(),
    },
    clinicUser: {
      findUnique: jest.fn(),
    },
    doctorProfile: {
      findUnique: jest.fn(),
    },
    appointment: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      count: jest.fn(),
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AppointmentsService,
        {
          provide: PrismaService,
          useValue: mockPrismaService,
        },
      ],
    }).compile();

    service = module.get<AppointmentsService>(AppointmentsService);
    prisma = module.get<PrismaService>(PrismaService);
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('Walk-In Queue Check-In', () => {
    it('should assign sequential queue token for walk-in patient check-in', async () => {
      const clinicId = 'clinic-1';
      const userContext: any = {
        id: 'reception-1',
        role: UserRole.RECEPTIONIST,
        clinicId,
      };

      prisma.patient.findUnique.mockResolvedValue({ id: 'pat-1', clinicId });
      prisma.clinicUser.findUnique.mockResolvedValue({ role: 'DOCTOR' });
      prisma.appointment.count.mockResolvedValue(4); // 4 existing today
      prisma.appointment.create.mockImplementation((args: any) =>
        Promise.resolve({ id: 'appt-walkin', ...args.data }),
      );

      const walkIn = await service.createWalkIn(userContext, {
        patientId: 'pat-1',
        doctorId: 'doc-1',
        type: 'WALK_IN',
        notes: 'Acute fever and headache',
      } as any);

      expect(walkIn.tokenNumber).toBe('T-5');
      expect(walkIn.status).toBe('CHECKED_IN');
      expect(walkIn.queueStatus).toBe('WAITING');
    });
  });

  describe('Appointment Status Updates & State Machine', () => {
    it('should transition appointment status to IN_CONSULTATION when doctor starts consultation', async () => {
      const clinicId = 'clinic-1';
      const userContext: any = { id: 'doc-1', role: UserRole.DOCTOR, clinicId };

      prisma.appointment.findUnique.mockResolvedValue({
        id: 'appt-1',
        clinicId,
        doctorId: 'doc-1',
        status: 'WAITING',
      });

      prisma.appointment.update.mockResolvedValue({
        id: 'appt-1',
        queueStatus: 'IN_CONSULTATION',
      });

      const updated = await service.updateQueueStatus('appt-1', userContext, {
        queueStatus: 'IN_CONSULTATION',
      } as any);

      expect(updated.queueStatus).toBe('IN_CONSULTATION');
      expect(prisma.appointment.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'appt-1' },
          data: { queueStatus: 'IN_CONSULTATION' },
        }),
      );
    });
  });
});
