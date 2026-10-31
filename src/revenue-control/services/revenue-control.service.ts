import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import {
  UpdateRevenueIssueDto,
  RunRevenueAuditDto,
} from '@clinic-management/validation';

@Injectable()
export class RevenueControlService {
  constructor(private prisma: PrismaService) {}

  // ==========================================
  // RUN REVENUE AUDIT (DETECTION RULES 1 TO 6)
  // ==========================================
  async runAudit(clinicId: string, dto?: RunRevenueAuditDto) {
    const discountThreshold = dto?.discountThresholdPercentage || 30;

    // Fetch clinical and financial data for clinic
    const [consultations, labOrders, invoices, appointments, doctorProfiles] =
      await Promise.all([
        this.prisma.consultation.findMany({
          where: { clinicId },
          include: {
            patient: true,
            doctor: {
              include: {
                doctorProfile: true,
              },
            },
          },
        }),
        this.prisma.labOrder.findMany({
          where: { clinicId },
          include: {
            patient: true,
          },
        }),
        this.prisma.invoice.findMany({
          where: { clinicId },
          include: {
            patient: true,
            payments: true,
          },
        }),
        this.prisma.appointment.findMany({
          where: { clinicId },
          include: {
            consultation: true,
            patient: true,
          },
        }),
        this.prisma.doctorProfile.findMany({
          where: { clinicId },
        }),
      ]);

    const docFeeMap = new Map<string, number>();
    doctorProfiles.forEach((dp) =>
      docFeeMap.set(dp.userId, dp.consultationFee),
    );

    const billedConsultationIds = new Set<string>();
    const billedAppointmentIds = new Set<string>();
    invoices.forEach((inv) => {
      if (inv.consultationId) billedConsultationIds.add(inv.consultationId);
      if (inv.appointmentId) billedAppointmentIds.add(inv.appointmentId);
    });

    let detectedCount = 0;

    // ----------------------------------------------------
    // RULE 1: Consultation COMPLETED without Invoice
    // ----------------------------------------------------
    for (const c of consultations) {
      if (c.status === 'COMPLETED') {
        const isBilled =
          billedConsultationIds.has(c.id) ||
          (c.appointmentId && billedAppointmentIds.has(c.appointmentId));

        if (!isBilled) {
          const fee = docFeeMap.get(c.doctorId) || 50;
          await this.upsertIssue({
            clinicId,
            issueType: 'UNBILLED_CONSULTATION',
            amount: fee,
            patientId: c.patientId,
            consultationId: c.id,
            appointmentId: c.appointmentId || undefined,
            userId: c.doctorId,
            reason: `Doctor consultation completed on ${new Date(c.createdAt).toLocaleDateString()} with no invoice raised.`,
          });
          detectedCount++;
        }
      }
    }

    // ----------------------------------------------------
    // RULE 2: Lab COMPLETED without Billing
    // ----------------------------------------------------
    for (const lab of labOrders) {
      if (lab.status === 'COMPLETED' && lab.price > 0) {
        // Check if any invoice items mention this lab order or test name for this patient
        const matchingInvoice = invoices.find((inv) => {
          if (inv.patientId !== lab.patientId) return false;
          if (Array.isArray(inv.items)) {
            return inv.items.some(
              (item: any) =>
                item.description
                  ?.toLowerCase()
                  .includes(lab.testName.toLowerCase()) ||
                item.name?.toLowerCase().includes(lab.testName.toLowerCase()),
            );
          }
          return false;
        });

        if (!matchingInvoice) {
          await this.upsertIssue({
            clinicId,
            issueType: 'UNBILLED_LAB',
            amount: lab.price,
            patientId: lab.patientId,
            labOrderId: lab.id,
            userId: lab.doctorId,
            reason: `Diagnostic lab test "${lab.testName}" completed on ${new Date(lab.completedAt || lab.createdAt).toLocaleDateString()} without billing.`,
          });
          detectedCount++;
        }
      }
    }

    // ----------------------------------------------------
    // RULE 3: Outstanding Payment (Invoice > 0 unpaid)
    // ----------------------------------------------------
    for (const inv of invoices) {
      if (
        inv.status !== 'CANCELLED' &&
        inv.status !== 'PAID' &&
        inv.outstanding > 0
      ) {
        await this.upsertIssue({
          clinicId,
          issueType: 'OUTSTANDING_PAYMENT',
          amount: inv.outstanding,
          patientId: inv.patientId,
          invoiceId: inv.id,
          reason: `Invoice ${inv.invoiceNumber} has outstanding balance of $${inv.outstanding.toFixed(2)} (Total: $${inv.total.toFixed(2)}).`,
        });
        detectedCount++;
      }
    }

    // ----------------------------------------------------
    // RULE 4: Payment Mismatch
    // ----------------------------------------------------
    for (const inv of invoices) {
      if (inv.status !== 'CANCELLED') {
        const completedSum = inv.payments
          .filter((p) => p.status === 'COMPLETED')
          .reduce((sum, p) => sum + p.amount, 0);

        const diff = Math.abs(inv.paid - completedSum);
        if (diff > 0.01) {
          await this.upsertIssue({
            clinicId,
            issueType: 'PAYMENT_MISMATCH',
            amount: diff,
            patientId: inv.patientId,
            invoiceId: inv.id,
            reason: `Invoice ${inv.invoiceNumber} paid field ($${inv.paid.toFixed(2)}) differs from actual payment records ($${completedSum.toFixed(2)}).`,
          });
          detectedCount++;
        }
      }
    }

    // ----------------------------------------------------
    // RULE 5: Discount Anomaly
    // ----------------------------------------------------
    for (const inv of invoices) {
      if (inv.subtotal > 0 && inv.discount > 0) {
        const discountPct = (inv.discount / inv.subtotal) * 100;
        if (discountPct >= discountThreshold) {
          await this.upsertIssue({
            clinicId,
            issueType: 'DISCOUNT_ANOMALY',
            amount: inv.discount,
            patientId: inv.patientId,
            invoiceId: inv.id,
            reason: `Invoice ${inv.invoiceNumber} has high discount of $${inv.discount.toFixed(2)} (${discountPct.toFixed(1)}% of $${inv.subtotal.toFixed(2)} subtotal).`,
          });
          detectedCount++;
        }
      }
    }

    // ----------------------------------------------------
    // RULE 6: Status Mismatch (Cancelled Appt with Completed Consultation)
    // ----------------------------------------------------
    for (const appt of appointments) {
      if (
        appt.status === 'CANCELLED' &&
        appt.consultation?.status === 'COMPLETED'
      ) {
        const fee = docFeeMap.get(appt.doctorId) || 50;
        await this.upsertIssue({
          clinicId,
          issueType: 'STATUS_MISMATCH',
          amount: fee,
          patientId: appt.patientId,
          appointmentId: appt.id,
          consultationId: appt.consultation.id,
          userId: appt.doctorId,
          reason: `Appointment on ${new Date(appt.appointmentDate).toLocaleDateString()} is marked CANCELLED, but doctor completed full clinical charting.`,
        });
        detectedCount++;
      }
    }

    return {
      success: true,
      scannedConsultations: consultations.length,
      scannedLabs: labOrders.length,
      scannedInvoices: invoices.length,
      detectedIssues: detectedCount,
    };
  }

