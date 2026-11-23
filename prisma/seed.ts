/**
 * File: seed.ts
 *
 * Purpose:
 * Canonical database seed script for Anan HMS. Purges existing data and
 * provisions the sole administrative account: admin.anan.hms@gmail.com.
 *
 * Why this file exists:
 * Ensures idempotent and reproducible deployment database state containing only
 * the primary clinic and single master administrator requested by the system owner.
 *
 * Important:
 * - WARNING: Destructive operation. Wipes all data across all tables.
 * - Single admin credentials:
 *   - Email: admin.anan.hms@gmail.com
 *   - Password: R@msita123
 *   - Role: SUPER_ADMIN
 *
 * Related features:
 * - Authentication, Tenant Management, Role-Based Access Control.
 */

import { PrismaClient, Role } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

/**
 * Function: main
 *
 * Why:
 * Executes the database seed flow.
 *
 * Business rule:
 * Must provide exactly 1 active Clinic and 1 active User with SUPER_ADMIN privileges.
 *
 * Side effects / Dependencies:
 * Deletes all previous clinical, patient, telemetry, and user records.
 */
async function main() {
  console.log('🌱 Starting Anan HMS database seed (Single Admin)...');

  // WARNING: Purging all existing database records
  console.log('Purging existing records...');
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

  // 1. Create Primary Clinic
  console.log('Creating Apex Multispecialty Hospital clinic...');
  const clinic = await prisma.clinic.create({
    data: {
      name: 'Apex Multispecialty Hospital & Research Center',
      address: 'Plot 42, Healthcare Enclave, Sector 18, Gurugram',
      phone: '+91 98200 11223',
      email: 'contact@apexhealth.org',
      timezone: 'Asia/Kolkata',
      consultationSettings: { defaultDurationMinutes: 15 },
      invoiceSettings: { taxRate: 5, currency: 'INR' },
      prescriptionSettings: { printHeader: true },
    },
  });

  // 2. Hash Password ('R@msita123')
  const salt = await bcrypt.genSalt(10);
  const passwordHash = await bcrypt.hash('R@msita123', salt);

  // 3. Create Admin User
  console.log('Creating single admin user: admin.anan.hms@gmail.com...');
  const user = await prisma.user.create({
    data: {
      email: 'admin.anan.hms@gmail.com',
      passwordHash: passwordHash,
      firstName: 'Anan',
      lastName: 'Admin',
      phone: '+91-9876543210',
      isActive: true,
    },
  });

  // 4. Link User as SUPER_ADMIN
  console.log('Associating user to clinic as SUPER_ADMIN...');
  await prisma.clinicUser.create({
    data: {
      clinicId: clinic.id,
      userId: user.id,
      role: Role.SUPER_ADMIN,
    },
  });

  console.log('✅ Database seeded successfully with single administrator.');
}

main()
  .catch((e) => {
    console.error('❌ Error during database seeding:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
