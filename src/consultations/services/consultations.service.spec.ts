import { Test, TestingModule } from '@nestjs/testing';
import { ConsultationsService } from './consultations.service';
import { PrismaService } from '../../database/prisma.service';
import { ForbiddenException } from '@nestjs/common';
import { UserRole } from '@clinic-management/types';

describe('ConsultationsService (Unit & Clinical Charting Tests)', () => {
  let service: ConsultationsService;
  let prisma: any;

  const mockPrismaService = {
    patient: {
      findUnique: jest.fn(),
    },
    appointment: {
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    consultation: {
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    followUp: {
      create: jest.fn(),
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ConsultationsService,
        {
          provide: PrismaService,
          useValue: mockPrismaService,
        },
      ],
    }).compile();

    service = module.get<ConsultationsService>(ConsultationsService);
    prisma = module.get<PrismaService>(PrismaService);
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('Doctor Consultation Initiation', () => {
    it('should allow only doctor to start consultation and link appointment', async () => {
      const clinicId = 'clinic-1';
      const doctorContext: any = {
        id: 'doc-1',
        role: UserRole.DOCTOR,
        clinicId,
      };

      prisma.patient.findUnique.mockResolvedValue({ id: 'pat-1', clinicId });
      prisma.appointment.findUnique.mockResolvedValue({
        id: 'appt-1',
        clinicId,
        doctorId: 'doc-1',
      });
      prisma.appointment.update.mockResolvedValue({});
      prisma.consultation.create.mockImplementation((args: any) =>
        Promise.resolve({ id: 'cons-1', ...args.data }),
      );

      const consultation = await service.start(doctorContext, {
        patientId: 'pat-1',
        appointmentId: 'appt-1',
      } as any);

      expect(consultation.status).toBe('IN_PROGRESS');
      expect(consultation.doctorId).toBe('doc-1');
      expect(prisma.appointment.update).toHaveBeenCalledWith({
        where: { id: 'appt-1' },
        data: { queueStatus: 'IN_CONSULTATION' },
      });
    });

    it('should reject non-doctor staff from initiating consultation', async () => {
      const clinicId = 'clinic-1';
      const receptionistContext: any = {
        id: 'reception-1',
        role: UserRole.RECEPTIONIST,
        clinicId,
      };

      prisma.patient.findUnique.mockResolvedValue({ id: 'pat-1', clinicId });

      await expect(
        service.start(receptionistContext, {
          patientId: 'pat-1',
        } as any),
      ).rejects.toThrow(ForbiddenException);
    });
  });
});
