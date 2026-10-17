/**
 * File: reset-single-admin.ts
 *
 * Purpose:
 * Performs an automated administrative database truncate, purging all existing mock, test,
 * or operational records across all models, and provisions a single pristine administrator
 * account for Anan HMS.
 *
 * Why this file exists:
 * The user explicitly requested to wipe all data clean and maintain exactly one super administrator
 * account with email: admin.anan.hms@gmail.com and password: R@msita123.
 *
 * Important:
 * - WARNING: Destructive operation. All patient files, admissions, invoices, audits, and
 *   clinic records are deleted before re-provisioning the single admin.
 * - Enforces bcrypt hashing (salt rounds: 10) for credential security.
 *
 * Related features:
 * - Authentication, Tenant Management, Role-Based Access Control.
 */

import { PrismaClient, Role } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

/**
 * Function: truncateAndSeedSingleAdmin
 *
 * Why:
 * Executes the atomic wipe and provisions the sole Anan HMS administrator.
 *
 * Business rule:
 * Must leave the database with exactly 1 active Clinic and 1 active User with SUPER_ADMIN privileges.
 *
 * Important / Constraints:
 * - Must delete child tables before parents to satisfy foreign key constraints.
 * - Password for admin.anan.hms@gmail.com must match 'R@msita123' with valid bcrypt hash.
 */
async function truncateAndSeedSingleAdmin() {
  console.log('🚀 Initiating database purge and single administrator provisioning...');

  // WARNING: Destructive purge of all existing database records across all tables.
  console.log('🗑️  Deleting all existing clinical records, telemetry, and user profiles...');
  await prisma.auditLog.deleteMany({});
  await prisma.notification.deleteMany({});
  await prisma.revenueIssue.deleteMany({});
  await prisma.dischargeSummary.deleteMany({});
  await prisma.ipdDailyLog.deleteMany({});
  await prisma.admission.deleteMany({});
  await prisma.bed.deleteMany({});
  await prisma.room.deleteMany({});
  await prisma.labOrder.deleteMany({});
  await prisma.labTest.deleteMany({});
  await prisma.payment.deleteMany({});
  await prisma.invoice.deleteMany({});
  await prisma.followUp.deleteMany({});
  await prisma.consultation.deleteMany({});
  await prisma.appointment.deleteMany({});
  await prisma.patientDocument.deleteMany({});
  await prisma.patient.deleteMany({});
  await prisma.userInvitation.deleteMany({});
  await prisma.staffProfile.deleteMany({});
  await prisma.doctorProfile.deleteMany({});
  await prisma.refreshToken.deleteMany({});
  await prisma.passwordResetToken.deleteMany({});
  await prisma.clinicRolePermission.deleteMany({});
  await prisma.clinicUser.deleteMany({});
  await prisma.user.deleteMany({});
  await prisma.clinic.deleteMany({});

  console.log('✨ All previous records successfully truncated.');

  // 1. Create Primary Workspace / Clinic
  console.log('🏥 Creating single primary clinic instance: Anan HMS...');
  const clinic = await prisma.clinic.create({
    data: {
      name: 'Anan Health Medical Center',
      address: '108 Healthcare Blvd, Medical District',
      phone: '+91-8828056288',
      email: 'admin.anan.hms@gmail.com',
      timezone: 'UTC',
      consultationSettings: { defaultDurationMinutes: 15 },
      invoiceSettings: { taxRate: 5, currency: 'USD' },
      prescriptionSettings: { printHeader: true },
    },
  });

  // 2. Hash Password for Administrator
  const salt = await bcrypt.genSalt(10);
  const passwordHash = await bcrypt.hash('R@msita123', salt);

  // 3. Create Sole Admin User
  console.log('👤 Creating administrator account: admin.anan.hms@gmail.com...');
  const user = await prisma.user.create({
    data: {
      email: 'admin.anan.hms@gmail.com',
      passwordHash: passwordHash,
      firstName: 'Anan',
      lastName: 'Admin',
      phone: '+91-8828056288',
      isActive: true,
    },
  });

  // 4. Link User to Clinic as SUPER_ADMIN
  console.log('🔐 Linking user to clinic with SUPER_ADMIN privileges...');
  await prisma.clinicUser.create({
    data: {
      clinicId: clinic.id,
      userId: user.id,
      role: Role.SUPER_ADMIN,
    },
  });

  console.log('✅ Operation complete! Single admin is live:');
  console.log('   Clinic ID:    ', clinic.id);
  console.log('   Clinic Name:  ', clinic.name);
  console.log('   Admin Email:  ', user.email);
  console.log('   Admin Role:   ', Role.SUPER_ADMIN);
}

truncateAndSeedSingleAdmin()
  .catch((e) => {
    console.error('❌ Error during database purge and seed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
