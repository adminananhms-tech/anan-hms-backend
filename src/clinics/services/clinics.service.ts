/**
 * File: clinics.service.ts
 *
 * Purpose:
 * Core business service for managing tenant clinics, platform overview metrics,
 * and provisioning new clinic instances alongside their initial Clinic Administrator.
 *
 * Why this file exists:
 * Enforces multi-tenant clinic lifecycle management and guarantees strict privilege boundaries:
 * only Super Administrators can create clinics and provision Clinic Administrators.
 *
 * Important:
 * - Super Admin privileges are strictly validated on all provisioning endpoints.
 * - Transactions are used when provisioning clinics and initial clinic admins to prevent orphans.
 *
 * Related features:
 * Multi-Tenancy, Super Admin Platform Console, Role Hierarchy, Onboarding.
 */
import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { UpdateClinicDto } from '@clinic-management/validation';
import { UserContext, UserRole } from '@clinic-management/types';
import * as bcrypt from 'bcrypt';

@Injectable()
export class ClinicsService {
  constructor(private prisma: PrismaService) {}

  /**
   * Function: findAll
   *
   * Why:
   * Provides Super Administrators with a platform-wide overview of all registered tenant clinics and operational metrics.
   *
   * Business rule:
   * - Super Administrators can view the cross-tenant clinic registry with full platform operational metrics.
   * - Regular staff and Clinic Admins can list the clinics to which their user account is assigned.
   *
   * Important / Constraints:
   * - Non-super-admins only receive clinics they are explicitly associated with via ClinicUser relations.
   *
   * Side effects / Dependencies:
   * Queries `clinics` table with aggregated counts for Super Admin, or filtered by user association.
   */
  async findAll(user: UserContext) {
    if (user.role === UserRole.SUPER_ADMIN) {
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

      return clinics.map((c) => {
        const slug = c.name
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '')
          .slice(0, 15);
        return {
          ...c,
          subdomain: slug || 'clinic',
          isActive: true,
          patientsCount: c._count.patients,
          appointmentsCount: c._count.appointments,
          invoicesCount: c._count.invoices,
          doctorsCount: c._count.doctorProfiles,
          usersCount: c._count.users,
        };
      });
    }

    // WHY: Non-super administrators should only retrieve clinics they belong to, enabling clinic switching if assigned to multiple.
    const clinics = await this.prisma.clinic.findMany({
      where: {
        users: { some: { userId: user.id } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return clinics.map((c) => ({
      ...c,
      patientsCount: 0,
      appointmentsCount: 0,
      invoicesCount: 0,
      doctorsCount: 0,
      usersCount: 0,
    }));
  }

  /**
   * Function: getPlatformSummary
   *
   * Why:
   * Computes aggregate platform health, tenant counts, active doctors, and gross revenue for the Super Admin overview.
   *
   * Business rule:
   * Restricted exclusively to Super Administrators.
   */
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

  /**
   * Function: createClinic
   *
   * Why:
   * Allows Super Administrators to provision a new tenant clinic workspace, optionally
   * creating and linking the primary Clinic Administrator account in one atomic transaction.
   *
   * Business rule:
   * - Strict Role Hierarchy: ONLY Super Administrators can create clinics and Clinic Administrators.
   * - Clinic Administrators cannot create new clinics or elevate users to Clinic Administrator.
   * - If admin credentials (adminEmail, adminPassword) are provided, provisions the CLINIC_ADMIN user atomically.
   *
   * Important / Constraints:
   * - Admin email must be globally unique across all users.
   * - Password must be securely hashed with bcrypt salt rounds = 10.
   * - Atomicity guaranteed via Prisma transaction.
   *
   * Side effects / Dependencies:
   * Writes to `clinics`, `users`, and `clinic_users`.
   */
  async createClinic(
    user: UserContext,
    data: {
      name: string;
      address?: string;
      phone?: string;
      email?: string;
      timezone?: string;
      adminFirstName?: string;
      adminLastName?: string;
      adminEmail?: string;
      adminPassword?: string;
    },
  ) {
    if (user.role !== UserRole.SUPER_ADMIN) {
      throw new ForbiddenException(
        'Access Denied: Only Super Administrators have authorization to provision Clinics and Clinic Administrators.',
      );
    }

    if (data.adminEmail) {
      const existingUser = await this.prisma.user.findUnique({
        where: { email: data.adminEmail },
      });
      if (existingUser) {
        throw new ConflictException(
          'A user with the specified administrator email already exists in the system.',
        );
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const clinic = await tx.clinic.create({
        data: {
          name: data.name,
          address: data.address,
          phone: data.phone,
          email: data.email,
          timezone: data.timezone || 'UTC',
          consultationSettings: { defaultDurationMinutes: 15 },
          invoiceSettings: { taxRate: 5, currency: 'INR' },
          prescriptionSettings: { printHeader: true },
        },
      });

      let adminUser = null;
      if (data.adminEmail && data.adminPassword) {
        const salt = await bcrypt.genSalt(10);
        const passwordHash = await bcrypt.hash(data.adminPassword, salt);
        adminUser = await tx.user.create({
          data: {
            email: data.adminEmail,
            passwordHash,
            firstName: data.adminFirstName || 'Clinic',
            lastName: data.adminLastName || 'Admin',
            isActive: true,
          },
        });

        await tx.clinicUser.create({
          data: {
            clinicId: clinic.id,
            userId: adminUser.id,
            role: 'CLINIC_ADMIN',
          },
        });
      }

      return {
        ...clinic,
        admin: adminUser
          ? {
              id: adminUser.id,
              email: adminUser.email,
              firstName: adminUser.firstName,
              lastName: adminUser.lastName,
              role: 'CLINIC_ADMIN',
            }
          : null,
      };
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