  private async upsertIssue(data: {
    clinicId: string;
    issueType: string;
    amount: number;
    patientId?: string;
    invoiceId?: string;
    consultationId?: string;
    labOrderId?: string;
    appointmentId?: string;
    userId?: string;
    reason: string;
  }) {
    // Check if an OPEN or UNDER_REVIEW issue already exists for this exact entity
    const existing = await this.prisma.revenueIssue.findFirst({
      where: {
        clinicId: data.clinicId,
        issueType: data.issueType,
        consultationId: data.consultationId || undefined,
        labOrderId: data.labOrderId || undefined,
        invoiceId: data.invoiceId || undefined,
        appointmentId: data.appointmentId || undefined,
        status: { in: ['OPEN', 'UNDER_REVIEW'] },
      },
    });

    if (existing) {
      return this.prisma.revenueIssue.update({
        where: { id: existing.id },
        data: {
          amount: data.amount,
          reason: data.reason,
        },
      });
    }

    return this.prisma.revenueIssue.create({
      data: {
        clinicId: data.clinicId,
        issueType: data.issueType,
        amount: data.amount,
        patientId: data.patientId || null,
        invoiceId: data.invoiceId || null,
        consultationId: data.consultationId || null,
        labOrderId: data.labOrderId || null,
        appointmentId: data.appointmentId || null,
        userId: data.userId || null,
        status: 'OPEN',
        reason: data.reason,
      },
    });
  }

