import { Test, TestingModule } from '@nestjs/testing';
import { IpdService } from './ipd.service';
import { PrismaService } from '../../database/prisma.service';
import { BadRequestException } from '@nestjs/common';

describe('IpdService (Unit & Inpatient Bed State Tests)', () => {
  let service: IpdService;
  let prisma: any;

  const mockPrismaService = {
    room: {
      findUnique: jest.fn(),
      create: jest.fn(),
      findMany: jest.fn(),
    },
    bed: {
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    patient: {
      findUnique: jest.fn(),
    },
    admission: {
      count: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    ipdDailyLog: {
      create: jest.fn(),
    },
    dischargeSummary: {
      create: jest.fn(),
    },
    invoice: {
      create: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        IpdService,
        {
          provide: PrismaService,
          useValue: mockPrismaService,
        },
      ],
    }).compile();

    service = module.get<IpdService>(IpdService);
    prisma = module.get<PrismaService>(PrismaService);
    jest.clearAllMocks();
    prisma.$transaction.mockImplementation((cb: any) => cb(prisma));
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('Inpatient Admission & Bed Allocation', () => {
    it('should transition bed status from AVAILABLE to OCCUPIED on admission', async () => {
      const clinicId = 'clinic-1';
      const doctorId = 'doc-1';

      prisma.patient.findUnique.mockResolvedValue({ id: 'pat-1', clinicId });
      prisma.admission.findFirst.mockResolvedValue(null); // No active admission
      prisma.bed.findUnique.mockResolvedValue({
        id: 'bed-1',
        clinicId,
        bedNumber: 'B-101',
        status: 'AVAILABLE',
        room: { roomNumber: '101', pricePerDay: 150 },
      });
      prisma.admission.count.mockResolvedValue(0);
      prisma.admission.create.mockImplementation((args: any) =>
        Promise.resolve({ id: 'adm-1', ...args.data }),
      );
      prisma.bed.update.mockResolvedValue({});

      const admission = await service.admitPatient(clinicId, doctorId, {
        patientId: 'pat-1',
        bedId: 'bed-1',
        diagnosis: 'Acute Gastroenteritis',
      } as any);

      expect(admission.status).toBe('ADMITTED');
      expect(admission.admissionNumber).toMatch(/^ADM-\d{8}-0001$/);
      expect(prisma.bed.update).toHaveBeenCalledWith({
        where: { id: 'bed-1' },
        data: { status: 'OCCUPIED' },
      });
    });

    it('should reject admission if bed is already OCCUPIED', async () => {
      const clinicId = 'clinic-1';
      const doctorId = 'doc-1';

      prisma.patient.findUnique.mockResolvedValue({ id: 'pat-1', clinicId });
      prisma.admission.findFirst.mockResolvedValue(null);
      prisma.bed.findUnique.mockResolvedValue({
        id: 'bed-1',
        clinicId,
        status: 'OCCUPIED',
      });

      await expect(
        service.admitPatient(clinicId, doctorId, {
          patientId: 'pat-1',
          bedId: 'bed-1',
          diagnosis: 'Fever',
        } as any),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
