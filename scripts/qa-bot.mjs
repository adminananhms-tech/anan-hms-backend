/**
 * File: backend/scripts/qa-bot.mjs
 *
 * Purpose:
 * Automated multi-role QA Bot that acts as a real user and dedicated Clinic Admin tester
 * against the live Anan HMS website and backend API, exercising happy paths AND error scenarios.
 *
 * Why this file exists:
 * Catches production regressions (cold-start failures, broken pages, validation gaps,
 * RBAC bypasses, leaked reset tokens, mock URL fallbacks, double-booking bugs, 500 crashes)
 * without needing paid third-party QA tools or Playwright installs.
 *
 * Important:
 * - Credentials MUST be passed via environment variables (QA_SUPER_ADMIN_EMAIL, QA_SUPER_ADMIN_PASSWORD).
 *   Never hardcode secrets in this file.
 * - By default, removes all temporary QA clinic/user/patient records at the end when DATABASE_URL is available.
 *   Pass `--keep-tester` to keep the QA Clinic + Clinic Admin credentials printed for manual testing.
 * - Never submits a valid /api/book-demo request so zero spam emails are sent.
 *
 * Related features:
 * Live Frontend (Vercel), Live Backend API (Vercel), Neon PostgreSQL, GitHub Actions CI.
 */

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

// Auto-load backend/.env if present and vars not already set (local runs)
const envPath = path.resolve(process.cwd(), '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (!process.env[key]) process.env[key] = val;
  }
}

const FRONTEND_URL = (process.env.QA_FRONTEND_URL || 'https://anan-hms-frontend.vercel.app').replace(/\/$/, '');
const API_URL = (process.env.QA_API_URL || 'https://anan-hms-backend.vercel.app/api').replace(/\/$/, '');
const SUPER_ADMIN_EMAIL = process.env.QA_SUPER_ADMIN_EMAIL || '';
const SUPER_ADMIN_PASSWORD = process.env.QA_SUPER_ADMIN_PASSWORD || '';
const KEEP_TESTER = process.argv.includes('--keep-tester');
const SKIP_AUTH = !SUPER_ADMIN_EMAIL || !SUPER_ADMIN_PASSWORD;

const results = [];
const runTag = Date.now();
const qaPassword = `QaBot@${String(runTag).slice(-6)}!`;

// Track created entities for guaranteed cleanup
let qaClinicId = null;
const qaUserIds = [];

/**
 * Function: record
 *
 * Why:
 * Logs each test outcome immediately and stores structured status for the final report and CI exit code.
 */
function record(group, name, passed, detail = '') {
  results.push({ group, name, passed, detail });
  const icon = passed ? 'PASS' : 'FAIL';
  console.log(`[${icon}] [${group}] ${name}${detail ? ` — ${detail}` : ''}`);
}

/**
 * Function: httpFetch
 *
 * Why:
 * Wraps native fetch with a 35s timeout (cold-start tolerant) and safe JSON/text parsing.
 */
async function httpFetch(url, options = {}, timeoutMs = 35000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = Date.now();
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    const elapsedMs = Date.now() - started;
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return { status: res.status, ok: res.ok, text, json, elapsedMs };
  } finally {
    clearTimeout(timer);
  }
}

