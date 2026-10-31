import { Test, TestingModule } from '@nestjs/testing';
import { RevenueControlService } from './revenue-control.service';
import { PrismaService } from '../../database/prisma.service';

describe('RevenueControlService (Unit & Revenue Rule Tests)', () => {
  let service: RevenueControlService;
  let prisma: any;

  const mockPrismaService = {
    consultation: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
    },
    labOrder: {
      findMany: jest.fn(),
    },
    invoice: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
    },
    payment: {
      findMany: jest.fn(),
    },
    appointment: {
      findMany: jest.fn(),
    },
    doctorProfile: {
      findMany: jest.fn(),
    },
    revenueIssue: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RevenueControlService,
        {
          provide: PrismaService,
          useValue: mockPrismaService,
        },
      ],
    }).compile();

    service = module.get<RevenueControlService>(RevenueControlService);
    prisma = module.get<PrismaService>(PrismaService);
    jest.clearAllMocks();
    prisma.revenueIssue.findFirst.mockResolvedValue(null);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('Rule 1: Detect Unbilled Completed Consultations', () => {
    it('should create a revenue issue when a completed consultation has no invoice', async () => {
      const clinicId = 'clinic-1';

      prisma.consultation.findMany.mockResolvedValue([
        {
          id: 'cons-1',
          clinicId,
          patientId: 'pat-1',
          doctorId: 'doc-1',
          status: 'COMPLETED',
          createdAt: new Date(),
          patient: {
            firstName: 'John',
            lastName: 'Doe',
            patientCode: 'PAT-1001',
          },
          doctor: { doctorProfile: { consultationFee: 120 } },
        },
      ]);
      prisma.labOrder.findMany.mockResolvedValue([]);
      prisma.invoice.findMany.mockResolvedValue([]); // No invoices
      prisma.payment.findMany.mockResolvedValue([]);
      prisma.appointment.findMany.mockResolvedValue([]);
      prisma.doctorProfile.findMany.mockResolvedValue([
        { userId: 'doc-1', consultationFee: 120 },
      ]);
      prisma.revenueIssue.findMany.mockResolvedValue([]);
      prisma.revenueIssue.create.mockImplementation((args: any) =>
        Promise.resolve({ id: 'issue-1', ...args.data }),
      );

      const result = await service.runAudit(clinicId);

      expect(prisma.revenueIssue.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            clinicId,
            issueType: 'UNBILLED_CONSULTATION',
            amount: 120,
            status: 'OPEN',
          }),
        }),
      );
      expect(result.detectedIssues).toBe(1);
    });
  });

  describe('Rule 2: Detect Unbilled Diagnostic Lab Orders', () => {
    it('should flag completed lab tests without invoice items', async () => {
      const clinicId = 'clinic-1';

      prisma.consultation.findMany.mockResolvedValue([]);
      prisma.labOrder.findMany.mockResolvedValue([
        {
          id: 'lab-1',
          clinicId,
          patientId: 'pat-1',
          doctorId: 'doc-1',
          status: 'COMPLETED',
          testName: 'Lipid Profile',
          price: 65,
          createdAt: new Date(),
          patient: { firstName: 'Jane', lastName: 'Smith' },
        },
      ]);
      prisma.invoice.findMany.mockResolvedValue([]);
      prisma.payment.findMany.mockResolvedValue([]);
      prisma.appointment.findMany.mockResolvedValue([]);
      prisma.doctorProfile.findMany.mockResolvedValue([]);
      prisma.revenueIssue.findMany.mockResolvedValue([]);
      prisma.revenueIssue.create.mockImplementation((args: any) =>
        Promise.resolve({ id: 'issue-2', ...args.data }),
      );

      const result = await service.runAudit(clinicId);

      expect(prisma.revenueIssue.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            issueType: 'UNBILLED_LAB',
            amount: 65,
          }),
        }),
      );
      expect(result.detectedIssues).toBe(1);
    });
  });

  describe('Rule 3: Detect Overdue Unpaid Invoices', () => {
    it('should flag invoices with unpaid balances past due date', async () => {
      const clinicId = 'clinic-1';
      const pastDueDate = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

      prisma.consultation.findMany.mockResolvedValue([]);
      prisma.labOrder.findMany.mockResolvedValue([]);
      prisma.invoice.findMany.mockResolvedValue([
        {
          id: 'inv-1',
          clinicId,
          patientId: 'pat-1',
          invoiceNumber: 'INV-2026-001',
          status: 'ISSUED',
          total: 200,
          paid: 50,
          outstanding: 150,
          dueDate: pastDueDate,
          payments: [{ amount: 50, status: 'COMPLETED' }],
        },
      ]);
      prisma.payment.findMany.mockResolvedValue([
        { invoiceId: 'inv-1', amount: 50, status: 'COMPLETED' },
      ]);
      prisma.appointment.findMany.mockResolvedValue([]);
      prisma.doctorProfile.findMany.mockResolvedValue([]);
      prisma.revenueIssue.findMany.mockResolvedValue([]);
      prisma.revenueIssue.create.mockImplementation((args: any) =>
        Promise.resolve({ id: 'issue-3', ...args.data }),
      );

      const result = await service.runAudit(clinicId);

      expect(prisma.revenueIssue.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            issueType: 'OUTSTANDING_PAYMENT',
            amount: 150,
          }),
        }),
      );
      expect(result.detectedIssues).toBe(1);
    });
  });

  describe('Rule 4: Detect Excessive Discount Exceptions', () => {
    it('should flag discounts exceeding clinic policy threshold (>30%)', async () => {
      const clinicId = 'clinic-1';

      prisma.consultation.findMany.mockResolvedValue([]);
      prisma.labOrder.findMany.mockResolvedValue([]);
      prisma.invoice.findMany.mockResolvedValue([
        {
          id: 'inv-disc',
          clinicId,
          patientId: 'pat-1',
          invoiceNumber: 'INV-2026-009',
          status: 'PAID',
          subtotal: 100,
          discount: 40, // 40% discount on $100
          total: 60,
          paid: 60,
          outstanding: 0,
          payments: [{ amount: 60, status: 'COMPLETED' }],
        },
      ]);
      prisma.payment.findMany.mockResolvedValue([
        { invoiceId: 'inv-disc', amount: 60, status: 'COMPLETED' },
      ]);
      prisma.appointment.findMany.mockResolvedValue([]);
      prisma.doctorProfile.findMany.mockResolvedValue([]);
      prisma.revenueIssue.findMany.mockResolvedValue([]);
      prisma.revenueIssue.create.mockImplementation((args: any) =>
        Promise.resolve({ id: 'issue-4', ...args.data }),
      );

      const result = await service.runAudit(clinicId, {
        discountThresholdPercentage: 30,
      });

      expect(prisma.revenueIssue.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            issueType: 'DISCOUNT_ANOMALY',
            amount: 40,
          }),
        }),
      );
      expect(result.detectedIssues).toBe(1);
    });
  });

  describe('Issue Resolution Workflow', () => {
    it('should update revenue issue status to RESOLVED with notes', async () => {
      const issueId = 'issue-100';
      const clinicId = 'clinic-1';
      const userId = 'user-admin';

      prisma.revenueIssue.findUnique.mockResolvedValue({
        id: issueId,
        clinicId,
        status: 'OPEN',
      });
      prisma.revenueIssue.update.mockResolvedValue({
        id: issueId,
        status: 'RESOLVED',
        resolution: 'Patient invoice generated and paid at reception.',
        resolvedById: userId,
      });

      const updated = await service.updateIssue(issueId, clinicId, userId, {
        status: 'RESOLVED',
        resolution: 'Patient invoice generated and paid at reception.',
      });

      expect(updated.status).toBe('RESOLVED');
      expect(prisma.revenueIssue.update).toHaveBeenCalledWith({
        where: { id: issueId },
        data: expect.objectContaining({
          status: 'RESOLVED',
          resolution: 'Patient invoice generated and paid at reception.',
          resolvedById: userId,
        }),
        include: expect.anything(),
      });
    });
  });
});