  // ==========================================
  // AUDIT SUMMARY & RECONCILIATION KPIS
  // ==========================================
  async getAuditSummary(clinicId: string) {
    const [invoices, payments, openIssues] = await Promise.all([
      this.prisma.invoice.findMany({
        where: { clinicId, status: { not: 'CANCELLED' } },
      }),
      this.prisma.payment.findMany({
        where: { clinicId, status: 'COMPLETED' },
      }),
      this.prisma.revenueIssue.findMany({
        where: { clinicId, status: { in: ['OPEN', 'UNDER_REVIEW'] } },
      }),
    ]);

    const billedRevenue = invoices.reduce(
      (acc, inv) => acc + (inv.total || 0),
      0,
    );
    const collectedRevenue = payments.reduce(
      (acc, p) => acc + (p.amount || 0),
      0,
    );
    const outstandingRevenue = invoices.reduce(
      (acc, inv) => acc + (inv.outstanding || 0),
      0,
    );

    const unbilledConsultationSum = openIssues
      .filter((i) => i.issueType === 'UNBILLED_CONSULTATION')
      .reduce((acc, i) => acc + (i.amount || 0), 0);

    const unbilledLabSum = openIssues
      .filter((i) => i.issueType === 'UNBILLED_LAB')
      .reduce((acc, i) => acc + (i.amount || 0), 0);

    const potentialLeakage = openIssues.reduce(
      (acc, i) => acc + (i.amount || 0),
      0,
    );
    const expectedRevenue =
      billedRevenue + unbilledConsultationSum + unbilledLabSum;

    return {
      expectedRevenue,
      billedRevenue,
      collectedRevenue,
      outstandingRevenue,
      potentialLeakage,
      unbilledConsultationsCount: openIssues.filter(
        (i) => i.issueType === 'UNBILLED_CONSULTATION',
      ).length,
      unbilledLabsCount: openIssues.filter(
        (i) => i.issueType === 'UNBILLED_LAB',
      ).length,
      unpaidInvoicesCount: openIssues.filter(
        (i) => i.issueType === 'OUTSTANDING_PAYMENT',
      ).length,
      discountExceptionsCount: openIssues.filter(
        (i) => i.issueType === 'DISCOUNT_ANOMALY',
      ).length,
      paymentMismatchesCount: openIssues.filter(
        (i) => i.issueType === 'PAYMENT_MISMATCH',
      ).length,
      statusMismatchesCount: openIssues.filter(
        (i) => i.issueType === 'STATUS_MISMATCH',
      ).length,
      totalOpenIssuesCount: openIssues.length,
    };
  }

