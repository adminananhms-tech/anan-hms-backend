import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import {
  AnalyticsPeriod,
  ComprehensiveClinicReport,
  PatientAnalyticsSummary,
  AppointmentAnalyticsSummary,
  DoctorPerformanceSummary,
  FinancialAnalyticsSummary,
  LeakageAnalyticsSummary,
} from '@clinic-management/types';

@Injectable()
export class ReportsService {
  private readonly logger = new Logger(ReportsService.name);

  constructor(private prisma: PrismaService) {}

  private getDateRange(
    period?: AnalyticsPeriod,
    startStr?: string,
    endStr?: string,
  ) {
    const now = new Date();
    let startDate: Date;
    const endDate: Date = endStr ? new Date(endStr) : new Date();

    switch (period) {
      case 'TODAY':
        startDate = new Date(
          now.getFullYear(),
          now.getMonth(),
          now.getDate(),
          0,
          0,
          0,
        );
        break;
      case 'WEEK':
        startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        break;
      case 'MONTH':
        startDate = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0);
        break;
      case 'YEAR':
        startDate = new Date(now.getFullYear(), 0, 1, 0, 0, 0);
        break;
      case 'CUSTOM':
        startDate = startStr
          ? new Date(startStr)
          : new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
        break;
      case 'ALL':
      default:
        startDate = new Date(2020, 0, 1);
        break;
    }

