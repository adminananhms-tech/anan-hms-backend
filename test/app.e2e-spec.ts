import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from './../src/app.module';

describe('Authentication & Access Control (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/health - Public access success', () => {
    return request(app.getHttpServer())
      .get('/api/health')
      .expect(200)
      .expect({ status: 'ok' });
  });

  it('GET /api/clinics/some-id - Protected access block (Unauthorized)', () => {
    return request(app.getHttpServer()).get('/api/clinics/some-id').expect(401);
  });

  it('POST /api/auth/register - Create clinic and admin user', async () => {
    const uniqueEmail = `admin-${Date.now()}@testclinic.com`;
    const response = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        clinicName: 'Test Medical Center',
        adminEmail: uniqueEmail,
        adminPassword: 'password123',
        firstName: 'John',
        lastName: 'Doe',
      })
      .expect(201);

    expect(response.body.accessToken).toBeDefined();
    expect(response.body.refreshToken).toBeDefined();
    expect(response.body.user.email).toBe(uniqueEmail);
    expect(response.body.clinic.name).toBe('Test Medical Center');
    expect(response.body.role).toBe('CLINIC_ADMIN');
  });

  it('POST /api/auth/login - Fail with invalid credentials', () => {
    return request(app.getHttpServer())
      .post('/api/auth/login')
      .send({
        email: 'nonexistent@testclinic.com',
        password: 'password123',
      })
      .expect(401);
  });
});
