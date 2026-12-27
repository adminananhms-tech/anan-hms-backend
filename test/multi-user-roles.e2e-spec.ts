/**
 * File: test/multi-user-roles.e2e-spec.ts
 *
 * Purpose:
 * Comprehensive end-to-end integration test exercising the live NestJS + Prisma stack
 * across all core clinical and administrative user roles (SUPER_ADMIN, CLINIC_ADMIN,
 * DOCTOR, RECEPTIONIST, LAB_STAFF) with strict RBAC and automatic test-data cleanup.
 *
 * Why this file exists:
 * Verifies that every user role can authenticate, perform their permitted clinical workflows,
 * and is properly blocked (403) from unauthorized actions, without leaving residual test records
 * in the database.
 *
 * Important:
 * - Self-cleans all created clinic, user, patient, appointment, and consultation records in afterAll().
 */
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';

describe('Multi-User End-to-End Clinical & RBAC Suite (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  let superAdminToken: string;
  let clinicId: string;

  let clinicAdminToken: string;
  let doctorToken: string;
  let doctorId: string;
  let receptionistToken: string;
  let labStaffToken: string;

  let patientId: string;
  let appointmentId: string;
  let consultationId: string;

  const createdUserIds: string[] = [];
  const runTag = Date.now();

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: false,
      }),
    );
    await app.init();

    prisma = app.get(PrismaService);
  }, 30000);

  afterAll(async () => {
    try {
      if (clinicId) {
        await prisma.consultation.deleteMany({ where: { clinicId } });
        await prisma.appointment.deleteMany({ where: { clinicId } });
        await prisma.patient.deleteMany({ where: { clinicId } });
        await prisma.clinicRolePermission.deleteMany({ where: { clinicId } });
        await prisma.clinicUser.deleteMany({ where: { clinicId } });
        await prisma.clinic.deleteMany({ where: { id: clinicId } });
      }
      if (createdUserIds.length > 0) {
        await prisma.refreshToken.deleteMany({
          where: { userId: { in: createdUserIds } },
        });
        await prisma.doctorProfile.deleteMany({
          where: { userId: { in: createdUserIds } },
        });
        await prisma.staffProfile.deleteMany({
          where: { userId: { in: createdUserIds } },
        });
        await prisma.user.deleteMany({
          where: { id: { in: createdUserIds } },
        });
      }
    } finally {
      await app.close();
    }
  }, 30000);

  it('1. Public /api/health returns ok with connected database', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/health')
      .expect(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.db).toBe('connected');
  });

  it('2. Public /api/auth/register is blocked (403 Forbidden)', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        clinicName: 'Unauthorized Clinic',
        adminEmail: `blocked-${runTag}@test.com`,
        adminPassword: 'Password123!',
        firstName: 'Test',
        lastName: 'User',
      })
      .expect(403);
  });

  it('3. SUPER_ADMIN logs in and provisions an isolated test clinic + CLINIC_ADMIN', async () => {
    const loginRes = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({
        email: 'admin.anan.hms@gmail.com',
        password: 'R@msita123',
      })
      .expect(200);

    superAdminToken = loginRes.body.accessToken;
    expect(superAdminToken).toBeDefined();
    expect(loginRes.body.role).toBe('SUPER_ADMIN');

    const adminEmail = `e2e-cadmin-${runTag}@testclinic.org`;
    const clinicRes = await request(app.getHttpServer())
      .post('/api/clinics')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: `E2E Test Clinic ${runTag}`,
        email: `contact-${runTag}@testclinic.org`,
        phone: '+91 98000 00001',
        address: 'E2E Test Address',
        adminFirstName: 'Test',
        adminLastName: 'ClinicAdmin',
        adminEmail,
        adminPassword: 'Password123!',
      })
      .expect(201);

    clinicId = clinicRes.body.clinic?.id || clinicRes.body.id;
    expect(clinicId).toBeDefined();

    const adminLogin = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: adminEmail, password: 'Password123!' })
      .expect(200);

    clinicAdminToken = adminLogin.body.accessToken;
    createdUserIds.push(adminLogin.body.user.id);
    expect(adminLogin.body.role).toBe('CLINIC_ADMIN');
  });

  it('4. CLINIC_ADMIN provisions DOCTOR, RECEPTIONIST, and LAB_STAFF users', async () => {
    const docEmail = `e2e-doc-${runTag}@testclinic.org`;
    const recEmail = `e2e-rec-${runTag}@testclinic.org`;
    const labEmail = `e2e-lab-${runTag}@testclinic.org`;

    const docRes = await request(app.getHttpServer())
      .post('/api/users')
      .set('Authorization', `Bearer ${clinicAdminToken}`)
      .send({
        clinicId,
        firstName: 'E2E',
        lastName: 'Doctor',
        email: docEmail,
        password: 'Password123!',
        role: 'DOCTOR',
        specialization: 'General Medicine',
        consultationFee: 500,
      })
      .expect(201);
    doctorId = docRes.body.id;
    createdUserIds.push(doctorId);

    // Ensure the test doctor has active clinic availability across all weekdays
    await prisma.doctorProfile.update({
      where: { userId: doctorId },
      data: {
        availability: [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
          dayOfWeek,
          startTime: '09:00',
          endTime: '17:00',
          slotDurationMinutes: 15,
        })),
      },
    });

    const recRes = await request(app.getHttpServer())
      .post('/api/users')
      .set('Authorization', `Bearer ${clinicAdminToken}`)
      .send({
        clinicId,
        firstName: 'E2E',
        lastName: 'Receptionist',
        email: recEmail,
        password: 'Password123!',
        role: 'RECEPTIONIST',
        department: 'Front Desk',
        jobTitle: 'Receptionist',
      })
      .expect(201);
    createdUserIds.push(recRes.body.id);

    const labRes = await request(app.getHttpServer())
      .post('/api/users')
      .set('Authorization', `Bearer ${clinicAdminToken}`)
      .send({
        clinicId,
        firstName: 'E2E',
        lastName: 'LabTech',
        email: labEmail,
        password: 'Password123!',
        role: 'LAB_STAFF',
        department: 'Diagnostics',
        jobTitle: 'Lab Technician',
      })
      .expect(201);
    createdUserIds.push(labRes.body.id);

    const docLogin = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: docEmail, password: 'Password123!' })
      .expect(200);
    doctorToken = docLogin.body.accessToken;
    expect(docLogin.body.role).toBe('DOCTOR');

    const recLogin = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: recEmail, password: 'Password123!' })
      .expect(200);
    receptionistToken = recLogin.body.accessToken;
    expect(recLogin.body.role).toBe('RECEPTIONIST');

    const labLogin = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: labEmail, password: 'Password123!' })
      .expect(200);
    labStaffToken = labLogin.body.accessToken;
    expect(labLogin.body.role).toBe('LAB_STAFF');
  });

  it('5. RECEPTIONIST registers patient, books appointment, and checks in', async () => {
    const patRes = await request(app.getHttpServer())
      .post('/api/patients')
      .set('Authorization', `Bearer ${receptionistToken}`)
      .send({
        firstName: 'E2E',
        lastName: 'Patient',
        dateOfBirth: '1992-05-15',
        gender: 'MALE',
        phone: `99${String(runTag).slice(-8)}`,
        email: `e2e-pat-${runTag}@test.com`,
      })
      .expect(201);

    patientId = patRes.body.id;
    expect(patientId).toBeDefined();

    const tomorrow = new Date(Date.now() + 86400000);
    const dateStr = tomorrow.toISOString().split('T')[0];

    const availRes = await request(app.getHttpServer())
      .get(
        `/api/appointments/availability?doctorId=${doctorId}&date=${dateStr}`,
      )
      .set('Authorization', `Bearer ${receptionistToken}`)
      .expect(200);

    const availableSlot = Array.isArray(availRes.body)
      ? availRes.body.find(
          (s: { available: boolean; time: string }) => s.available,
        )
      : null;
    const timeSlot = availableSlot ? availableSlot.time : '10:00';
    const apptDate = `${dateStr}T${timeSlot}:00.000Z`;

    const apptRes = await request(app.getHttpServer())
      .post('/api/appointments')
      .set('Authorization', `Bearer ${receptionistToken}`)
      .send({
        patientId,
        doctorId,
        appointmentDate: apptDate,
        type: 'IN_PERSON',
        duration: 15,
        reason: 'Routine checkup',
      })
      .expect(201);

    appointmentId = apptRes.body.id;
    expect(appointmentId).toBeDefined();

    await request(app.getHttpServer())
      .post(`/api/appointments/${appointmentId}/check-in`)
      .set('Authorization', `Bearer ${receptionistToken}`)
      .expect(201);
  });

  it('6. DOCTOR creates consultation for the checked-in patient', async () => {
    const consultRes = await request(app.getHttpServer())
      .post('/api/consultations')
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({
        patientId,
        appointmentId,
        chiefComplaint: 'Mild fever and fatigue',
        diagnosis: 'Viral upper respiratory infection',
        notes: 'Rest and hydration advised',
        vitals: { temperature: 99.4, bloodPressure: '120/80' },
        medications: [
          {
            name: 'Paracetamol 500mg',
            dosage: '1 tab',
            frequency: 'BD',
            duration: '3 days',
          },
        ],
      })
      .expect(201);

    consultationId = consultRes.body.id;
    expect(consultationId).toBeDefined();
  });

  it('7. LAB_STAFF can view lab orders, and RBAC blocks unauthorized cross-role actions', async () => {
    // LAB_STAFF permitted to list lab orders
    await request(app.getHttpServer())
      .get('/api/labs/orders')
      .set('Authorization', `Bearer ${labStaffToken}`)
      .expect(200);

    // Non-SUPER_ADMIN roles cannot create clinics (403 Forbidden)
    await request(app.getHttpServer())
      .post('/api/clinics')
      .set('Authorization', `Bearer ${clinicAdminToken}`)
      .send({ name: 'Unauthorized Clinic' })
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/clinics')
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({ name: 'Unauthorized Clinic' })
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/clinics')
      .set('Authorization', `Bearer ${receptionistToken}`)
      .send({ name: 'Unauthorized Clinic' })
      .expect(403);

    // LAB_STAFF cannot create clinical consultations (403 Forbidden)
    await request(app.getHttpServer())
      .post('/api/consultations')
      .set('Authorization', `Bearer ${labStaffToken}`)
      .send({
        patientId,
        chiefComplaint: 'Unauthorized',
      })
      .expect(403);
  });
});