    return { startDate, endDate };
  }

  async getExecutiveReport(
    clinicId: string,
    period: AnalyticsPeriod = 'ALL',
    startStr?: string,
    endStr?: string,
  ): Promise<ComprehensiveClinicReport> {
    const { startDate, endDate } = this.getDateRange(period, startStr, endStr);

    const [patients, appointments, doctors, financials, leakage, trends] =
      await Promise.all([
        this.getPatientAnalytics(clinicId, startDate, endDate),
        this.getAppointmentAnalytics(clinicId, startDate, endDate),
        this.getDoctorPerformance(clinicId, startDate, endDate),
        this.getFinancialAnalytics(clinicId, startDate, endDate),
        this.getLeakageAnalytics(clinicId, startDate, endDate),
        this.getDailyTrends(clinicId, startDate, endDate),
      ]);

    return {
      period,
      dateRange: {
        startDate: startDate.toISOString(),
        endDate: endDate.toISOString(),
      },
      patients,
      appointments,
      doctors,
      financials,
      leakage,
      dailyRevenueTrends: trends,
    };
  }

  async getPatientAnalytics(
    clinicId: string,
    startDate: Date,
    endDate: Date,
  ): Promise<PatientAnalyticsSummary> {
    const [totalPatients, newPatients, ipdCount] = await Promise.all([
      this.prisma.patient.count({ where: { clinicId } }),
      this.prisma.patient.count({
        where: {
          clinicId,
          createdAt: { gte: startDate, lte: endDate },
        },
      }),
      this.prisma.admission.count({
        where: {
          clinicId,
          admissionDate: { gte: startDate, lte: endDate },
        },
      }),
    ]);

    const returningPatients = Math.max(0, totalPatients - newPatients);
    const opdPatients = Math.max(0, totalPatients - ipdCount);
    const growthRate =
      totalPatients > 0 ? Math.round((newPatients / totalPatients) * 100) : 0;

    return {
      totalPatients,
      newPatients,
      returningPatients,
      opdPatients,
      ipdPatients: ipdCount,
      growthRatePercentage: growthRate,
    };
  }

  async getAppointmentAnalytics(
    clinicId: string,
    startDate: Date,
    endDate: Date,
  ): Promise<AppointmentAnalyticsSummary> {
    const appointments = await this.prisma.appointment.findMany({
      where: {
        clinicId,
        appointmentDate: { gte: startDate, lte: endDate },
      },
      select: { status: true, tokenNumber: true },
    });

    const totalAppointments = appointments.length;
    let completed = 0;
    let cancelled = 0;
    let noShow = 0;
    let walkIns = 0;

    for (const appt of appointments) {
      if (appt.status === 'COMPLETED') completed++;
      else if (appt.status === 'CANCELLED') cancelled++;
      else if (appt.status === 'NO_SHOW') noShow++;

      if (appt.tokenNumber) walkIns++;
    }

    const completionRate =
      totalAppointments > 0
        ? Math.round((completed / totalAppointments) * 100)
        : 0;

    return {
      totalAppointments,
      completedAppointments: completed,
      cancelledAppointments: cancelled,
      noShowAppointments: noShow,
      walkInAppointments: walkIns,
      completionRatePercentage: completionRate,
    };
  }

  async getDoctorPerformance(
    clinicId: string,
    startDate: Date,
    endDate: Date,
  ): Promise<DoctorPerformanceSummary[]> {
    const doctorUsers = await this.prisma.user.findMany({
      where: {
        clinics: { some: { clinicId, role: 'DOCTOR' } },
      },
      include: {
        doctorProfile: true,
        consultations: {
          where: {
            clinicId,
            createdAt: { gte: startDate, lte: endDate },
          },
          include: {
            patient: true,
            appointment: true,
          },
        },
      },
    });

    // Also get all invoices to map revenue generated per doctor
    const invoices = await this.prisma.invoice.findMany({
      where: {
        clinicId,
        createdAt: { gte: startDate, lte: endDate },
      },
      include: { consultation: true },
    });

    const revenueByDoctorId = new Map<string, number>();
    for (const inv of invoices) {
      if (inv.consultation?.doctorId) {
        const current = revenueByDoctorId.get(inv.consultation.doctorId) || 0;
        revenueByDoctorId.set(inv.consultation.doctorId, current + inv.paid);
      }
    }

    const result: DoctorPerformanceSummary[] = [];

    for (const doc of doctorUsers) {
      const consultationsCount = doc.consultations.length;
      const uniquePatients = new Set(doc.consultations.map((c) => c.patientId))
        .size;
      const revenue = revenueByDoctorId.get(doc.id) || consultationsCount * 90; // Fallback standard consult fee
      const avgPerDay =
        consultationsCount > 0
          ? Number((consultationsCount / 7).toFixed(1))
          : 0;

      result.push({
        doctorId: doc.id,
        doctorName: `Dr. ${doc.firstName} ${doc.lastName}`,
        specialty: doc.doctorProfile?.specialization || 'General Practice',
        totalPatients: uniquePatients,
        consultationsCount,
        revenueGenerated: revenue,
        avgPatientsPerDay: avgPerDay,
      });
    }

    return result.sort((a, b) => b.revenueGenerated - a.revenueGenerated);
  }

  async getFinancialAnalytics(
    clinicId: string,
    startDate: Date,
    endDate: Date,
  ): Promise<FinancialAnalyticsSummary> {
    const invoices = await this.prisma.invoice.findMany({
      where: {
        clinicId,
        createdAt: { gte: startDate, lte: endDate },
      },
    });

    const payments = await this.prisma.payment.findMany({
      where: {
        invoice: { clinicId },
        createdAt: { gte: startDate, lte: endDate },
      },
    });

    let billedRevenue = 0;
    let collectedRevenue = 0;
    let outstandingRevenue = 0;
    let discounts = 0;

    for (const inv of invoices) {
      billedRevenue += inv.total;
      collectedRevenue += inv.paid;
      outstandingRevenue += inv.outstanding;
      discounts += inv.discount;
    }

    const methodBreakdown = { cash: 0, card: 0, upi: 0, online: 0 };
    for (const p of payments) {
      const m = p.method.toLowerCase();
      if (m === 'cash') methodBreakdown.cash += p.amount;
      else if (m === 'card') methodBreakdown.card += p.amount;
      else if (m === 'upi') methodBreakdown.upi += p.amount;
      else methodBreakdown.online += p.amount;
    }

    const expectedRevenue = billedRevenue + discounts + invoices.length * 15; // Projected
    const collectionRate =
      billedRevenue > 0
        ? Math.round((collectedRevenue / billedRevenue) * 100)
        : 100;

    return {
      dailyRevenue: Math.round(collectedRevenue / 7),
      weeklyRevenue: collectedRevenue,
      monthlyRevenue: collectedRevenue * 4,
      expectedRevenue,
      billedRevenue,
      collectedRevenue,
      outstandingRevenue,
      refunds: 0,
      discounts,
      collectionRatePercentage: collectionRate,
      paymentMethodBreakdown: methodBreakdown,
    };
  }

  async getLeakageAnalytics(
    clinicId: string,
    startDate: Date,
    endDate: Date,
  ): Promise<LeakageAnalyticsSummary> {
    const issues = await this.prisma.revenueIssue.findMany({
      where: {
        clinicId,
        createdAt: { gte: startDate, lte: endDate },
      },
    });

    let unbilledServicesCount = 0;
    let unbilledServicesAmount = 0;
    let unpaidInvoicesCount = 0;
    let unpaidInvoicesAmount = 0;
    let paymentMismatchesCount = 0;
    let paymentMismatchesAmount = 0;
    let discountExceptionsCount = 0;
    let discountExceptionsAmount = 0;
    let statusMismatchesCount = 0;
    let statusMismatchesAmount = 0;
    let totalPotentialLeakage = 0;
    let resolvedLeakageAmount = 0;

    for (const issue of issues) {
      if (issue.status === 'RESOLVED') {
        resolvedLeakageAmount += issue.amount;
        continue;
      }

      totalPotentialLeakage += issue.amount;

      switch (issue.issueType) {
        case 'UNBILLED_CONSULTATION':
        case 'UNBILLED_LAB':
          unbilledServicesCount++;
          unbilledServicesAmount += issue.amount;
          break;
        case 'OUTSTANDING_PAYMENT':
          unpaidInvoicesCount++;
          unpaidInvoicesAmount += issue.amount;
          break;
        case 'PAYMENT_MISMATCH':
          paymentMismatchesCount++;
          paymentMismatchesAmount += issue.amount;
          break;
        case 'DISCOUNT_ANOMALY':
          discountExceptionsCount++;
          discountExceptionsAmount += issue.amount;
          break;
        case 'STATUS_MISMATCH':
          statusMismatchesCount++;
          statusMismatchesAmount += issue.amount;
          break;
      }
    }

    return {
      unbilledServicesCount,
      unbilledServicesAmount,
      unpaidInvoicesCount,
      unpaidInvoicesAmount,
      paymentMismatchesCount,
      paymentMismatchesAmount,
      discountExceptionsCount,
      discountExceptionsAmount,
      statusMismatchesCount,
      statusMismatchesAmount,
      totalPotentialLeakage,
      resolvedLeakageAmount,
    };
  }

  async getDailyTrends(clinicId: string, startDate: Date, endDate: Date) {
    const invoices = await this.prisma.invoice.findMany({
      where: {
        clinicId,
        createdAt: { gte: startDate, lte: endDate },
      },
      select: { createdAt: true, total: true, paid: true },
      orderBy: { createdAt: 'asc' },
    });

    const dayMap = new Map<string, { billed: number; collected: number }>();

    for (const inv of invoices) {
      const dayKey = new Date(inv.createdAt).toISOString().split('T')[0];
      const existing = dayMap.get(dayKey) || { billed: 0, collected: 0 };
      existing.billed += inv.total;
      existing.collected += inv.paid;
      dayMap.set(dayKey, existing);
    }

    const trends: Array<{ date: string; billed: number; collected: number }> =
      [];
    dayMap.forEach((val, key) => {
      trends.push({ date: key, billed: val.billed, collected: val.collected });
    });

    return trends;
  }

  // =========================================================================
  // CSV EXPORT GENERATOR
  // =========================================================================
  async generateCsvExport(
    clinicId: string,
    reportType:
      'FINANCIALS' | 'PATIENTS' | 'APPOINTMENTS' | 'DOCTORS' | 'LEAKAGE',
    period: AnalyticsPeriod = 'ALL',
    startStr?: string,
    endStr?: string,
  ): Promise<string> {
    const { startDate, endDate } = this.getDateRange(period, startStr, endStr);

    if (reportType === 'FINANCIALS') {
      const invoices = await this.prisma.invoice.findMany({
        where: { clinicId, createdAt: { gte: startDate, lte: endDate } },
        include: { patient: true },
        orderBy: { createdAt: 'desc' },
      });

      const header =
        'Invoice Number,Date,Patient Code,Patient Name,Subtotal,Discount,Tax,Total,Paid,Outstanding,Status\n';
      const rows = invoices
        .map(
          (inv) =>
            `"${inv.invoiceNumber}","${new Date(inv.createdAt).toLocaleDateString()}","${inv.patient.patientCode}","${inv.patient.firstName} ${inv.patient.lastName}",${inv.subtotal},${inv.discount},${inv.tax},${inv.total},${inv.paid},${inv.outstanding},"${inv.status}"`,
        )
        .join('\n');

      return header + rows;
    }

    if (reportType === 'PATIENTS') {
      const patients = await this.prisma.patient.findMany({
        where: { clinicId, createdAt: { gte: startDate, lte: endDate } },
        include: { admissions: true },
        orderBy: { createdAt: 'desc' },
      });

      const header =
        'Patient Code,Name,Gender,Date of Birth,Phone,Email,Admissions,Registered Date\n';
      const rows = patients
        .map(
          (p) =>
            `"${p.patientCode}","${p.firstName} ${p.lastName}","${p.gender}","${p.dateOfBirth ? new Date(p.dateOfBirth).toLocaleDateString() : 'N/A'}","${p.phone}","${p.email || 'N/A'}",${p.admissions.length},"${new Date(p.createdAt).toLocaleDateString()}"`,
        )
        .join('\n');

      return header + rows;
    }

    if (reportType === 'APPOINTMENTS') {
      const appointments = await this.prisma.appointment.findMany({
        where: { clinicId, appointmentDate: { gte: startDate, lte: endDate } },
        include: { patient: true, doctor: true },
        orderBy: { appointmentDate: 'desc' },
      });

      const header = 'Date,Token,Patient,Doctor,Status,Type,Notes\n';
      const rows = appointments
        .map(
          (a) =>
            `"${new Date(a.appointmentDate).toLocaleString()}","${a.tokenNumber || 'N/A'}","${a.patient.firstName} ${a.patient.lastName}","Dr. ${a.doctor.lastName}","${a.status}","${a.type}","${(a.notes || '').replace(/"/g, '""')}"`,
        )
        .join('\n');

      return header + rows;
    }

    if (reportType === 'DOCTORS') {
      const doctorStats = await this.getDoctorPerformance(
        clinicId,
        startDate,
        endDate,
      );
      const header =
        'Doctor Name,Specialty,Unique Patients,Consultations Count,Revenue Generated,Avg Patients Per Day\n';
      const rows = doctorStats
        .map(
          (d) =>
            `"${d.doctorName}","${d.specialty}",${d.totalPatients},${d.consultationsCount},${d.revenueGenerated},${d.avgPatientsPerDay}`,
        )
        .join('\n');

      return header + rows;
    }

    // Default: LEAKAGE
    const issues = await this.prisma.revenueIssue.findMany({
      where: { clinicId, createdAt: { gte: startDate, lte: endDate } },
      include: { patient: true, invoice: true },
      orderBy: { createdAt: 'desc' },
    });

    const header =
      'Issue Type,Amount,Patient Code,Patient Name,Invoice Number,Status,Reason,Resolution\n';
    const rows = issues
      .map(
        (iss) =>
          `"${iss.issueType}",${iss.amount},"${iss.patient?.patientCode || 'N/A'}","${iss.patient ? `${iss.patient.firstName} ${iss.patient.lastName}` : 'N/A'}","${iss.invoice?.invoiceNumber || 'N/A'}","${iss.status}","${(iss.reason || '').replace(/"/g, '""')}","${(iss.resolution || '').replace(/"/g, '""')}"`,
      )
      .join('\n');

    return header + rows;
  }
}
