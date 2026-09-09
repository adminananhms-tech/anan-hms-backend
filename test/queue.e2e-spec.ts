import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from './../src/app.module';

describe('Queue & Check-In System (e2e)', () => {
  let app: INestApplication;
  let adminToken: string;
  let doctorId: string;
  let patientId: string;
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
        clinicName: 'Health Station Queue Clinic',
        adminEmail: `owner-${emailSuffix}@clinicspace.com`,
        adminPassword: 'password123',
        firstName: 'Nancy',
        lastName: 'Drew',
      })
      .expect(201);

    adminToken = regRes.body.accessToken;

    // 2. Create a practitioner
    const docRes = await request(app.getHttpServer())
      .post('/api/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        email: `doc-${emailSuffix}@clinicspace.com`,
        password: 'password123',
        firstName: 'Alice',
        lastName: 'Smith',
        role: 'DOCTOR',
      })
      .expect(201);

    doctorId = docRes.body.id;

    // Define schedule profile
    await request(app.getHttpServer())
      .put(`/api/users/${doctorId}/doctor-profile`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        specialization: 'Family Medicine',
        registrationNumber: 'Reg-0099',
        consultationFee: 80,
        availability: [{ dayOfWeek: 2, startTime: '09:00', endTime: '17:00' }],
      })
      .expect(200);

    // 3. Register patient
    const patientRes = await request(app.getHttpServer())
      .post('/api/patients')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        firstName: 'Sam',
        lastName: 'Winchester',
        phone: '+91 99009 90099',
        dateOfBirth: '1983-05-02',
        gender: 'Male',
      })
      .expect(201);

    patientId = patientRes.body.id;

    // 4. Pre-book an appointment (e.g. for Tuesday 2026-09-02)
    const apptRes = await request(app.getHttpServer())
      .post('/api/appointments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        patientId,
        doctorId,
        appointmentDate: '2026-09-01T10:00:00.000Z',
        type: 'NEW_PATIENT',
        duration: 15,
      })
      .expect(201);

    appointmentId = apptRes.body.id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('POST /api/appointments/:id/check-in - Transition to CHECKED_IN and generate token', async () => {
    const response = await request(app.getHttpServer())
      .post(`/api/appointments/${appointmentId}/check-in`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(201);

    expect(response.body.status).toBe('CHECKED_IN');
    expect(response.body.queueStatus).toBe('WAITING');
    expect(response.body.tokenNumber).toBe('T-1');
  });

  it('PATCH /api/appointments/:id/queue - Advance status to CALLED and set calledTime', async () => {
    const response = await request(app.getHttpServer())
      .patch(`/api/appointments/${appointmentId}/queue`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ queueStatus: 'CALLED' })
      .expect(200);

    expect(response.body.queueStatus).toBe('CALLED');
    expect(response.body.calledTime).toBeDefined();
  });

  it('POST /api/appointments/walk-in - Register walk-in on the spot and generate next token', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/appointments/walk-in')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        patientId,
        doctorId,
        notes: 'Sore throat checkup walk-in',
      })
      .expect(201);

    expect(response.body.status).toBe('CHECKED_IN');
    expect(response.body.type).toBe('WALK_IN');
    expect(response.body.queueStatus).toBe('WAITING');
    expect(response.body.tokenNumber).toBe('T-2'); // Token incremented successfully!
  });
});