async function apiReq(endpoint, { method = 'GET', token, body } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await httpFetch(`${API_URL}/${endpoint.replace(/^\//, '')}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  // WHY: Live NestJS TransformInterceptor wraps payloads in `{ success, data }`; unwrap cleanly for bot assertions.
  const payload =
    res.json && typeof res.json === 'object' && 'data' in res.json && 'success' in res.json
      ? res.json.data
      : res.json;
  return { ...res, rawJson: res.json, json: payload };
}

async function runCheck(group, name, fn) {
  try {
    await fn();
  } catch (err) {
    record(group, name, false, err?.message || String(err));
  }
}

/**
 * Function: cleanupDatabase
 *
 * Why:
 * Deletes temporary QA clinic, users, and clinical records when DATABASE_URL is available
 * so production stays clean after every automated bot run.
 */
async function cleanupDatabase() {
  if (KEEP_TESTER) {
    console.log('\n[CLEANUP SKIPPED] --keep-tester was passed.');
    return;
  }
  if (!qaClinicId && qaUserIds.length === 0) return;

  if (!process.env.DATABASE_URL) {
    console.log('\n[CLEANUP NOTE] DATABASE_URL not set — temporary QA clinic remains in DB:', qaClinicId);
    return;
  }

  let PrismaClient;
  try {
    ({ PrismaClient } = require('@prisma/client'));
  } catch {
    console.log('\n[CLEANUP NOTE] @prisma/client not installed here — skipping DB cleanup for clinic:', qaClinicId);
    return;
  }

  const prisma = new PrismaClient();
  try {
    if (qaClinicId) {
      await prisma.payment.deleteMany({ where: { clinicId: qaClinicId } });
      await prisma.invoice.deleteMany({ where: { clinicId: qaClinicId } });
      await prisma.labOrder.deleteMany({ where: { clinicId: qaClinicId } });
      await prisma.labTest.deleteMany({ where: { clinicId: qaClinicId } });
      await prisma.consultation.deleteMany({ where: { clinicId: qaClinicId } });
      await prisma.appointment.deleteMany({ where: { clinicId: qaClinicId } });
      await prisma.patientDocument.deleteMany({ where: { clinicId: qaClinicId } });
      await prisma.patient.deleteMany({ where: { clinicId: qaClinicId } });
      await prisma.auditLog.deleteMany({ where: { clinicId: qaClinicId } });
      await prisma.clinicRolePermission.deleteMany({ where: { clinicId: qaClinicId } });
      await prisma.clinicUser.deleteMany({ where: { clinicId: qaClinicId } });
      await prisma.clinic.deleteMany({ where: { id: qaClinicId } });
    }
    if (qaUserIds.length > 0) {
      await prisma.refreshToken.deleteMany({ where: { userId: { in: qaUserIds } } });
      await prisma.passwordResetToken.deleteMany({ where: { userId: { in: qaUserIds } } });
      await prisma.doctorProfile.deleteMany({ where: { userId: { in: qaUserIds } } });
      await prisma.staffProfile.deleteMany({ where: { userId: { in: qaUserIds } } });
      await prisma.user.deleteMany({ where: { id: { in: qaUserIds } } });
    }
    console.log(`\n[CLEANUP] Removed QA clinic (${qaClinicId}) and ${qaUserIds.length} temporary bot user(s).`);
  } catch (err) {
    console.error('[CLEANUP ERROR]', err?.message || err);
  } finally {
    await prisma.$disconnect();
  }
}

async function main() {
  console.log('====================================================');
  console.log('  ANAN HMS - AUTOMATED MULTI-ROLE QA TESTER BOT');
  console.log('====================================================');
  console.log(`Frontend : ${FRONTEND_URL}`);
  console.log(`Backend  : ${API_URL}`);
  console.log(`Auth Bot : ${SKIP_AUTH ? 'SKIPPED (set QA_SUPER_ADMIN_EMAIL & QA_SUPER_ADMIN_PASSWORD)' : 'ENABLED'}`);
  console.log('');

  // ------------------------------------------------------------------
  // 1. PUBLIC WEBSITE SMOKE & ERROR CHECKS
  // ------------------------------------------------------------------
  const publicRoutes = [
    '/',
    '/hospital-management-software',
    '/book-a-demo',
    '/login',
    '/login/forgot-password',
    '/register',
    '/privacy',
  ];

  for (const route of publicRoutes) {
    await runCheck('WEB', `GET ${route} returns 200 without crash markers`, async () => {
      const res = await httpFetch(`${FRONTEND_URL}${route}`);
      const hasCrash =
        res.text.includes('__next_error__') ||
        res.text.includes('NEXT_HTTP_ERROR_FALLBACK');
      const hasStaleJargon =
        route === '/login' &&
        (res.text.includes('clinic instance') || res.text.includes('Verifying credentials'));
      const ok = res.status === 200 && !hasCrash && !hasStaleJargon;
      record(
        'WEB',
        `GET ${route}`,
        ok,
        `HTTP ${res.status} (${res.elapsedMs}ms)${hasCrash ? ' [CRASH]' : ''}${hasStaleJargon ? ' [STALE COPY]' : ''}`,
      );
    });
  }

  await runCheck('WEB', 'Unknown route returns 404', async () => {
    const res = await httpFetch(`${FRONTEND_URL}/qa-nonexistent-${runTag}`);
    record('WEB', 'Unknown route returns 404', res.status === 404, `HTTP ${res.status}`);
  });

  // Demo booking validation errors (sends ZERO real emails)
  await runCheck('WEB-ERR', 'POST /api/book-demo empty body -> 400', async () => {
    const res = await httpFetch(`${FRONTEND_URL}/api/book-demo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    record('WEB-ERR', 'POST /api/book-demo empty -> 400', res.status === 400, `HTTP ${res.status}`);
  });

  await runCheck('WEB-ERR', 'POST /api/book-demo invalid email -> 400', async () => {
    const res = await httpFetch(`${FRONTEND_URL}/api/book-demo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'QA Bot',
        email: 'not-an-email',
        phone: '9876543210',
      }),
    });
    record('WEB-ERR', 'POST /api/book-demo invalid email -> 400', res.status === 400, `HTTP ${res.status}`);
  });

  await runCheck('WEB-ERR', 'POST /api/book-demo short phone -> 400', async () => {
    const res = await httpFetch(`${FRONTEND_URL}/api/book-demo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'QA Bot',
        email: 'qa@example.com',
        phone: '123',
      }),
    });
    record('WEB-ERR', 'POST /api/book-demo short phone -> 400', res.status === 400, `HTTP ${res.status}`);
  });

  // ------------------------------------------------------------------
  // 2. BACKEND HEALTH & SECURITY ERROR SCENARIOS
  // ------------------------------------------------------------------
  await runCheck('API', 'GET /api/health DB connected', async () => {
    const res = await apiReq('health');
    const ok = res.status === 200 && res.json?.status === 'ok' && res.json?.db === 'connected';
    record('API', 'GET /api/health DB connected', ok, `HTTP ${res.status} (${res.elapsedMs}ms) db=${res.json?.db}`);
  });

  await runCheck('SEC', 'Empty login -> 400/401', async () => {
    const res = await apiReq('auth/login', { method: 'POST', body: {} });
    record('SEC', 'Empty login rejected', res.status === 400 || res.status === 401, `HTTP ${res.status}`);
  });

  await runCheck('SEC', 'Wrong password login -> 401', async () => {
    const res = await apiReq('auth/login', {
      method: 'POST',
      body: { email: 'nonexistent-qa-bot@anan-hms.invalid', password: 'WrongPassword123!' },
    });
    record('SEC', 'Wrong password rejected', res.status === 401, `HTTP ${res.status}`);
  });

  await runCheck('SEC', 'Public /auth/register blocked -> 403', async () => {
    const res = await apiReq('auth/register', {
      method: 'POST',
      body: {
        clinicName: 'Blocked Clinic',
        adminEmail: `blocked-${runTag}@example.com`,
        adminPassword: 'Password123!',
        firstName: 'Bad',
        lastName: 'Actor',
      },
    });
    record('SEC', 'Public /auth/register blocked', res.status === 403, `HTTP ${res.status}`);
  });

  await runCheck('SEC', 'Protected /patients without token -> 401', async () => {
    const res = await apiReq('patients');
    record('SEC', 'No token rejected', res.status === 401, `HTTP ${res.status}`);
  });

  await runCheck('SEC', 'Protected /patients with forged JWT -> 401', async () => {
    const res = await apiReq('patients', { token: 'invalid.jwt.token' });
    record('SEC', 'Forged JWT rejected', res.status === 401, `HTTP ${res.status}`);
  });

  await runCheck('SEC', 'Forgot-password never leaks token', async () => {
    const res = await apiReq('auth/forgot-password', {
      method: 'POST',
      body: { email: SUPER_ADMIN_EMAIL || 'nobody@example.com' },
    });
    const leaked = Boolean(res.json?.token);
    record('SEC', 'Forgot-password hides reset token', res.status >= 200 && res.status < 300 && !leaked, `HTTP ${res.status}${leaked ? ' [TOKEN LEAKED!]' : ''}`);
  });

  await runCheck('SEC', 'Payment webhook rejects unsigned/fake call', async () => {
    const res = await apiReq('payments/webhook', {
      method: 'POST',
      body: {
        orderId: 'fake-order',
        paymentSessionId: 'fake-session',
        status: 'SUCCESS',
        amount: 500,
        signature: 'deadbeef',
      },
    });
    record('SEC', 'Fake payment webhook blocked', res.status >= 400 && res.status < 500, `HTTP ${res.status}`);
  });

  if (SKIP_AUTH) {
    printSummary();
    return;
  }

  // ------------------------------------------------------------------
  // 3. MULTI-ROLE CLINIC ADMIN & USER BOT FLOWS
  // ------------------------------------------------------------------
  let superAdminToken;
  let clinicAdminToken;
  let doctorToken;
  let doctorId;
  let receptionistToken;
  let labStaffToken;
  let patientId;
  let appointmentId;
  let apptDateStr;
  let invoiceId;
  let labOrderId;

  const clinicAdminEmail = `qa-cadmin-${runTag}@anan-qa.local`;
  const docEmail = `qa-doc-${runTag}@anan-qa.local`;
  const recEmail = `qa-rec-${runTag}@anan-qa.local`;
  const labEmail = `qa-lab-${runTag}@anan-qa.local`;

  await runCheck('AUTH', 'SUPER_ADMIN login', async () => {
    const res = await apiReq('auth/login', {
      method: 'POST',
      body: { email: SUPER_ADMIN_EMAIL, password: SUPER_ADMIN_PASSWORD },
    });
    superAdminToken = res.json?.accessToken;
    const ok = res.status === 200 && Boolean(superAdminToken) && res.json?.role === 'SUPER_ADMIN';
    record('AUTH', 'SUPER_ADMIN login', ok, `HTTP ${res.status} role=${res.json?.role}`);
    if (!ok) throw new Error('Cannot continue multi-role tests without SUPER_ADMIN token');
  });

  if (!superAdminToken) {
    printSummary();
    return;
  }

  await runCheck('ADMIN', 'Create QA Clinic + CLINIC_ADMIN bot', async () => {
    const res = await apiReq('clinics', {
      method: 'POST',
      token: superAdminToken,
      body: {
        name: `QA Bot Clinic ${runTag}`,
        email: `qa-clinic-${runTag}@anan-qa.local`,
        phone: '+91 98000 11111',
        address: 'Automated QA Test Facility',
        adminFirstName: 'QA',
        adminLastName: 'ClinicAdmin',
        adminEmail: clinicAdminEmail,
        adminPassword: qaPassword,
      },
    });
    qaClinicId = res.json?.clinic?.id || res.json?.id;
    const ok = res.status === 201 && Boolean(qaClinicId);
    record('ADMIN', 'Create QA Clinic + CLINIC_ADMIN bot', ok, `HTTP ${res.status}`);
    if (!ok) throw new Error('Clinic creation failed');
  });

  if (!qaClinicId) {
    printSummary();
    return;
  }

  await runCheck('ADMIN', 'CLINIC_ADMIN bot login + save GSTIN/UPI settings', async () => {
    const login = await apiReq('auth/login', {
      method: 'POST',
      body: { email: clinicAdminEmail, password: qaPassword },
    });
    clinicAdminToken = login.json?.accessToken;
    if (login.json?.user?.id) qaUserIds.push(login.json.user.id);

    const patch = await apiReq(`clinics/${qaClinicId}`, {
      method: 'PATCH',
      token: clinicAdminToken,
      body: {
        invoiceSettings: {
          gstin: '27ABCDE1234F1Z5',
          registrationNumber: 'QA-REG-2027',
          upiId: 'qaclinic@upi',
        },
      },
    });
    const savedGstin = patch.json?.invoiceSettings?.gstin;
    record(
      'ADMIN',
      'CLINIC_ADMIN login & save GSTIN/UPI',
      login.status === 200 && patch.status === 200 && savedGstin === '27ABCDE1234F1Z5',
      `login=${login.status} patch=${patch.status} gstin=${savedGstin}`,
    );
  });

  await runCheck('ADMIN', 'CLINIC_ADMIN creates DOCTOR, RECEPTIONIST, LAB_STAFF bots', async () => {
    const docRes = await apiReq('users', {
      method: 'POST',
      token: clinicAdminToken,
      body: {
        clinicId: qaClinicId,
        firstName: 'QA',
        lastName: 'Doctor',
        email: docEmail,
        password: qaPassword,
        role: 'DOCTOR',
        specialization: 'General Medicine',
        consultationFee: 500,
      },
    });
    doctorId = docRes.json?.id;
    if (doctorId) qaUserIds.push(doctorId);

    // Enable doctor availability across all weekdays via API
    await apiReq(`users/${doctorId}/doctor-profile`, {
      method: 'PATCH',
      token: clinicAdminToken,
      body: {
        specialization: 'General Medicine',
        consultationFee: 500,
        availability: [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
          dayOfWeek,
          startTime: '09:00',
          endTime: '17:00',
          slotDurationMinutes: 15,
        })),
      },
    });

    const recRes = await apiReq('users', {
      method: 'POST',
      token: clinicAdminToken,
      body: {
        clinicId: qaClinicId,
        firstName: 'QA',
        lastName: 'Receptionist',
        email: recEmail,
        password: qaPassword,
        role: 'RECEPTIONIST',
        department: 'Front Desk',
        jobTitle: 'Receptionist',
      },
    });
    if (recRes.json?.id) qaUserIds.push(recRes.json.id);

    const labRes = await apiReq('users', {
      method: 'POST',
      token: clinicAdminToken,
      body: {
        clinicId: qaClinicId,
        firstName: 'QA',
        lastName: 'LabTech',
        email: labEmail,
        password: qaPassword,
        role: 'LAB_STAFF',
        department: 'Diagnostics',
        jobTitle: 'Lab Technician',
      },
    });
    if (labRes.json?.id) qaUserIds.push(labRes.json.id);

    const docLogin = await apiReq('auth/login', { method: 'POST', body: { email: docEmail, password: qaPassword } });
    const recLogin = await apiReq('auth/login', { method: 'POST', body: { email: recEmail, password: qaPassword } });
    const labLogin = await apiReq('auth/login', { method: 'POST', body: { email: labEmail, password: qaPassword } });
    doctorToken = docLogin.json?.accessToken;
    receptionistToken = recLogin.json?.accessToken;
    labStaffToken = labLogin.json?.accessToken;

    const ok =
      docRes.status === 201 &&
      recRes.status === 201 &&
      labRes.status === 201 &&
      Boolean(doctorToken && receptionistToken && labStaffToken);
    record('ADMIN', 'Create & login DOCTOR/RECEPTIONIST/LAB_STAFF bots', ok, `doc=${docRes.status} rec=${recRes.status} lab=${labRes.status}`);
  });

  // Fallback: if doctor-profile endpoint differs, try direct Prisma update if DATABASE_URL is available
  if (doctorId && process.env.DATABASE_URL) {
    try {
      const { PrismaClient } = require('@prisma/client');
      const prisma = new PrismaClient();
      await prisma.doctorProfile.update({
        where: { userId: doctorId },
        data: {
          availability: [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
            dayOfWeek,
            startTime: '09:00',
            endTime: '17:00',
            slotDurationMinutes: 15,
          })),
        },
      });
      await prisma.$disconnect();
    } catch {
      // Ignore if prisma is unavailable
    }
  }

  // RECEPTIONIST FLOWS
  await runCheck('RECEPTIONIST', 'Register patient, book appointment, check in, live queue', async () => {
    const pat = await apiReq('patients', {
      method: 'POST',
      token: receptionistToken,
      body: {
        firstName: 'QA',
        lastName: 'Patient',
        dateOfBirth: '1992-05-15',
        gender: 'MALE',
        phone: `98${String(runTag).slice(-8)}`,
        email: `qa-pat-${runTag}@anan-qa.local`,
      },
    });
    patientId = pat.json?.id;

    const tomorrow = new Date(Date.now() + 86400000).toISOString().split('T')[0];
    const avail = await apiReq(`appointments/availability?doctorId=${doctorId}&date=${tomorrow}`, {
      token: receptionistToken,
    });
    const slot = Array.isArray(avail.json) ? avail.json.find((s) => s.available) : null;
    apptDateStr = `${tomorrow}T${slot?.time || '10:00'}:00.000Z`;

    const appt = await apiReq('appointments', {
      method: 'POST',
      token: receptionistToken,
      body: {
        patientId,
        doctorId,
        appointmentDate: apptDateStr,
        type: 'IN_PERSON',
        duration: 15,
        chiefComplaint: 'QA automated checkup',
      },
    });
    appointmentId = appt.json?.id;

    const checkIn = appointmentId
      ? await apiReq(`appointments/${appointmentId}/check-in`, {
          method: 'POST',
          token: receptionistToken,
        })
      : { status: 0, json: { message: 'skipped' } };
    const queue = await apiReq('appointments/queue/live', { token: receptionistToken });

    const ok = pat.status === 201 && appt.status === 201 && checkIn.status === 201 && queue.status === 200;
    const apptErr = appt.status !== 201 ? ` apptErr=${JSON.stringify(appt.rawJson?.message || appt.json?.message || appt.text).slice(0, 120)}` : '';
    record('RECEPTIONIST', 'Patient -> Appt -> Check-in -> Live Queue', ok, `pat=${pat.status} appt=${appt.status} checkIn=${checkIn.status} queue=${queue.status}${apptErr}`);
  });

  // DOUBLE-BOOKING ERROR SCENARIO
  await runCheck('ERR-FLOW', 'Double-booking same slot rejected', async () => {
    const dup = await apiReq('appointments', {
      method: 'POST',
      token: receptionistToken,
      body: {
        patientId,
        doctorId,
        appointmentDate: apptDateStr,
        type: 'IN_PERSON',
        duration: 15,
        chiefComplaint: 'Duplicate slot test',
      },
    });
    record('ERR-FLOW', 'Double-booking same slot rejected', dup.status === 409, `HTTP ${dup.status}`);
  });

  // EMPTY DOCUMENT UPLOAD ERROR SCENARIO
  await runCheck('ERR-FLOW', 'Empty patient document upload rejected (no mock_file_url)', async () => {
    const doc = await apiReq(`patients/${patientId}/documents`, {
      method: 'POST',
      token: receptionistToken,
      body: {
        name: 'Empty.pdf',
        mimeType: 'application/pdf',
        fileSize: 0,
        fileData: '   ',
      },
    });
    record('ERR-FLOW', 'Empty doc upload -> 400', doc.status === 400, `HTTP ${doc.status}`);
  });

  // DOCTOR FLOW
  await runCheck('DOCTOR', 'Start consultation with °F vitals and Rx', async () => {
    const startRes = await apiReq('consultations', {
      method: 'POST',
      token: doctorToken,
      body: { patientId, appointmentId },
    });
    const cid = startRes.json?.id;
    const updRes = cid
      ? await apiReq(`consultations/${cid}`, {
          method: 'PATCH',
          token: doctorToken,
          body: {
            chiefComplaint: 'Fever and sore throat',
            vitals: { temperature: '99.4', bp: '120/80', weight: '70', height: '175' },
            prescription: [
              { medicineName: 'Paracetamol (Dolo)', strength: '650 mg', dosage: '1 Tab', frequency: '1-0-1', duration: '3 Days', quantity: 6 },
            ],
          },
        })
      : { status: 0, rawJson: null, json: null };
    const startErr = startRes.status !== 201 ? ` startErr=${JSON.stringify(startRes.rawJson?.message || startRes.json?.message).slice(0, 120)}` : '';
    const updErr = updRes.status !== 200 ? ` updErr=${JSON.stringify(updRes.rawJson?.message || updRes.json?.message).slice(0, 120)}` : '';
    record('DOCTOR', 'Start & update consultation with Rx', startRes.status === 201 && updRes.status === 200, `start=${startRes.status} upd=${updRes.status}${startErr}${updErr}`);
  });

  // LAB_STAFF FLOW
  await runCheck('LAB', 'Create lab test, order, and update result', async () => {
    const testRes = await apiReq('labs/tests', {
      method: 'POST',
      token: labStaffToken,
      body: {
        name: `QA CBC ${runTag}`,
        price: 350,
        sampleType: 'Blood',
        normalRange: '12-16',
        units: 'g/dL',
      },
    });
    const orderRes = await apiReq('labs/orders', {
      method: 'POST',
      token: labStaffToken,
      body: { patientId, testName: `QA CBC ${runTag}` },
    });
    labOrderId = orderRes.json?.id;
    const updRes = await apiReq(`labs/orders/${labOrderId}`, {
      method: 'PATCH',
      token: labStaffToken,
      body: { status: 'COMPLETED', resultValue: '14.2 g/dL' },
    });
    record('LAB', 'Lab test -> order -> result', testRes.status === 201 && orderRes.status === 201 && updRes.status === 200, `test=${testRes.status} order=${orderRes.status} upd=${updRes.status}`);
  });

  // BILLING FLOW
  await runCheck('BILLING', 'Create invoice, partial UPI payment, verify balance math', async () => {
    const invRes = await apiReq('invoices', {
      method: 'POST',
      token: clinicAdminToken,
      body: {
        patientId,
        appointmentId,
        items: [{ description: 'OPD Consultation', quantity: 1, price: 500, total: 500 }],
        subtotal: 500,
        tax: 0,
        discount: 0,
        total: 500,
      },
    });
    invoiceId = invRes.json?.id;

    const payRes = await apiReq(`payments/${invoiceId}`, {
      method: 'POST',
      token: clinicAdminToken,
      body: { amount: 200, method: 'UPI', transactionId: `QA-UTR-${runTag}` },
    });
    const detail = await apiReq(`invoices/${invoiceId}`, { token: clinicAdminToken });
    const paid = Number(detail.json?.paid ?? detail.json?.amountPaid ?? 0);
    const outstanding = Number(detail.json?.outstanding ?? detail.json?.balance ?? -1);
    const ok = invRes.status === 201 && payRes.status === 201 && paid === 200 && outstanding === 300;
    record('BILLING', 'Invoice + partial UPI balance check', ok, `inv=${invRes.status} pay=${payRes.status} paid=${paid} due=${outstanding}`);
  });

  // RBAC CROSS-ROLE ERROR SCENARIOS
  await runCheck('RBAC', 'CLINIC_ADMIN cannot create clinics -> 403', async () => {
    const r = await apiReq('clinics', { method: 'POST', token: clinicAdminToken, body: { name: 'Bad' } });
    record('RBAC', 'CLINIC_ADMIN create clinic -> 403', r.status === 403, `HTTP ${r.status}`);
  });
  await runCheck('RBAC', 'DOCTOR cannot create clinics -> 403', async () => {
    const r = await apiReq('clinics', { method: 'POST', token: doctorToken, body: { name: 'Bad' } });
    record('RBAC', 'DOCTOR create clinic -> 403', r.status === 403, `HTTP ${r.status}`);
  });
  await runCheck('RBAC', 'RECEPTIONIST cannot create clinics -> 403', async () => {
    const r = await apiReq('clinics', { method: 'POST', token: receptionistToken, body: { name: 'Bad' } });
    record('RBAC', 'RECEPTIONIST create clinic -> 403', r.status === 403, `HTTP ${r.status}`);
  });
  await runCheck('RBAC', 'LAB_STAFF cannot create consultation -> 403', async () => {
    const r = await apiReq('consultations', { method: 'POST', token: labStaffToken, body: { patientId, chiefComplaint: 'Nope' } });
    record('RBAC', 'LAB_STAFF create consultation -> 403', r.status === 403, `HTTP ${r.status}`);
  });

  // NOT-FOUND ERROR SCENARIOS (must return 404, never 500!)
  await runCheck('ERR-FLOW', 'Invalid patient ID -> 404 (not 500)', async () => {
    const r = await apiReq('patients/00000000-0000-0000-0000-000000000000', { token: clinicAdminToken });
    record('ERR-FLOW', 'Invalid patient ID -> 404', r.status === 404, `HTTP ${r.status}`);
  });
  await runCheck('ERR-FLOW', 'Invalid invoice ID -> 404 (not 500)', async () => {
    const r = await apiReq('invoices/00000000-0000-0000-0000-000000000000', { token: clinicAdminToken });
    record('ERR-FLOW', 'Invalid invoice ID -> 404', r.status === 404, `HTTP ${r.status}`);
  });

  // PLATFORM SUMMARY & REPORTS
  await runCheck('ADMIN', 'Platform summary & reports endpoints respond 200', async () => {
    const sum = await apiReq('clinics/platform/summary', { token: superAdminToken });
    const rep = await apiReq('reports/summary?period=MONTH', { token: clinicAdminToken });
    const ok = sum.status === 200 && rep.status === 200;
    record('ADMIN', 'Platform summary & reports', ok, `summary=${sum.status} reports=${rep.status}`);
  });

  if (KEEP_TESTER) {
    console.log('\n====================================================');
    console.log('  KEPT TESTER CLINIC & BOT LOGINS');
    console.log('====================================================');
    console.log(`Clinic ID     : ${qaClinicId}`);
    console.log(`Clinic Admin  : ${clinicAdminEmail} / ${qaPassword}`);
    console.log(`Doctor        : ${docEmail} / ${qaPassword}`);
    console.log(`Receptionist  : ${recEmail} / ${qaPassword}`);
    console.log(`Lab Staff     : ${labEmail} / ${qaPassword}`);
  }

  printSummary();
}

function printSummary() {
  const passed = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed);
  console.log('\n====================================================');
  console.log(`  SUMMARY: ${passed} PASSED | ${failed.length} FAILED | ${results.length} TOTAL`);
  console.log('====================================================');
  if (failed.length > 0) {
    console.log('Failed checks:');
    for (const f of failed) {
      console.log(`  - [${f.group}] ${f.name}: ${f.detail}`);
    }
    process.exitCode = 1;
  }
}

try {
  await main();
} finally {
  await cleanupDatabase();
}
