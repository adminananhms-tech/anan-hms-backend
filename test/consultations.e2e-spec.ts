import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from './../src/app.module';

describe('Clinical Consultations & Medical Charts (e2e)', () => {
  let app: INestApplication;
  let adminToken: string;
  let doctorToken: string;
  let doctorId: string;
  let patientId: string;
  let consultationId: string;
  let appointmentId: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();

    // 1. Register clinic and admin
    const emailSuffix = `${Date.now()}-${Math.floor(Math.random() * 1000000)}`;
    const regRes = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        clinicName: 'Wellness EHR Center',
        adminEmail: `owner-${emailSuffix}@clinicspace.com`,
        adminPassword: 'password123',
        firstName: 'Nancy',
        lastName: 'Drew',
      })
      .expect(201);

    adminToken = regRes.body.accessToken;

    // 2. Invite & Create a doctor user
    const inviteRes = await request(app.getHttpServer())
      .post('/api/users/invite')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        email: `doc-${emailSuffix}@clinicspace.com`,
        role: 'DOCTOR',
      })
      .expect(201);

    const docToken = inviteRes.body.token;

    const acceptRes = await request(app.getHttpServer())
      .post('/api/auth/accept-invite')
      .send({
        token: docToken,
        password: 'password123',
        firstName: 'Gregory',
        lastName: 'House',
      })
      .expect(200);

    doctorToken = acceptRes.body.accessToken;
    doctorId = acceptRes.body.user.id;

    // Doctor profile Availability
    await request(app.getHttpServer())
      .put(`/api/users/${doctorId}/doctor-profile`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        specialization: 'Diagnostic Medicine',
        registrationNumber: 'Reg-EHR-77',
        consultationFee: 300,
        availability: [{ dayOfWeek: 2, startTime: '09:00', endTime: '17:00' }],
      })
      .expect(200);

    // 3. Create Patient
    const patientRes = await request(app.getHttpServer())
      .post('/api/patients')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        firstName: 'John',
        lastName: 'Watson',
        phone: '+44 7911 123456',
        dateOfBirth: '1971-12-10',
        gender: 'Male',
      })
      .expect(201);

    patientId = patientRes.body.id;

    // 4. Pre-book appointment
    const apptRes = await request(app.getHttpServer())
      .post('/api/appointments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        patientId,
        doctorId,
        appointmentDate: '2026-09-01T11:00:00.000Z',
        type: 'NEW_PATIENT',
        duration: 15,
      })
      .expect(201);

    appointmentId = apptRes.body.id;

    // 5. Check in to queue
    await request(app.getHttpServer())
      .post(`/api/appointments/${appointmentId}/check-in`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(201);
  });

  afterAll(async () => {
    await app.close();
  });

  it('POST /api/consultations - Should fail if started by non-doctor', async () => {
    await request(app.getHttpServer())
      .post('/api/consultations')
      .set('Authorization', `Bearer ${adminToken}`) // Admin is not doctor
      .send({
        patientId,
        appointmentId,
      })
      .expect(403);
  });

  it('POST /api/consultations - Should start successfully when called by doctor', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/consultations')
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({
        patientId,
        appointmentId,
      })
      .expect(201);

    expect(response.body.id).toBeDefined();
    expect(response.body.status).toBe('IN_PROGRESS');
    expect(response.body.patientId).toBe(patientId);
    expect(response.body.doctorId).toBe(doctorId);
    expect(response.body.appointmentId).toBe(appointmentId);

    consultationId = response.body.id;
  });

  it('PATCH /api/consultations/:id - Update EHR symptoms, vitals, diagnosis, and prescription', async () => {
    const response = await request(app.getHttpServer())
      .patch(`/api/consultations/${consultationId}`)
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({
        chiefComplaint: 'Chronic leg pain',
        symptoms: 'Numbness, stiffness',
        vitals: { temperature: '37.1', bp: '130/85', pulse: '76', spo2: '99' },
        diagnosis: { primary: 'Sciatica (M54.3)', secondary: [] },
        prescription: [
          {
            medicineName: 'Ibuprofen',
            dosage: '400mg',
            frequency: '1-0-1',
            duration: '5 Days',
          },
        ],
      })
      .expect(200);

    expect(response.body.chiefComplaint).toBe('Chronic leg pain');
    expect(response.body.vitals.temperature).toBe('37.1');
    expect(response.body.diagnosis.primary).toBe('Sciatica (M54.3)');
    expect(response.body.prescription[0].medicineName).toBe('Ibuprofen');
  });

  it('POST /api/consultations/:id/complete - Finalize chart and update appointment status', async () => {
    const response = await request(app.getHttpServer())
      .post(`/api/consultations/${consultationId}/complete`)
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({})
      .expect(201);

    expect(response.body.status).toBe('COMPLETED');

    // Confirm that the appointment status transitioned to completed as well
    const apptCheck = await request(app.getHttpServer())
      .get(`/api/appointments/${appointmentId}`)
      .set('Authorization', `Bearer ${doctorToken}`)
      .expect(200);

    expect(apptCheck.body.queueStatus).toBe('COMPLETED');
    expect(apptCheck.body.status).toBe('COMPLETED');
  });
});
