import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { UpdateClinicDto } from '@clinic-management/validation';
import { UserContext, UserRole } from '@clinic-management/types';

@Injectable()
export class ClinicsService {
  constructor(private prisma: PrismaService) {}

  async findAll(user: UserContext) {
    if (user.role !== UserRole.SUPER_ADMIN) {
      throw new ForbiddenException('Super Admin privilege required.');
    }

    const clinics = await this.prisma.clinic.findMany({
      include: {
        _count: {
          select: {
            patients: true,
            appointments: true,
            invoices: true,
            doctorProfiles: true,
            users: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return clinics.map((c) => ({
      ...c,
      patientsCount: c._count.patients,
      appointmentsCount: c._count.appointments,
      invoicesCount: c._count.invoices,
      doctorsCount: c._count.doctorProfiles,
      usersCount: c._count.users,
    }));
  }

  async getPlatformSummary(user: UserContext) {
    if (user.role !== UserRole.SUPER_ADMIN) {
      throw new ForbiddenException('Super Admin privilege required.');
    }

    const [
      totalClinics,
      totalUsers,
      totalPatients,
      totalAppointments,
      totalDoctors,
      revenueResult,
    ] = await Promise.all([
      this.prisma.clinic.count(),
      this.prisma.user.count(),
      this.prisma.patient.count(),
      this.prisma.appointment.count(),
      this.prisma.clinicUser.count({ where: { role: 'DOCTOR' } }),
      this.prisma.payment.aggregate({
        _sum: { amount: true },
        where: { status: 'COMPLETED' },
      }),
    ]);

    return {
      totalClinics,
      activeClinics: totalClinics, // All seeded/registered active
      suspendedClinics: 0,
      totalUsers,
      totalDoctors,
      totalPatients,
      totalAppointments,
      totalPlatformRevenue: revenueResult._sum.amount || 0,
    };
  }

  async createClinic(user: UserContext, data: { name: string; address?: string; phone?: string; email?: string; timezone?: string }) {
    if (user.role !== UserRole.SUPER_ADMIN) {
      throw new ForbiddenException('Super Admin privilege required.');
    }

    return this.prisma.clinic.create({
      data: {
        name: data.name,
        address: data.address,
        phone: data.phone,
        email: data.email,
        timezone: data.timezone || 'UTC',
        consultationSettings: { defaultDurationMinutes: 15 },
        invoiceSettings: { taxRate: 5, currency: 'USD' },
        prescriptionSettings: { printHeader: true },
      },
    });
  }

  async findOne(id: string) {
    const clinic = await this.prisma.clinic.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            patients: true,
            appointments: true,
            invoices: true,
            doctorProfiles: true,
            users: true,
          },
        },
      },
    });
    if (!clinic) {
      throw new NotFoundException('Clinic not found.');
    }
    return clinic;
  }

  async update(id: string, user: UserContext, data: UpdateClinicDto) {
    if (user.role !== UserRole.SUPER_ADMIN && user.clinicId !== id) {
      throw new ForbiddenException(
        'You do not have access to manage this clinic.',
      );
    }
    return this.prisma.clinic.update({
      where: { id },
      data: {
        name: data.name,
        logoUrl: data.logoUrl,
        address: data.address,
        phone: data.phone,
        email: data.email,
        workingHours: data.workingHours,
        holidays: data.holidays,
        timezone: data.timezone,
        consultationSettings: data.consultationSettings,
        invoiceSettings: data.invoiceSettings,
        prescriptionSettings: data.prescriptionSettings,
      },
    });
  }
}
