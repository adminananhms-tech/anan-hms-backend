import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from './../src/app.module';
import { JwtService } from '@nestjs/jwt';

describe('Security Access & Hardening Testing (e2e)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let clinicAdminToken: string;
  let adminUserId: string;
  let testClinicId: string;
  let doctorToken: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
    jwtService = app.get(JwtService);

    // 1. Dynamically register a test clinic & admin
    const timestamp = Date.now();
    const adminEmail = `sec-admin-${timestamp}@testclinic.com`;
    const regRes = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        clinicName: `Security Test Clinic ${timestamp}`,
        adminEmail,
        adminPassword: 'Password123!',
        firstName: 'Security',
        lastName: 'Admin',
      });
    clinicAdminToken = regRes.body.accessToken;
    adminUserId = regRes.body.user.id;
    testClinicId = regRes.body.clinic.id;

    // 2. Invite & register doctor
    const docEmail = `sec-doc-${timestamp}@testclinic.com`;
    const inviteRes = await request(app.getHttpServer())
      .post('/api/users/invite')
      .set('Authorization', `Bearer ${clinicAdminToken}`)
      .send({
        email: docEmail,
        role: 'DOCTOR',
        clinicId: testClinicId,
      });

    const inviteToken = inviteRes.body.token;
    const acceptRes = await request(app.getHttpServer())
      .post('/api/auth/accept-invite')
      .send({
        token: inviteToken,
        password: 'Password123!',
        firstName: 'Sec',
        lastName: 'Doctor',
      });
    doctorToken = acceptRes.body.accessToken;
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

    it('should reject request with expired JWT token with 403 Forbidden', async () => {
      // Generate a token that expired 10 seconds ago
      const expiredToken = jwtService.sign(
        {
          sub: adminUserId,
          email: 'test@example.com',
          clinicId: testClinicId,
          role: 'CLINIC_ADMIN',
        },
        { expiresIn: '-10s' },
      );

      const res = await request(app.getHttpServer())
        .get('/api/patients')
        .set('Authorization', `Bearer ${expiredToken}`)
        .expect(403);

      expect(res.body.message).toContain('expired');
    });

    it('should reject request with 403 Forbidden when password has changed', async () => {
      // 1. Create a user specifically for password change verification
      const testEmail = `pwchange-${Date.now()}@testclinic.com`;
      const userRes = await request(app.getHttpServer())
        .post('/api/auth/register')
        .send({
          clinicName: `PwChange Clinic ${Date.now()}`,
          adminEmail: testEmail,
          adminPassword: 'OldPassword123!',
          firstName: 'Pw',
          lastName: 'Tester',
        });
      const oldToken = userRes.body.accessToken;

      // 2. Change password using active session
      await request(app.getHttpServer())
        .post('/api/auth/change-password')
        .set('Authorization', `Bearer ${oldToken}`)
        .send({
          oldPassword: 'OldPassword123!',
          newPassword: 'NewPassword123!',
        })
        .expect(200);

      // 3. Attempting to use old token must fail with 403 Forbidden
      const res = await request(app.getHttpServer())
        .get('/api/patients')
        .set('Authorization', `Bearer ${oldToken}`)
        .expect(403);

      expect(res.body.message).toContain('Password has expired or was changed');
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

