import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from './../src/app.module';

describe('User & Clinic Management (e2e)', () => {
  let app: INestApplication;
  let adminToken: string;
  let invitedUserToken: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();

    // Register a clinic to obtain active clinicId and adminToken
    const uniqueEmail = `owner-${Date.now()}-${Math.floor(Math.random() * 1000000)}@clinicspace.com`;
    const regRes = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        clinicName: 'Apex Health Center',
        adminEmail: uniqueEmail,
        adminPassword: 'password123',
        firstName: 'John',
        lastName: 'Doe',
      })
      .expect(201);

    adminToken = regRes.body.accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/users - Block unauthorized access', () => {
    return request(app.getHttpServer()).get('/api/users').expect(401);
  });

  it('GET /api/users - Success for authenticated members', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(response.body).toBeInstanceOf(Array);
    expect(response.body.length).toBeGreaterThan(0);
    expect(response.body[0].email).toBeDefined();
  });

  it('POST /api/users/invite - Generate unique invite token', async () => {
    const uniqueEmail = `invited-${Date.now()}@clinicspace.com`;
    const response = await request(app.getHttpServer())
      .post('/api/users/invite')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        email: uniqueEmail,
        role: 'DOCTOR',
      })
      .expect(201);

    expect(response.body.success).toBe(true);
    expect(response.body.token).toBeDefined();
    expect(response.body.email).toBe(uniqueEmail);
    invitedUserToken = response.body.token;
  });

  it('POST /api/auth/accept-invite - Create user and link profile via token', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/auth/accept-invite')
      .send({
        token: invitedUserToken,
        password: 'password123',
        firstName: 'Robert',
        lastName: 'Chen',
      })
      .expect(200);

    expect(response.body.accessToken).toBeDefined();
    expect(response.body.user.firstName).toBe('Robert');
    expect(response.body.role).toBe('DOCTOR');
  });

  it('PUT /api/users/:userId/doctor-profile - Block access to non-admin and non-self', async () => {
    const uniqueEmail = `other-${Date.now()}@clinicspace.com`;
    const response = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        clinicName: 'Other Clinic',
        adminEmail: uniqueEmail,
        adminPassword: 'password123',
        firstName: 'Other',
        lastName: 'User',
      })
      .expect(201);

    const otherToken = response.body.accessToken;

    // Try to update apex clinic doctors profile using other clinic token
    await request(app.getHttpServer())
      .put(`/api/users/some-random-id/doctor-profile`)
      .set('Authorization', `Bearer ${otherToken}`)
      .send({
        specialization: 'Pediatrics',
        registrationNumber: 'Reg-123456',
        consultationFee: 150,
        availability: [],
      })
      .expect(403);
  });
});
