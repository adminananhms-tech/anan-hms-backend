import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from './../src/app.module';

describe('Patient Management (e2e)', () => {
  let app: INestApplication;
  let adminToken: string;
  let patientId: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();

    // Register a clinic to obtain active adminToken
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

  it('POST /api/patients - Register a new patient record', async () => {
    const dob = '1990-05-15';
    const response = await request(app.getHttpServer())
      .post('/api/patients')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        firstName: 'Robert',
        lastName: 'Chen',
        phone: '+91 99887 76655',
        email: 'robert@chen.com',
        dateOfBirth: dob,
        gender: 'Male',
        address: '123 Medical Lane',
        emergencyContact: {
          name: 'Jane Chen',
          phone: '+91 99887 76600',
        },
      })
      .expect(201);

    expect(response.body.id).toBeDefined();
    expect(response.body.patientCode).toMatch(/PAT-\d+/);
    expect(response.body.firstName).toBe('Robert');
    patientId = response.body.id;
  });

  it('GET /api/patients - List and search patient directory', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/patients?search=Robert')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(response.body).toBeInstanceOf(Array);
    expect(response.body.length).toBeGreaterThan(0);
    expect(response.body[0].firstName).toBe('Robert');
  });

  it('GET /api/patients/:id - Fetch patient details', async () => {
    const response = await request(app.getHttpServer())
      .get(`/api/patients/${patientId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(response.body.id).toBe(patientId);
    expect(response.body.email).toBe('robert@chen.com');
  });

  it('GET /api/patients/:id/timeline - Retrieve chronological activity feed', async () => {
    const response = await request(app.getHttpServer())
      .get(`/api/patients/${patientId}/timeline`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(response.body).toBeInstanceOf(Array);
  });

  it('POST /api/patients/:id/documents - Upload file to document vault', async () => {
    const response = await request(app.getHttpServer())
      .post(`/api/patients/${patientId}/documents`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'CBC Report 2026.pdf',
        mimeType: 'application/pdf',
        fileSize: 102450,
        fileData: 'data:application/pdf;base64,JVBERi0xLjQKJ...',
      })
      .expect(201);

    expect(response.body.id).toBeDefined();
    expect(response.body.name).toBe('CBC Report 2026.pdf');
    expect(response.body.fileUrl).toBeDefined();
  });
});
