import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from './../src/app.module';

describe('Appointments & Schedules (e2e)', () => {
  let app: INestApplication;
  let adminToken: string;
  let doctorId: string;
  let patientId: string;
  let appointmentId: string;
  let testDate: string;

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
        clinicName: 'Apex Health Center',
        adminEmail: `owner-${emailSuffix}@clinicspace.com`,
        adminPassword: 'password123',
        firstName: 'John',
        lastName: 'Doe',
      })
      .expect(201);

    adminToken = regRes.body.accessToken;

    // Create a user with DOCTOR role
    const docRes = await request(app.getHttpServer())
      .post('/api/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        email: `doctor-${emailSuffix}@clinicspace.com`,
        password: 'password123',
        firstName: 'Robert',
        lastName: 'Chen',
        role: 'DOCTOR',
      })
      .expect(201);

    doctorId = docRes.body.id;

    // 2. Set doctor availability schedule (Tuesday = 2)
    testDate = '2026-09-01'; // A Tuesday
    await request(app.getHttpServer())
      .put(`/api/users/${doctorId}/doctor-profile`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        specialization: 'General Practice',
        registrationNumber: 'Reg-901243',
        consultationFee: 150,
        availability: [{ dayOfWeek: 2, startTime: '10:00', endTime: '12:00' }],
        breaks: [{ startTime: '11:00', endTime: '11:30' }],
        leaves: ['2026-09-08'],
      })
      .expect(200);

    // 3. Register patient
    const patientRes = await request(app.getHttpServer())
      .post('/api/patients')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        firstName: 'Aarav',
        lastName: 'Mehta',
        phone: '+91 98765 43210',
        dateOfBirth: '1995-05-18',
        gender: 'Male',
      })
      .expect(201);

    patientId = patientRes.body.id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/appointments/availability - Generate slots and filter breaks correctly', async () => {
    const response = await request(app.getHttpServer())
      .get(
        `/api/appointments/availability?doctorId=${doctorId}&date=${testDate}`,
      )
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(response.body).toBeInstanceOf(Array);

    // Check 10:00 is available
    const slot10 = response.body.find((s: any) => s.time === '10:00');
    expect(slot10).toBeDefined();
    expect(slot10.available).toBe(true);

    // Check 11:00 (during break) is blocked
    const slot11 = response.body.find((s: any) => s.time === '11:00');
    expect(slot11).toBeDefined();
    expect(slot11.available).toBe(false);
  });

  it('GET /api/appointments/availability - Block all slots on leaves', async () => {
    const response = await request(app.getHttpServer())
      .get(
        `/api/appointments/availability?doctorId=${doctorId}&date=2026-09-08`,
      )
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(response.body).toBeInstanceOf(Array);
    expect(response.body.length).toBe(0); // All slots blocked
  });

  it('POST /api/appointments - Successfully book an available slot', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/appointments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        patientId,
        doctorId,
        appointmentDate: `${testDate}T10:00:00.000Z`,
        type: 'NEW_PATIENT',
        duration: 15,
        notes: 'Initial checkup consultation',
      })
      .expect(201);

    expect(response.body.id).toBeDefined();
    expect(response.body.status).toBe('PENDING');
    appointmentId = response.body.id;
  });

  it('POST /api/appointments - Prevent double booking conflict', async () => {
    await request(app.getHttpServer())
      .post('/api/appointments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        patientId,
        doctorId,
        appointmentDate: `${testDate}T10:00:00.000Z`,
        type: 'FOLLOW_UP',
        duration: 15,
      })
      .expect(409); // ConflictException
  });

  it('PATCH /api/appointments/:id - Confirm booking and transition lifecycle status', async () => {
    const response = await request(app.getHttpServer())
      .patch(`/api/appointments/${appointmentId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        status: 'CONFIRMED',
      })
      .expect(200);

    expect(response.body.status).toBe('CONFIRMED');
  });
});