  // ==========================================
  // FIND ISSUES
  // ==========================================
  async findAllIssues(
    clinicId: string,
    query: { status?: string; issueType?: string; search?: string },
  ) {
    const where: any = { clinicId };

    if (query.status && query.status !== 'ALL') {
      where.status = query.status;
    }
    if (query.issueType && query.issueType !== 'ALL') {
      where.issueType = query.issueType;
    }
    if (query.search) {
      where.OR = [
        { reason: { contains: query.search, mode: 'insensitive' } },
        { resolution: { contains: query.search, mode: 'insensitive' } },
        {
          patient: {
            OR: [
              { firstName: { contains: query.search, mode: 'insensitive' } },
              { lastName: { contains: query.search, mode: 'insensitive' } },
              { patientCode: { contains: query.search, mode: 'insensitive' } },
            ],
          },
        },
      ];
    }

    return this.prisma.revenueIssue.findMany({
      where,
      include: {
        patient: {
          select: {
            id: true,
            patientCode: true,
            firstName: true,
            lastName: true,
            phone: true,
          },
        },
        invoice: {
          select: {
            id: true,
            invoiceNumber: true,
            total: true,
            paid: true,
            outstanding: true,
            status: true,
          },
        },
        resolvedByUser: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  // ==========================================
  // RESOLVE / UPDATE ISSUE
  // ==========================================
  async updateIssue(
    id: string,
    clinicId: string,
    userId: string,
    dto: UpdateRevenueIssueDto,
  ) {
    const issue = await this.prisma.revenueIssue.findUnique({
      where: { id },
    });

    if (!issue || issue.clinicId !== clinicId) {
      throw new NotFoundException('Revenue issue not found.');
    }

    const updateData: any = {
      status: dto.status,
      reason: dto.reason !== undefined ? dto.reason : issue.reason,
      resolution:
        dto.resolution !== undefined ? dto.resolution : issue.resolution,
    };

    if (dto.status === 'RESOLVED' || dto.status === 'DISMISSED') {
      updateData.resolvedById = userId;
      updateData.resolvedDate = new Date();
    } else {
      updateData.resolvedById = null;
      updateData.resolvedDate = null;
    }

    return this.prisma.revenueIssue.update({
      where: { id },
      data: updateData,
      include: {
        patient: true,
        invoice: true,
        resolvedByUser: true,
      },
    });
  }

  // ==========================================
  // QUICK BILL ACTION FOR UNBILLED ITEMS
  // ==========================================
  async quickBillUnbilledItem(
    issueId: string,
    clinicId: string,
    userId: string,
  ) {
    const issue = await this.prisma.revenueIssue.findUnique({
      where: { id: issueId },
    });

    if (!issue || issue.clinicId !== clinicId) {
      throw new NotFoundException('Revenue issue not found.');
    }

    if (!issue.patientId) {
      throw new BadRequestException(
        'Cannot quick bill an issue without associated patient.',
      );
    }

    const now = new Date();
    const dateStr = now.toISOString().split('T')[0].replace(/-/g, '');
    const count = await this.prisma.invoice.count({
      where: {
        clinicId,
        invoiceNumber: {
          startsWith: `INV-${dateStr}-`,
        },
      },
    });
    const seq = (count + 1).toString().padStart(4, '0');
    const invoiceNumber = `INV-${dateStr}-${seq}`;

    let itemDescription = 'Unbilled Clinical Service';
    if (issue.issueType === 'UNBILLED_CONSULTATION') {
      itemDescription = 'Doctor Clinical Consultation Fee';
    } else if (issue.issueType === 'UNBILLED_LAB') {
      itemDescription = 'Diagnostic Laboratory Evaluation';
    }

    const newInvoice = await this.prisma.invoice.create({
      data: {
        invoiceNumber,
        clinicId,
        patientId: issue.patientId,
        consultationId: issue.consultationId || null,
        appointmentId: issue.appointmentId || null,
        items: [
          {
            description: itemDescription,
            price: issue.amount,
            quantity: 1,
            total: issue.amount,
          },
        ],
        subtotal: issue.amount,
        discount: 0,
        tax: 0,
        total: issue.amount,
        paid: 0,
        outstanding: issue.amount,
        status: 'PENDING',
        dueDate: now,
      },
    });

    // Mark issue as resolved
    await this.prisma.revenueIssue.update({
      where: { id: issueId },
      data: {
        status: 'RESOLVED',
        invoiceId: newInvoice.id,
        resolution: `Generated recovery invoice ${invoiceNumber} for $${issue.amount.toFixed(2)}.`,
        resolvedById: userId,
        resolvedDate: now,
      },
    });

    return newInvoice;
  }
}
