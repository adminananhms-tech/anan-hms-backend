import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from './../src/app.module';

describe('Security Access & Hardening Testing (e2e)', () => {
  let app: INestApplication;
  let clinicAdminToken: string;
  let doctorToken: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();

    // Login Clinic Admin
    const adminLogin = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({
        email: 'clinicadmin@apexcare.org',
        password: 'password123',
      });
    clinicAdminToken = adminLogin.body.accessToken;

    // Login Doctor
    const doctorLogin = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({
        email: 'dr.robert.chen@apexcare.org',
        password: 'password123',
      });
    doctorToken = doctorLogin.body.accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  describe('Authentication & Token Security', () => {
    it('should reject unauthenticated request with 401', async () => {
      await request(app.getHttpServer())
        .get('/api/patients')
        .expect(401);
    });

    it('should reject request with invalid / forged JWT signature with 401', async () => {
      await request(app.getHttpServer())
        .get('/api/patients')
        .set('Authorization', 'Bearer forged.token.signature123')
        .expect(401);
    });
  });

  describe('RBAC & Permission Enforcement', () => {
    it('should allow CLINIC_ADMIN to access revenue control audit endpoints', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/revenue-control/summary')
        .set('Authorization', `Bearer ${clinicAdminToken}`)
        .expect(200);

      expect(res.body).toBeDefined();
    });

    it('should block DOCTOR from accessing revenue control audit endpoints (403 Forbidden)', async () => {
      await request(app.getHttpServer())
        .get('/api/revenue-control/summary')
        .set('Authorization', `Bearer ${doctorToken}`)
        .expect(403);
    });
  });

  describe('Multi-Tenant Isolation', () => {
    it('should block access when user attempts to access a foreign clinic route', async () => {
      await request(app.getHttpServer())
        .get('/api/clinics/foreign-unauthorized-clinic-id')
        .set('Authorization', `Bearer ${clinicAdminToken}`)
        .expect(403);
    });
  });
});
