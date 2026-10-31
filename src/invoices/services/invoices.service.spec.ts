import { Test, TestingModule } from '@nestjs/testing';
import { InvoicesService } from './invoices.service';
import { PrismaService } from '../../database/prisma.service';
import { NotFoundException } from '@nestjs/common';

describe('InvoicesService (Unit & Invoicing Math Tests)', () => {
  let service: InvoicesService;
  let prisma: any;

  const mockPrismaService = {
    patient: {
      findUnique: jest.fn(),
    },
    invoice: {
      count: jest.fn(),
      create: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InvoicesService,
        {
          provide: PrismaService,
          useValue: mockPrismaService,
        },
      ],
    }).compile();

    service = module.get<InvoicesService>(InvoicesService);
    prisma = module.get<PrismaService>(PrismaService);
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('Invoice Mathematical Calculation', () => {
    it('should correctly calculate subtotal, tax, discount and outstanding balance', async () => {
      const clinicId = 'clinic-1';
      const patientId = 'pat-1';

      prisma.patient.findUnique.mockResolvedValue({ id: patientId, clinicId });
      prisma.invoice.count.mockResolvedValue(0);
      prisma.invoice.create.mockImplementation((args: any) =>
        Promise.resolve({ id: 'inv-1', ...args.data }),
      );

      const invoiceDto: any = {
        patientId,
        items: [
          { description: 'Cardiology Consultation', price: 100, quantity: 1 },
          { description: 'ECG Test', price: 50, quantity: 2 },
        ],
        discount: 20,
        tax: 9, // subtotal = 200, discount = 20, tax = 9 -> total = 189
      };

      const created = await service.create(clinicId, invoiceDto);

      expect(created.subtotal).toBe(200);
      expect(created.discount).toBe(20);
      expect(created.tax).toBe(9);
      expect(created.total).toBe(189);
      expect(created.paid).toBe(0);
      expect(created.outstanding).toBe(189);
      expect(created.invoiceNumber).toMatch(/^INV-\d{8}-0001$/);
    });

    it('should throw NotFoundException if patient does not belong to the requesting clinic', async () => {
      prisma.patient.findUnique.mockResolvedValue({
        id: 'pat-x',
        clinicId: 'other-clinic',
      });

      await expect(
        service.create('clinic-1', {
          patientId: 'pat-x',
          items: [{ description: 'Test', price: 50, quantity: 1 }],
        } as any),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
