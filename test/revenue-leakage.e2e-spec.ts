import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from './../src/app.module';

describe('Revenue Leakage Audit & Control Rules (e2e)', () => {
  let app: INestApplication;
  let adminToken: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();

    // Login Admin
    const adminLogin = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({
        email: 'clinicadmin@apexcare.org',
        password: 'password123',
      });
    adminToken = adminLogin.body.accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  it('should run full automated revenue audit scan and return detected leakage issues', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/revenue-control/audit/run')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ discountThresholdPercentage: 30 })
      .expect(201);

    expect(res.body.success).toBe(true);
    expect(res.body.scannedConsultations).toBeGreaterThanOrEqual(0);
    expect(res.body.scannedInvoices).toBeGreaterThanOrEqual(0);
  });

  it('should fetch categorized leakage issues list with filter', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/revenue-control/issues?status=OPEN')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(Array.isArray(res.body)).toBe(true);
  });

  it('should fetch financial summary with total potential revenue leakage amount', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/revenue-control/summary')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(res.body.potentialLeakage).toBeDefined();
    expect(res.body.expectedRevenue).toBeDefined();
    expect(res.body.billedRevenue).toBeDefined();
  });
});
