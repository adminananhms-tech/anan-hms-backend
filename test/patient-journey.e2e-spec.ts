import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from './../src/app.module';

describe('Patient Clinical Lifecycle & Journey (e2e)', () => {
  let app: INestApplication;
  let adminToken: string;
  let doctorToken: string;
  let doctorId: string;

  let createdPatientId: string;
  let createdAppointmentId: string;
  let createdConsultationId: string;
  let createdInvoiceId: string;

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

    // Login Doctor
    const doctorLogin = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({
        email: 'dr.robert.chen@apexcare.org',
        password: 'password123',
      });
    doctorToken = doctorLogin.body.accessToken;
    doctorId = doctorLogin.body.user.id;
  });

  afterAll(async () => {
    await app.close();
  });

  // Step 1: Register Patient
  it('Step 1: Register New Patient', async () => {
    const uniquePhone = `+1-555-${Math.floor(1000 + Math.random() * 9000)}`;
    const res = await request(app.getHttpServer())
      .post('/api/patients')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        firstName: 'Marcus',
        lastName: 'Aurelius',
        dateOfBirth: '1985-04-26',
        gender: 'MALE',
        phone: uniquePhone,
        email: `marcus.${Date.now()}@rome.org`,
        address: 'Palatine Hill, Rome',
      })
      .expect(201);

    expect(res.body.id).toBeDefined();
    expect(res.body.patientCode).toMatch(/^PAT-\d+$/);
    createdPatientId = res.body.id;
  });

  // Step 2: Book Appointment with Available Slot
  it('Step 2: Book Doctor Appointment', async () => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const dateStr = tomorrow.toISOString().split('T')[0];

    // Query doctor availability to find an open slot
    const availRes = await request(app.getHttpServer())
      .get(
        `/api/appointments/availability?doctorId=${doctorId}&date=${dateStr}`,
      )
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const availableSlot = availRes.body.find((s: any) => s.available);
    const timeSlot = availableSlot ? availableSlot.time : '09:00';
    const apptDateTime = `${dateStr}T${timeSlot}:00.000Z`;

    const res = await request(app.getHttpServer())
      .post('/api/appointments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        patientId: createdPatientId,
        doctorId: doctorId,
        appointmentDate: apptDateTime,
        duration: 15,
        type: 'CONSULTATION',
        notes: 'Routine cardiovascular evaluation',
      })
      .expect(201);

    expect(res.body.id).toBeDefined();
    expect(res.body.status).toBe('PENDING');
    createdAppointmentId = res.body.id;
  });

  // Step 3: Check-in Patient
  it('Step 3: Check-In Patient & Issue Token', async () => {
    const res = await request(app.getHttpServer())
      .post(`/api/appointments/${createdAppointmentId}/check-in`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(201);

    expect(res.body.status).toBe('CHECKED_IN');
    expect(res.body.queueStatus).toBe('WAITING');
    expect(res.body.tokenNumber).toBeDefined();
  });

  // Step 4: Doctor Starts Consultation
  it('Step 4: Doctor Starts Consultation', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/consultations')
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({
        patientId: createdPatientId,
        appointmentId: createdAppointmentId,
      })
      .expect(201);

    expect(res.body.id).toBeDefined();
    expect(res.body.status).toBe('IN_PROGRESS');
    createdConsultationId = res.body.id;
  });

  // Step 5: Doctor Charts Diagnosis & Prescribes Medications & Completes
  it('Step 5: Finalize Clinical Consultation & Prescription', async () => {
    // 5a. Update chart
    const updateRes = await request(app.getHttpServer())
      .patch(`/api/consultations/${createdConsultationId}`)
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({
        chiefComplaint: 'Chest tightness and shortness of breath',
        vitals: { bp: '120/80', pulse: 72, temp: 98.6, spo2: 99 },
        diagnosis: {
          primary: 'Essential Hypertension',
          secondary: ['Mild Hyperlipidemia'],
        },
        prescription: [
          {
            medicationName: 'Amlodipine 5mg',
            dosage: '1 tablet',
            frequency: '1-0-0',
            duration: '30 Days',
            instructions: 'Take in the morning with water',
          },
        ],
      })
      .expect(200);

    expect(updateRes.body.prescription.length).toBe(1);

    // 5b. Finalize consultation
    const completeRes = await request(app.getHttpServer())
      .post(`/api/consultations/${createdConsultationId}/complete`)
      .set('Authorization', `Bearer ${doctorToken}`)
      .expect(201);

    expect(completeRes.body.status).toBe('COMPLETED');
  });

  // Step 6: Create Billing Invoice
  it('Step 6: Generate Billing Invoice', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/invoices')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        patientId: createdPatientId,
        consultationId: createdConsultationId,
        appointmentId: createdAppointmentId,
        items: [
          {
            description: 'Specialist Cardiology Consultation',
            price: 120,
            quantity: 1,
          },
          { description: 'Digital ECG 12-Lead', price: 40, quantity: 1 },
        ],
        discount: 10,
        tax: 5,
      })
      .expect(201);

    expect(res.body.id).toBeDefined();
    expect(res.body.subtotal).toBe(160);
    expect(res.body.discount).toBe(10);
    expect(res.body.total).toBe(155);
    expect(res.body.outstanding).toBe(155);
    createdInvoiceId = res.body.id;
  });

  // Step 7: Record Payment & Settle Balance
  it('Step 7: Settle Full Payment at Cash Counter', async () => {
    const res = await request(app.getHttpServer())
      .post(`/api/payments/${createdInvoiceId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        amount: 155,
        method: 'CARD',
      })
      .expect(201);

    expect(res.body.status).toBe('COMPLETED');
    expect(res.body.amount).toBe(155);

    // Verify invoice is settled
    const invoiceRes = await request(app.getHttpServer())
      .get(`/api/invoices/${createdInvoiceId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(invoiceRes.body.status).toBe('PAID');
    expect(invoiceRes.body.outstanding).toBe(0);
    expect(invoiceRes.body.paid).toBe(155);
  });
});
