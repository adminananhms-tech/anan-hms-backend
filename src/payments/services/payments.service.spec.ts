import { Test, TestingModule } from '@nestjs/testing';
import { PaymentsService } from './payments.service';
import { PrismaService } from '../../database/prisma.service';
import { BadRequestException, ForbiddenException } from '@nestjs/common';

describe('PaymentsService (Unit & Payment Ledger Tests)', () => {
  let service: PaymentsService;
  let prisma: any;

  const mockPrismaService = {
    invoice: {
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    payment: {
      create: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PaymentsService,
        {
          provide: PrismaService,
          useValue: mockPrismaService,
        },
      ],
    }).compile();

    service = module.get<PaymentsService>(PaymentsService);
    prisma = module.get<PrismaService>(PrismaService);
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('Payment Processing & Invoice Status Updates', () => {
    it('should transition invoice to PAID when full balance is paid', async () => {
      const clinicId = 'clinic-1';
      const invoiceId = 'inv-1';

      prisma.invoice.findUnique.mockResolvedValue({
        id: invoiceId,
        clinicId,
        total: 100,
        paid: 0,
        outstanding: 100,
        status: 'ISSUED',
      });

      prisma.payment.create.mockImplementation((args: any) =>
        Promise.resolve({ id: 'pay-1', ...args.data }),
      );
      prisma.invoice.update.mockResolvedValue({});

      const payment = await service.create(clinicId, invoiceId, {
        amount: 100,
        method: 'CARD',
      } as any);

      expect(payment.amount).toBe(100);
      expect(payment.method).toBe('CARD');
      expect(payment.status).toBe('COMPLETED');
      expect(prisma.invoice.update).toHaveBeenCalledWith({
        where: { id: invoiceId },
        data: {
          paid: 100,
          outstanding: 0,
          status: 'PAID',
        },
      });
    });

    it('should transition invoice to PARTIALLY_PAID when partial payment is made', async () => {
      const clinicId = 'clinic-1';
      const invoiceId = 'inv-1';

      prisma.invoice.findUnique.mockResolvedValue({
        id: invoiceId,
        clinicId,
        total: 200,
        paid: 0,
        outstanding: 200,
        status: 'ISSUED',
      });

      prisma.payment.create.mockImplementation((args: any) =>
        Promise.resolve({ id: 'pay-2', ...args.data }),
      );
      prisma.invoice.update.mockResolvedValue({});

      await service.create(clinicId, invoiceId, {
        amount: 75,
        method: 'CASH',
      } as any);

      expect(prisma.invoice.update).toHaveBeenCalledWith({
        where: { id: invoiceId },
        data: {
          paid: 75,
          outstanding: 125,
          status: 'PARTIALLY_PAID',
        },
      });
    });

    it('should reject payment if amount exceeds invoice outstanding balance', async () => {
      const clinicId = 'clinic-1';
      const invoiceId = 'inv-1';

      prisma.invoice.findUnique.mockResolvedValue({
        id: invoiceId,
        clinicId,
        total: 100,
        paid: 50,
        outstanding: 50,
        status: 'PARTIALLY_PAID',
      });

      await expect(
        service.create(clinicId, invoiceId, {
          amount: 60,
          method: 'UPI',
        } as any),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject payment from a foreign clinic (cross-tenant attack)', async () => {
      prisma.invoice.findUnique.mockResolvedValue({
        id: 'inv-target',
        clinicId: 'victim-clinic',
        total: 100,
        paid: 0,
        outstanding: 100,
        status: 'ISSUED',
      });

      await expect(
        service.create('attacker-clinic', 'inv-target', {
          amount: 50,
          method: 'CASH',
        } as any),
      ).rejects.toThrow(ForbiddenException);
    });
  });
});
