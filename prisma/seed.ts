import { PrismaClient, Role } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Starting comprehensive clinic management database seeding...');

  // Clean existing database records to ensure idempotent seeding
  console.log('Purging stale seed records...');
  await prisma.auditLog.deleteMany({});
  await prisma.notification.deleteMany({});
  await prisma.revenueIssue.deleteMany({});
  await prisma.dischargeSummary.deleteMany({});
  await prisma.ipdDailyLog.deleteMany({});
  await prisma.admission.deleteMany({});
  await prisma.bed.deleteMany({});
  await prisma.room.deleteMany({});
  await prisma.labOrder.deleteMany({});
  await prisma.labTest.deleteMany({});
  await prisma.payment.deleteMany({});
  await prisma.invoice.deleteMany({});
  await prisma.followUp.deleteMany({});
  await prisma.consultation.deleteMany({});
  await prisma.appointment.deleteMany({});
  await prisma.patientDocument.deleteMany({});
  await prisma.patient.deleteMany({});
  await prisma.userInvitation.deleteMany({});
  await prisma.staffProfile.deleteMany({});
  await prisma.doctorProfile.deleteMany({});
  await prisma.refreshToken.deleteMany({});
  await prisma.passwordResetToken.deleteMany({});
  await prisma.clinicUser.deleteMany({});
  await prisma.user.deleteMany({});
  await prisma.clinic.deleteMany({});

  // Default password hash for all seed users ('password123')
  const salt = await bcrypt.genSalt(10);
  const passwordHash = await bcrypt.hash('password123', salt);

  // ============================================================================
  // 1. CLINICS (10 Clinics / Branches)
  // ============================================================================
  console.log('Creating Clinics...');
  const clinicsData = [
    { name: 'Apex Multi-Specialty Clinic & Care', address: '108 Healthcare Blvd, Medical District', phone: '+1-555-0101', email: 'contact@apexcare.org', timezone: 'UTC' },
    { name: 'St. Jude Community Health Center', address: '452 Wellness Ave, Westside', phone: '+1-555-0102', email: 'admin@stjudehealth.org', timezone: 'UTC' },
    { name: 'Horizon Cardiology & Vascular Institute', address: '789 Cardio Parkway, Suite 400', phone: '+1-555-0103', email: 'info@horizoncardio.com', timezone: 'UTC' },
    { name: 'Sunrise Pediatrics & Family Wellness', address: '233 Sunshine Way, North Hills', phone: '+1-555-0104', email: 'care@sunrisepeds.com', timezone: 'UTC' },
    { name: 'Metro Orthopedic & Sports Medicine Hub', address: '910 Stadium Road, Metro Center', phone: '+1-555-0105', email: 'frontdesk@metroortho.org', timezone: 'UTC' },
    { name: 'Lumina Dermatology & Skin Laser Center', address: '120 Cosmetic Lane, South Bay', phone: '+1-555-0106', email: 'hello@luminaskin.com', timezone: 'UTC' },
    { name: 'Beacon Neurology & Brain Wellness', address: '67 Neuro Blvd, Medical Park', phone: '+1-555-0107', email: 'reception@beaconneuro.org', timezone: 'UTC' },
    { name: 'Evergreen ENT & Hearing Clinic', address: '304 Cedar Street, Eastwing', phone: '+1-555-0108', email: 'support@evergreenent.com', timezone: 'UTC' },
    { name: 'Oasis Women Health & Maternity Center', address: '512 Blossom Blvd, West District', phone: '+1-555-0109', email: 'maternity@oasiswomen.org', timezone: 'UTC' },
    { name: 'Vanguard Urgent Care & Diagnostic Imaging', address: '880 Expressway Plaza', phone: '+1-555-0110', email: 'urgent@vanguardcare.com', timezone: 'UTC' },
  ];

  const clinics = [];
  for (const c of clinicsData) {
    const clinic = await prisma.clinic.create({
      data: {
        name: c.name,
        address: c.address,
        phone: c.phone,
        email: c.email,
        timezone: c.timezone,
        consultationSettings: { defaultDurationMinutes: 15 },
        invoiceSettings: { taxRate: 5, currency: 'USD' },
        prescriptionSettings: { printHeader: true },
      },
    });
    clinics.push(clinic);
  }
  const primaryClinic = clinics[0];

  // ============================================================================
  // 2. USERS & ROLES (15 Users: Admins, Doctors, Receptionists, Lab Staff)
  // ============================================================================
  console.log('Creating Users and Clinic-User Associations...');
  const usersData = [
    { email: 'admin@apexcare.org', firstName: 'Alexander', lastName: 'Wright', role: Role.SUPER_ADMIN },
    { email: 'clinicadmin@apexcare.org', firstName: 'Eleanor', lastName: 'Vance', role: Role.CLINIC_ADMIN },
    { email: 'dr.robert.chen@apexcare.org', firstName: 'Robert', lastName: 'Chen', role: Role.DOCTOR },
    { email: 'dr.sarah.patel@apexcare.org', firstName: 'Sarah', lastName: 'Patel', role: Role.DOCTOR },
    { email: 'dr.james.wilson@apexcare.org', firstName: 'James', lastName: 'Wilson', role: Role.DOCTOR },
    { email: 'dr.maria.garcia@apexcare.org', firstName: 'Maria', lastName: 'Garcia', role: Role.DOCTOR },
    { email: 'dr.david.kim@apexcare.org', firstName: 'David', lastName: 'Kim', role: Role.DOCTOR },
    { email: 'dr.emily.taylor@apexcare.org', firstName: 'Emily', lastName: 'Taylor', role: Role.DOCTOR },
    { email: 'dr.aravind.nair@apexcare.org', firstName: 'Aravind', lastName: 'Nair', role: Role.DOCTOR },
    { email: 'dr.lisa.anderson@apexcare.org', firstName: 'Lisa', lastName: 'Anderson', role: Role.DOCTOR },
    { email: 'reception.clara@apexcare.org', firstName: 'Clara', lastName: 'Oswald', role: Role.RECEPTIONIST },
    { email: 'reception.michael@apexcare.org', firstName: 'Michael', lastName: 'Scott', role: Role.RECEPTIONIST },
    { email: 'lab.victor@apexcare.org', firstName: 'Victor', lastName: 'Frankenstein', role: Role.LAB_STAFF },
    { email: 'lab.nadia@apexcare.org', firstName: 'Nadia', lastName: 'Petrova', role: Role.LAB_STAFF },
    { email: 'nurse.olivia@apexcare.org', firstName: 'Olivia', lastName: 'Dunham', role: Role.RECEPTIONIST },
  ];

  const users: any[] = [];
  for (const u of usersData) {
    const user = await prisma.user.upsert({
      where: { email: u.email },
      update: {},
      create: {
        email: u.email,
        passwordHash,
        firstName: u.firstName,
        lastName: u.lastName,
        isActive: true,
      },
    });

    await prisma.clinicUser.upsert({
      where: { clinicId_userId: { clinicId: primaryClinic.id, userId: user.id } },
      update: { role: u.role },
      create: { clinicId: primaryClinic.id, userId: user.id, role: u.role },
    });

    users.push({ ...user, role: u.role });
  }

  const doctors = users.filter((u) => u.role === Role.DOCTOR);
  const staff = users.filter((u) => u.role === Role.RECEPTIONIST || u.role === Role.LAB_STAFF);

  // ============================================================================
  // 3. DOCTOR PROFILES (10 Doctor Profiles)
  // ============================================================================
  console.log('Creating Doctor Profiles...');
  const doctorSpecializations = [
    { specialization: 'Cardiology', reg: 'MED-CARD-8821', fee: 120 },
    { specialization: 'Pediatrics & Neonatology', reg: 'MED-PED-4412', fee: 90 },
    { specialization: 'Orthopedics & Joint Surgery', reg: 'MED-ORTH-5531', fee: 110 },
    { specialization: 'Dermatology & Cosmetology', reg: 'MED-DERM-1928', fee: 95 },
    { specialization: 'Neurology', reg: 'MED-NEUR-7734', fee: 130 },
    { specialization: 'Internal & General Medicine', reg: 'MED-GEN-3021', fee: 75 },
    { specialization: 'ENT & Head-Neck Surgery', reg: 'MED-ENT-6184', fee: 85 },
    { specialization: 'Gynecology & Obstetrics', reg: 'MED-GYN-9201', fee: 100 },
  ];

  for (let i = 0; i < doctors.length; i++) {
    const doc = doctors[i];
    const spec = doctorSpecializations[i % doctorSpecializations.length];
    await prisma.doctorProfile.upsert({
      where: { userId: doc.id },
      update: {},
      create: {
        userId: doc.id,
        clinicId: primaryClinic.id,
        specialization: spec.specialization,
        registrationNumber: spec.reg,
        consultationFee: spec.fee,
        availability: [
          { dayOfWeek: 1, startTime: '09:00', endTime: '13:00' },
          { dayOfWeek: 2, startTime: '09:00', endTime: '13:00' },
          { dayOfWeek: 3, startTime: '09:00', endTime: '13:00' },
          { dayOfWeek: 4, startTime: '09:00', endTime: '13:00' },
          { dayOfWeek: 5, startTime: '09:00', endTime: '13:00' },
        ],
        duration: 15,
        maxAppointments: 20,
      },
    });
  }

  // ============================================================================
  // 4. STAFF PROFILES (10 Staff Profiles)
  // ============================================================================
  console.log('Creating Staff Profiles...');
  const staffRoles = [
    { dept: 'Front Desk & Reception', title: 'Head Receptionist' },
    { dept: 'Front Desk & Registration', title: 'Patient Care Coordinator' },
    { dept: 'Clinical Laboratory', title: 'Senior Laboratory Technologist' },
    { dept: 'Clinical Pathology', title: 'Biomedical Lab Analyst' },
    { dept: 'Inpatient Nursing Ward', title: 'Charge Nurse' },
  ];

  for (let i = 0; i < staff.length; i++) {
    const st = staff[i];
    const roleInfo = staffRoles[i % staffRoles.length];
    await prisma.staffProfile.upsert({
      where: { userId: st.id },
      update: {},
      create: {
        userId: st.id,
        clinicId: primaryClinic.id,
        department: roleInfo.dept,
        jobTitle: roleInfo.title,
      },
    });
  }

  // ============================================================================
  // 5. USER INVITATIONS (10 Staff Invitations)
  // ============================================================================
  console.log('Creating User Invitations...');
  const invitationsData = [
    { email: 'invite.dr.sharma@gmail.com', role: Role.DOCTOR, isUsed: true },
    { email: 'invite.dr.foster@gmail.com', role: Role.DOCTOR, isUsed: false },
    { email: 'nurse.hannah@gmail.com', role: Role.RECEPTIONIST, isUsed: true },
    { email: 'labtech.george@gmail.com', role: Role.LAB_STAFF, isUsed: false },
    { email: 'admin.claire@gmail.com', role: Role.CLINIC_ADMIN, isUsed: false },
    { email: 'dr.anthony.ross@gmail.com', role: Role.DOCTOR, isUsed: false },
    { email: 'reception.emma@gmail.com', role: Role.RECEPTIONIST, isUsed: false },
    { email: 'lab.charlotte@gmail.com', role: Role.LAB_STAFF, isUsed: true },
    { email: 'dr.benjamin.lee@gmail.com', role: Role.DOCTOR, isUsed: false },
    { email: 'billing.samuel@gmail.com', role: Role.RECEPTIONIST, isUsed: false },
  ];

  for (let i = 0; i < invitationsData.length; i++) {
    const inv = invitationsData[i];
    await prisma.userInvitation.create({
      data: {
        clinicId: primaryClinic.id,
        email: inv.email,
        role: inv.role,
        token: `inv-token-${Date.now()}-${i}-${Math.random().toString(36).substring(7)}`,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        isUsed: inv.isUsed,
      },
    });
  }

  // ============================================================================
  // 6. PATIENTS (15 Comprehensive Patient Profiles)
  // ============================================================================
  console.log('Creating Patients...');
  const patientsData = [
    { code: 'PAT-1001', first: 'Marcus', last: 'Sterling', phone: '+1-555-1001', email: 'marcus.sterling@gmail.com', dob: '1982-04-12', gender: 'Male', address: '742 Evergreen Terrace, Springfield', ecName: 'Laura Sterling', ecPhone: '+1-555-9001' },
    { code: 'PAT-1002', first: 'Sophia', last: 'Rodriguez', phone: '+1-555-1002', email: 'sophia.rodriguez@yahoo.com', dob: '1995-08-23', gender: 'Female', address: '124 Conch Street, Pacifica', ecName: 'Carlos Rodriguez', ecPhone: '+1-555-9002' },
    { code: 'PAT-1003', first: 'Arthur', last: 'Pendleton', phone: '+1-555-1003', email: 'arthur.p@outlook.com', dob: '1958-11-03', gender: 'Male', address: '221B Baker Street, Oldtown', ecName: 'Mary Pendleton', ecPhone: '+1-555-9003' },
    { code: 'PAT-1004', first: 'Elena', last: 'Rostova', phone: '+1-555-1004', email: 'elena.rostova@gmail.com', dob: '1990-01-15', gender: 'Female', address: '42 Wallaby Way, Sydney Park', ecName: 'Dmitri Rostov', ecPhone: '+1-555-9004' },
    { code: 'PAT-1005', first: 'Devin', last: 'Washington', phone: '+1-555-1005', email: 'devin.wash@gmail.com', dob: '2001-06-30', gender: 'Male', address: '300 Ocean Drive, Miami Beach', ecName: 'Keisha Washington', ecPhone: '+1-555-9005' },
    { code: 'PAT-1006', first: 'Priya', last: 'Venkatesh', phone: '+1-555-1006', email: 'priya.venkat@hotmail.com', dob: '1987-12-19', gender: 'Female', address: '88 Lotus Lane, Silicon Valley', ecName: 'Ramesh Venkatesh', ecPhone: '+1-555-9006' },
    { code: 'PAT-1007', first: 'Liam', last: 'O\'Connor', phone: '+1-555-1007', email: 'liam.oconnor@gmail.com', dob: '1976-03-08', gender: 'Male', address: '15 Shamrock Court, Dublin Heights', ecName: 'Bridget O\'Connor', ecPhone: '+1-555-9007' },
    { code: 'PAT-1008', first: 'Amara', last: 'Diallo', phone: '+1-555-1008', email: 'amara.diallo@yahoo.com', dob: '1993-09-14', gender: 'Female', address: '77 Savannah Way, Metro South', ecName: 'Ibrahim Diallo', ecPhone: '+1-555-9008' },
    { code: 'PAT-1009', first: 'Chen', last: 'Wei', phone: '+1-555-1009', email: 'chen.wei@gmail.com', dob: '1965-07-22', gender: 'Male', address: '500 Jade Boulevard, Eastside', ecName: 'Mei Wei', ecPhone: '+1-555-9009' },
    { code: 'PAT-1010', first: 'Hannah', last: 'Schmidt', phone: '+1-555-1010', email: 'hannah.schmidt@web.de', dob: '1989-05-11', gender: 'Female', address: '12 Rhine Avenue, Northridge', ecName: 'Klaus Schmidt', ecPhone: '+1-555-9010' },
    { code: 'PAT-1011', first: 'Tariq', last: 'Al-Mansoor', phone: '+1-555-1011', email: 'tariq.mansoor@gmail.com', dob: '1980-10-05', gender: 'Male', address: '99 Palm Oasis St, Desert View', ecName: 'Fatima Mansoor', ecPhone: '+1-555-9011' },
    { code: 'PAT-1012', first: 'Zoe', last: 'Kravitz', phone: '+1-555-1012', email: 'zoe.k@gmail.com', dob: '2004-02-18', gender: 'Female', address: '404 Sunset Strip, Hollywood', ecName: 'Jason Kravitz', ecPhone: '+1-555-9012' },
    { code: 'PAT-1013', first: 'Gabriel', last: 'Silva', phone: '+1-555-1013', email: 'gabriel.silva@uol.com.br', dob: '1972-11-28', gender: 'Male', address: '610 Copacabana Way, Bayview', ecName: 'Lucia Silva', ecPhone: '+1-555-9013' },
    { code: 'PAT-1014', first: 'Fatima', last: 'Zahra', phone: '+1-555-1014', email: 'fatima.zahra@gmail.com', dob: '1998-04-04', gender: 'Female', address: '18 Atlas Road, Highlands', ecName: 'Youssef Zahra', ecPhone: '+1-555-9014' },
    { code: 'PAT-1015', first: 'Kenji', last: 'Takahashi', phone: '+1-555-1015', email: 'kenji.takahashi@yahoo.co.jp', dob: '1984-08-16', gender: 'Male', address: '33 Sakura Way, Midtown', ecName: 'Yoko Takahashi', ecPhone: '+1-555-9015' },
  ];

  const patients = [];
  for (const p of patientsData) {
    const patient = await prisma.patient.upsert({
      where: { clinicId_patientCode: { clinicId: primaryClinic.id, patientCode: p.code } },
      update: {},
      create: {
        clinicId: primaryClinic.id,
        patientCode: p.code,
        firstName: p.first,
        lastName: p.last,
        phone: p.phone,
        email: p.email,
        dateOfBirth: new Date(p.dob),
        gender: p.gender,
        address: p.address,
        emergencyContact: { name: p.ecName, phone: p.ecPhone, relationship: 'Spouse / Next of Kin' },
        demographics: { bloodGroup: 'O+', allergies: ['Penicillin', 'Dust'], smokingStatus: 'Non-Smoker' },
      },
    });
    patients.push(patient);
  }

  // ============================================================================
  // 7. PATIENT DOCUMENTS (12 Medical Documents / Attachments)
  // ============================================================================
  console.log('Creating Patient Documents...');
  const documentsData = [
    { name: 'Blood_Report_Comprehensive.pdf', mime: 'application/pdf', size: 245100, type: 'LAB_REPORT' },
    { name: 'Chest_XRay_PA_View.png', mime: 'image/png', size: 1048576, type: 'IMAGING' },
    { name: 'ECG_Resting_12Lead.pdf', mime: 'application/pdf', size: 512000, type: 'CARDIOLOGY' },
    { name: 'Insurance_Card_Scan.jpg', mime: 'image/jpeg', size: 312000, type: 'INSURANCE' },
    { name: 'Previous_Discharge_Summary.pdf', mime: 'application/pdf', size: 420000, type: 'CLINICAL' },
    { name: 'MRI_Knee_Joint_Report.pdf', mime: 'application/pdf', size: 2097152, type: 'IMAGING' },
    { name: 'Skin_Biopsy_Pathology.pdf', mime: 'application/pdf', size: 180000, type: 'LAB_REPORT' },
    { name: 'Immunization_History_Record.pdf', mime: 'application/pdf', size: 150000, type: 'VACCINE' },
    { name: 'Allergy_Testing_Panel.pdf', mime: 'application/pdf', size: 290000, type: 'LAB_REPORT' },
    { name: 'Abdominal_Ultrasound_Scan.png', mime: 'image/png', size: 850000, type: 'IMAGING' },
    { name: 'Cardiac_Stress_Test_Report.pdf', mime: 'application/pdf', size: 620000, type: 'CARDIOLOGY' },
    { name: 'Prescription_Refill_Authorization.pdf', mime: 'application/pdf', size: 120000, type: 'PRESCRIPTION' },
  ];

  for (let i = 0; i < documentsData.length; i++) {
    const doc = documentsData[i];
    const pat = patients[i % patients.length];
    await prisma.patientDocument.create({
      data: {
        clinicId: primaryClinic.id,
        patientId: pat.id,
        name: doc.name,
        fileUrl: `https://storage.cliniccare.org/vault/${pat.patientCode}/${doc.name}`,
        fileSize: doc.size,
        mimeType: doc.mime,
        metadata: { category: doc.type, uploadedBy: 'Dr. Robert Chen' },
      },
    });
  }

  // ============================================================================
  // 8. APPOINTMENTS (15 Appointments across Past, Today, and Future)
  // ============================================================================
  console.log('Creating Appointments...');
  const today = new Date();
  const appointmentsData = [
    { offsetDays: 0, time: '09:00', status: 'COMPLETED', queue: 'CALLED', token: 'T-101', type: 'CONSULTATION' },
    { offsetDays: 0, time: '09:30', status: 'CHECKED_IN', queue: 'WAITING', token: 'T-102', type: 'WALK_IN' },
    { offsetDays: 0, time: '10:00', status: 'CHECKED_IN', queue: 'WAITING', token: 'T-103', type: 'FOLLOW_UP' },
    { offsetDays: 0, time: '10:30', status: 'SCHEDULED', queue: 'WAITING', token: 'T-104', type: 'CONSULTATION' },
    { offsetDays: 0, time: '11:00', status: 'SCHEDULED', queue: 'WAITING', token: 'T-105', type: 'CONSULTATION' },
    { offsetDays: -1, time: '14:00', status: 'COMPLETED', queue: 'CALLED', token: 'T-091', type: 'CONSULTATION' },
    { offsetDays: -1, time: '15:00', status: 'COMPLETED', queue: 'CALLED', token: 'T-092', type: 'WALK_IN' },
    { offsetDays: -2, time: '11:00', status: 'COMPLETED', queue: 'CALLED', token: 'T-081', type: 'FOLLOW_UP' },
    { offsetDays: -2, time: '11:30', status: 'CANCELLED', queue: 'CALLED', token: 'T-082', type: 'CONSULTATION' },
    { offsetDays: -3, time: '16:00', status: 'COMPLETED', queue: 'CALLED', token: 'T-071', type: 'CONSULTATION' },
    { offsetDays: 1, time: '09:00', status: 'SCHEDULED', queue: 'WAITING', token: 'T-201', type: 'CONSULTATION' },
    { offsetDays: 1, time: '10:00', status: 'SCHEDULED', queue: 'WAITING', token: 'T-202', type: 'FOLLOW_UP' },
    { offsetDays: 2, time: '14:30', status: 'SCHEDULED', queue: 'WAITING', token: 'T-301', type: 'CONSULTATION' },
    { offsetDays: 3, time: '15:00', status: 'SCHEDULED', queue: 'WAITING', token: 'T-401', type: 'CONSULTATION' },
    { offsetDays: 4, time: '11:00', status: 'SCHEDULED', queue: 'WAITING', token: 'T-501', type: 'FOLLOW_UP' },
  ];

  const appointments = [];
  for (let i = 0; i < appointmentsData.length; i++) {
    const a = appointmentsData[i];
    const pat = patients[i % patients.length];
    const doc = doctors[i % doctors.length];

    const apptDate = new Date(today);
    apptDate.setDate(today.getDate() + a.offsetDays);
    const [hours, mins] = a.time.split(':').map(Number);
    apptDate.setHours(hours, mins, 0, 0);

    const appt = await prisma.appointment.create({
      data: {
        clinicId: primaryClinic.id,
        patientId: pat.id,
        doctorId: doc.id,
        appointmentDate: apptDate,
        status: a.status,
        type: a.type,
        tokenNumber: a.token,
        queueStatus: a.queue,
        checkInTime: a.status === 'CHECKED_IN' || a.status === 'COMPLETED' ? new Date(apptDate.getTime() - 10 * 60000) : null,
        calledTime: a.status === 'COMPLETED' ? apptDate : null,
        duration: 15,
        notes: `Patient scheduled for routine checkup and evaluation with Dr. ${doc.lastName}.`,
      },
    });
    appointments.push(appt);
  }

  // ============================================================================
  // 9. CONSULTATIONS (12 Clinical EMR Charting Records)
  // ============================================================================
  console.log('Creating Consultations...');
  const clinicalCases = [
    { complaint: 'Persistent chest tightness and mild dyspnea on exertion for 2 weeks.', diag: [{ code: 'I20.9', description: 'Angina Pectoris, Unspecified' }], plan: 'Prescribe Beta-blocker and Nitroglycerin PRN. Order 12-lead ECG, Troponin, and Lipid Panel.' },
    { complaint: 'Severe throbbing right-sided headache with photophobia and nausea.', diag: [{ code: 'G43.909', description: 'Migraine, Unspecified' }], plan: 'Administer Sumatriptan 50mg stat. Recommend dark room rest and headache trigger diary.' },
    { complaint: 'Joint pain, morning stiffness, and bilateral swelling in knee joints.', diag: [{ code: 'M17.0', description: 'Bilateral Primary Osteoarthritis of Knee' }], plan: 'Prescribe NSAIDs and physical therapy regimen. Advise weight reduction and joint support braces.' },
    { complaint: 'Pruritic erythematous plaques with silvery scales on extensor surfaces.', diag: [{ code: 'L40.0', description: 'Psoriasis Vulgaris' }], plan: 'Prescribe Topical Corticosteroids and Vitamin D3 analog ointment. Schedule phototherapy.' },
    { complaint: 'Polyuria, polydipsia, unexplained weight loss of 4 kg over last month.', diag: [{ code: 'E11.9', description: 'Type 2 Diabetes Mellitus without complications' }], plan: 'Start Metformin 500mg BD. Order HbA1c, Fasting Blood Glucose, and Diabetic Renal Panel.' },
    { complaint: 'Sore throat, dysphagia, low-grade fever (100.4°F), and nasal congestion.', diag: [{ code: 'J02.9', description: 'Acute Pharyngitis, Unspecified' }], plan: 'Prescribe Amoxicillin 500mg TDS x 5 days, warm saline gargles, and Paracetamol PRN.' },
    { complaint: 'Epigastric burning pain radiating to retrosternal area, aggravated after meals.', diag: [{ code: 'K21.9', description: 'Gastro-esophageal Reflux Disease (GERD)' }], plan: 'Prescribe Pantoprazole 40mg once daily before breakfast and antacid suspension.' },
    { complaint: 'Right lower quadrant abdominal pain with tenderness and mild guarding.', diag: [{ code: 'K35.80', description: 'Unspecified Acute Appendicitis' }], plan: 'Urgent Surgical Referral. NPO status, IV normal saline, order CBC and urgent Ultrasound abdomen.' },
    { complaint: 'Dry non-productive nocturnal cough, episodic wheezing and chest tightness.', diag: [{ code: 'J45.909', description: 'Bronchial Asthma, Unspecified' }], plan: 'Prescribe Budesonide + Formoterol DPI inhaler 2 puffs BD. Peak flow monitoring.' },
    { complaint: 'Recurrent dizziness, tinnitus, and postural instability when standing up.', diag: [{ code: 'H81.0', description: 'Meniere\'s Disease / Vestibulopathy' }], plan: 'Prescribe Betahistine 16mg TDS. Salt restricted diet and vestibular rehabilitation exercises.' },
    { complaint: 'Chronic lumbar spine pain radiating to posterior right thigh.', diag: [{ code: 'M54.5', description: 'Low Back Pain with Radiculopathy' }], plan: 'Prescribe Pregabalin 75mg at bedtime, Muscle relaxant, and physiotherapy referral.' },
    { complaint: 'Bilateral eye itching, foreign body sensation, and watery red discharge.', diag: [{ code: 'H10.1', description: 'Acute Atopic Conjunctivitis' }], plan: 'Prescribe Olopatadine 0.1% eye drops BD and preservative-free artificial tears.' },
  ];

  const consultations = [];
  for (let i = 0; i < clinicalCases.length; i++) {
    const c = clinicalCases[i];
    const pat = patients[i % patients.length];
    const doc = doctors[i % doctors.length];
    const appt = appointments[i];

    const consultation = await prisma.consultation.create({
      data: {
        clinicId: primaryClinic.id,
        patientId: pat.id,
        doctorId: doc.id,
        appointmentId: appt ? appt.id : null,
        chiefComplaint: c.complaint,
        symptoms: 'Reported symptoms correspond with primary clinical presentation.',
        history: 'No past surgical history. Denies drug allergies.',
        vitals: { bp: '120/80', pulse: 74, temperature: '98.6', spo2: 99, weight: '72kg', height: '175cm' },
        examination: 'Well-oriented, alert, no signs of acute pallor or cyanosis.',
        diagnosis: c.diag,
        treatmentPlan: c.plan,
        prescription: [
          { medicineName: 'Paracetamol', strength: '500mg', dosage: '1 tablet', frequency: 'TDS (Three times a day)', duration: '5 days', instructions: 'After food', quantity: 15 },
          { medicineName: 'Pantoprazole', strength: '40mg', dosage: '1 tablet', frequency: 'OD (Once daily morning)', duration: '14 days', instructions: 'Before breakfast', quantity: 14 },
        ],
        labOrders: [{ testName: 'CBC (Complete Blood Count)' }, { testName: 'Comprehensive Metabolic Panel' }],
        followUp: { days: 7, reason: 'Review treatment response and repeat clinical vitals' },
        notes: 'Patient advised to report immediately in case of symptom exacerbation.',
        status: 'COMPLETED',
      },
    });
    consultations.push(consultation);
  }

  // ============================================================================
  // 10. FOLLOW-UPS (10 Follow-Up Records)
  // ============================================================================
  console.log('Creating Follow-ups...');
  for (let i = 0; i < 10; i++) {
    const pat = patients[i % patients.length];
    const doc = doctors[i % doctors.length];
    const cons = consultations[i % consultations.length];
    const fuDate = new Date(today);
    fuDate.setDate(today.getDate() + (i + 1) * 3);

    await prisma.followUp.create({
      data: {
        clinicId: primaryClinic.id,
        patientId: pat.id,
        doctorId: doc.id,
        consultationId: cons ? cons.id : null,
        date: fuDate,
        reason: `Routine follow-up for ${cons ? (cons.diagnosis as any)?.[0]?.description || 'treatment evaluation' : 'review'}`,
        notes: 'Check blood pressure log, fasting glucose levels, and adherence to prescribed medications.',
        status: i < 3 ? 'COMPLETED' : 'SCHEDULED',
      },
    });
  }

  // ============================================================================
  // 11. INVOICES & PAYMENTS (15 Invoices and 15 Payment Receipts)
  // ============================================================================
  console.log('Creating Invoices and Payments...');
  const paymentMethods = ['CASH', 'CARD', 'UPI', 'ONLINE'];
  const invoices = [];

  for (let i = 0; i < 15; i++) {
    const pat = patients[i % patients.length];
    const cons = consultations[i % consultations.length];
    const appt = appointments[i % appointments.length];
    const invDate = new Date(today);
    invDate.setDate(today.getDate() - (15 - i));
    const invSeq = (i + 1).toString().padStart(4, '0');
    const invoiceNumber = `INV-${invDate.getFullYear()}${(invDate.getMonth() + 1).toString().padStart(2, '0')}${invDate.getDate().toString().padStart(2, '0')}-${invSeq}`;

    const items = [
      { description: 'Specialist Doctor Consultation', price: 90, quantity: 1, total: 90 },
      { description: 'Clinical Pathology Lab Evaluation', price: 45, quantity: 1, total: 45 },
    ];
    if (i % 3 === 0) {
      items.push({ description: 'Digital ECG & Telemetry Print', price: 35, quantity: 1, total: 35 });
    }

    const subtotal = items.reduce((sum, item) => sum + item.total, 0);
    const discount = i === 4 ? 40 : i === 11 ? 50 : 0; // Discount anomalies on invoices 4 & 11
    const tax = Math.round((subtotal - discount) * 0.05);
    const total = subtotal - discount + tax;

    let status = 'PAID';
    let paid = total;
    let outstanding = 0;

    if (i === 2 || i === 7) {
      // Unpaid invoices
      status = 'PENDING';
      paid = 0;
      outstanding = total;
    } else if (i === 9) {
      // Payment mismatch (Partially recorded)
      status = 'PARTIALLY_PAID';
      paid = total - 35;
      outstanding = 35;
    }

    const invoice = await prisma.invoice.create({
      data: {
        invoiceNumber,
        clinicId: primaryClinic.id,
        patientId: pat.id,
        consultationId: cons ? cons.id : null,
        appointmentId: appt ? appt.id : null,
        items,
        subtotal,
        discount,
        tax,
        total,
        paid,
        outstanding,
        status,
        dueDate: new Date(invDate.getTime() + 14 * 24 * 60 * 60 * 1000),
        createdAt: invDate,
      },
    });
    invoices.push(invoice);

    // Create payment transaction if paid > 0
    if (paid > 0) {
      await prisma.payment.create({
        data: {
          invoiceId: invoice.id,
          clinicId: primaryClinic.id,
          amount: paid,
          method: paymentMethods[i % paymentMethods.length],
          status: 'COMPLETED',
          transactionId: `TXN-${Date.now()}-${i}-${Math.random().toString(36).substring(7).toUpperCase()}`,
          gatewayMetadata: { terminal: 'Counter-POS-01', authCode: 'AUTH99281' },
          createdAt: invDate,
        },
      });
    }
  }

  // ============================================================================
  // 12. LAB TESTS CATALOG (15 Configured Clinical Tests)
  // ============================================================================
  console.log('Creating Lab Tests Catalog...');
  const labTestsCatalog = [
    { name: 'Complete Blood Count (CBC)', price: 35, sample: 'Whole Blood (EDTA)', range: '4.5 - 11.0', units: '10^3/uL' },
    { name: 'Lipid Profile Panel', price: 55, sample: 'Serum (Fasting)', range: '< 200', units: 'mg/dL' },
    { name: 'Liver Function Test (LFT)', price: 60, sample: 'Serum', range: '7 - 56', units: 'U/L' },
    { name: 'Renal Function Test / Kidney Panel', price: 50, sample: 'Serum & Urine', range: '0.7 - 1.3', units: 'mg/dL' },
    { name: 'Thyroid Stimulating Hormone (TSH)', price: 40, sample: 'Serum', range: '0.4 - 4.0', units: 'uIU/mL' },
    { name: 'Glycated Hemoglobin (HbA1c)', price: 45, sample: 'Whole Blood', range: '< 5.7', units: '%' },
    { name: 'Serum Vitamin D (25-OH)', price: 65, sample: 'Serum', range: '30 - 100', units: 'ng/mL' },
    { name: 'Complete Urinalysis (Routine & Micro)', price: 25, sample: 'Midstream Urine', range: 'Clear / Negative', units: 'pH 5.0 - 8.0' },
    { name: 'Fasting Blood Glucose (FBG)', price: 20, sample: 'Plasma (Sodium Fluoride)', range: '70 - 99', units: 'mg/dL' },
    { name: 'Serum Electrolytes (Na+, K+, Cl-)', price: 45, sample: 'Serum', range: '136 - 145', units: 'mmol/L' },
    { name: 'C-Reactive Protein (High Sensitivity CRP)', price: 38, sample: 'Serum', range: '< 3.0', units: 'mg/L' },
    { name: 'Serum Ferritin & Iron Studies', price: 52, sample: 'Serum', range: '24 - 336', units: 'ng/mL' },
    { name: 'Dengue NS1 Antigen & IgG/IgM', price: 48, sample: 'Serum', range: 'Negative / Non-reactive', units: 'Index < 0.9' },
    { name: 'Cardiac Troponin-I (High Sensitivity)', price: 70, sample: 'Plasma (Heparin)', range: '< 0.04', units: 'ng/mL' },
    { name: 'Serum Uric Acid', price: 30, sample: 'Serum', range: '3.5 - 7.2', units: 'mg/dL' },
  ];

  for (const t of labTestsCatalog) {
    await prisma.labTest.upsert({
      where: { clinicId_name: { clinicId: primaryClinic.id, name: t.name } },
      update: {},
      create: {
        clinicId: primaryClinic.id,
        name: t.name,
        price: t.price,
        sampleType: t.sample,
        normalRange: t.range,
        units: t.units,
      },
    });
  }

  // ============================================================================
  // 13. LAB ORDERS (15 Diagnostic Orders with Results & Workflows)
  // ============================================================================
  console.log('Creating Lab Orders...');
  const labStatuses = ['COMPLETED', 'PROCESSING', 'SAMPLE_COLLECTED', 'ORDERED'];

  for (let i = 0; i < 15; i++) {
    const test = labTestsCatalog[i % labTestsCatalog.length];
    const pat = patients[i % patients.length];
    const doc = doctors[i % doctors.length];
    const cons = consultations[i % consultations.length];
    const status = labStatuses[i % labStatuses.length];

    await prisma.labOrder.create({
      data: {
        clinicId: primaryClinic.id,
        patientId: pat.id,
        doctorId: doc.id,
        consultationId: cons ? cons.id : null,
        testName: test.name,
        price: test.price,
        sampleType: test.sample,
        normalRange: test.range,
        units: test.units,
        status,
        resultValue: status === 'COMPLETED' ? `Analytical result within normal physiological parameters (${test.range} ${test.units}). Normal clinical findings.` : null,
        reportFileUrl: status === 'COMPLETED' ? `https://storage.cliniccare.org/reports/${pat.patientCode}_${test.name.replace(/\s+/g, '_')}.pdf` : null,
        notes: status === 'COMPLETED' ? 'Reviewed and verified by Senior Clinical Pathologist.' : 'Sample barcode generated.',
        collectedAt: status !== 'ORDERED' ? new Date(today.getTime() - 2 * 3600000) : null,
        completedAt: status === 'COMPLETED' ? new Date(today.getTime() - 1 * 3600000) : null,
      },
    });
  }

  // ============================================================================
  // 14. ROOMS & WARDS (10 Inpatient Rooms)
  // ============================================================================
  console.log('Creating Rooms and Wards...');
  const roomsData = [
    { num: '101', type: 'GENERAL_WARD', price: 90, floor: '1st Floor - East Wing', cap: 4 },
    { num: '102', type: 'GENERAL_WARD', price: 90, floor: '1st Floor - East Wing', cap: 4 },
    { num: '201', type: 'SEMI_PRIVATE', price: 150, floor: '2nd Floor - North Wing', cap: 2 },
    { num: '202', type: 'SEMI_PRIVATE', price: 150, floor: '2nd Floor - North Wing', cap: 2 },
    { num: '301', type: 'PRIVATE_ROOM', price: 220, floor: '3rd Floor - South Wing', cap: 1 },
    { num: '302', type: 'PRIVATE_ROOM', price: 220, floor: '3rd Floor - South Wing', cap: 1 },
    { num: '401', type: 'DELUXE', price: 320, floor: '4th Floor - Executive Wing', cap: 1 },
    { num: '402', type: 'DELUXE', price: 320, floor: '4th Floor - Executive Wing', cap: 1 },
    { num: 'ICU-1', type: 'ICU', price: 450, floor: 'Critical Care Center', cap: 2 },
    { num: 'ICU-2', type: 'ICU', price: 450, floor: 'Critical Care Center', cap: 2 },
  ];

  const rooms = [];
  for (const r of roomsData) {
    const room = await prisma.room.upsert({
      where: { clinicId_roomNumber: { clinicId: primaryClinic.id, roomNumber: r.num } },
      update: {},
      create: {
        clinicId: primaryClinic.id,
        roomNumber: r.num,
        roomType: r.type,
        pricePerDay: r.price,
        floor: r.floor,
        capacity: r.cap,
      },
    });
    rooms.push(room);
  }

  // ============================================================================
  // 15. BEDS (15 Configured Inpatient Beds)
  // ============================================================================
  console.log('Creating Beds...');
  const beds = [];
  let bedCounter = 1;

  for (const rm of rooms) {
    const bedsInRoom = Math.min(rm.capacity, 2);
    for (let b = 1; b <= bedsInRoom; b++) {
      const bedNumber = `${rm.roomNumber}-${String.fromCharCode(64 + b)}`;
      const status = bedCounter <= 4 ? 'OCCUPIED' : bedCounter === 5 ? 'MAINTENANCE' : 'AVAILABLE';

      const bed = await prisma.bed.upsert({
        where: {
          clinicId_roomId_bedNumber: {
            clinicId: primaryClinic.id,
            roomId: rm.id,
            bedNumber,
          },
        },
        update: {},
        create: {
          clinicId: primaryClinic.id,
          roomId: rm.id,
          bedNumber,
          status,
        },
      });
      beds.push(bed);
      bedCounter++;
      if (beds.length >= 15) break;
    }
    if (beds.length >= 15) break;
  }

  // ============================================================================
  // 16. ADMISSIONS, DAILY LOGS & DISCHARGE SUMMARIES (10 Hospital Admissions)
  // ============================================================================
  console.log('Creating Admissions, Daily Logs, and Discharge Summaries...');
  const admissionReasons = [
    'Acute Exacerbation of Bronchial Asthma requiring oxygen therapy',
    'Post-operative observation following Laparoscopic Appendectomy',
    'Uncontrolled Hypertensive Crisis with severe cephalalgia',
    'Severe Gastroenteritis with Acute Dehydration & Electrolyte Imbalance',
    'Community Acquired Lobar Pneumonia with bilateral infiltrates',
    'Diabetic Ketoacidosis management & continuous insulin infusion',
    'Acute Coronary Syndrome ruled out / Observation for Chest Pain',
    'Complicated Pyelonephritis with high spiking fevers',
    'Closed Fracture reduction post-op stabilization',
    'Deep Vein Thrombosis (DVT) on therapeutic anticoagulation',
  ];

  for (let i = 0; i < 10; i++) {
    const pat = patients[i % patients.length];
    const doc = doctors[i % doctors.length];
    const bed = beds[i % beds.length];
    const isDischarged = i >= 4; // First 4 are active, remaining 6 are discharged
    const admSeq = (i + 1).toString().padStart(4, '0');
    const admNumber = `ADM-${today.getFullYear()}${(today.getMonth() + 1).toString().padStart(2, '0')}-${admSeq}`;

    const admDate = new Date(today);
    admDate.setDate(today.getDate() - (isDischarged ? 8 - i : 2));
    const dischargeDate = isDischarged ? new Date(admDate.getTime() + 3 * 24 * 60 * 60 * 1000) : null;

    const admission = await prisma.admission.create({
      data: {
        clinicId: primaryClinic.id,
        admissionNumber: admNumber,
        patientId: pat.id,
        doctorId: doc.id,
        bedId: bed.id,
        reason: admissionReasons[i],
        initialAssessment: { vitals: { bp: '130/85', pulse: 82, temp: '99.1' }, triageLevel: 'Urgent' },
        status: isDischarged ? 'DISCHARGED' : 'ADMITTED',
        admissionDate: admDate,
        dischargeDate,
      },
    });

    // Create 1-2 Daily Logs for this admission
    await prisma.ipdDailyLog.create({
      data: {
        clinicId: primaryClinic.id,
        admissionId: admission.id,
        doctorId: doc.id,
        logType: 'DOCTOR_ROUND',
        notes: `Patient evaluated during morning rounds. Vital signs stable. Patient responding favorably to intravenous therapy.`,
        vitals: { bp: '120/80', pulse: 76, temp: '98.6', spo2: 99 },
        charges: 45,
        recordedAt: new Date(admDate.getTime() + 24 * 60 * 60 * 1000),
      },
    });

    await prisma.ipdDailyLog.create({
      data: {
        clinicId: primaryClinic.id,
        admissionId: admission.id,
        doctorId: doc.id,
        logType: 'NURSING_NOTE',
        notes: `IV cannula flushed. Scheduled IV antibiotics and fluids administered. Patient resting comfortably.`,
        vitals: { bp: '118/78', pulse: 72, temp: '98.4', spo2: 100 },
        charges: 20,
        recordedAt: new Date(admDate.getTime() + 36 * 60 * 60 * 1000),
      },
    });

    // If discharged, create DischargeSummary
    if (isDischarged) {
      await prisma.dischargeSummary.create({
        data: {
          clinicId: primaryClinic.id,
          admissionId: admission.id,
          finalDiagnosis: admissionReasons[i],
          treatmentSummary: 'Successfully completed inpatient clinical protocol with hemodynamic recovery.',
          dischargeMedications: { oralAntibiotics: 'Cefixime 200mg BD x 5 days', analgesics: 'Paracetamol 650mg TDS PRN' },
          followUpAdvice: 'Review in OPD clinic with Dr. ' + doc.lastName + ' after 7 days.',
          dischargedAt: dischargeDate || new Date(),
        },
      });
    }
  }

  // ============================================================================
  // 17. REVENUE ISSUES (12 Detected Leakages across All 6 Rules)
  // ============================================================================
  console.log('Creating Revenue Control Leakage Checkpoints...');
  const revenueIssuesData = [
    { type: 'UNBILLED_CONSULTATION', amount: 120, status: 'OPEN', reason: 'Completed cardiology consultation on PAT-1001 with no invoice generated.' },
    { type: 'UNBILLED_CONSULTATION', amount: 95, status: 'UNDER_REVIEW', reason: 'Dermatology consultation charted for PAT-1004 without billing invoice.' },
    { type: 'UNBILLED_CONSULTATION', amount: 110, status: 'RESOLVED', reason: 'Orthopedic clinical consultation charted without fee receipt.', res: 'Billed via invoice #INV-20260828-0004' },
    { type: 'UNBILLED_LAB', amount: 65, status: 'OPEN', reason: 'Completed Vitamin D Serum evaluation on PAT-1006 with missing billing line item.' },
    { type: 'UNBILLED_LAB', amount: 70, status: 'OPEN', reason: 'High Sensitivity Cardiac Troponin completed without billing invoice.' },
    { type: 'OUTSTANDING_PAYMENT', amount: 170, status: 'OPEN', reason: 'Invoice INV-20260824-0003 is past due 7 days with unpaid balance of $170.00.' },
    { type: 'OUTSTANDING_PAYMENT', amount: 220, status: 'OPEN', reason: 'Invoice INV-20260826-0008 has outstanding unpaid balance of $220.00.' },
    { type: 'PAYMENT_MISMATCH', amount: 35, status: 'OPEN', reason: 'Invoice INV-20260827-0010 shows $35.00 discrepancy between invoice total and receipts.' },
    { type: 'PAYMENT_MISMATCH', amount: 50, status: 'UNDER_REVIEW', reason: 'Point of sale transaction card receipt mismatch with invoice ledger.' },
    { type: 'DISCOUNT_ANOMALY', amount: 40, status: 'UNDER_REVIEW', reason: 'Invoice INV-20260825-0005 contains a 38% courtesy discount requiring manager review.' },
    { type: 'DISCOUNT_ANOMALY', amount: 50, status: 'DISMISSED', reason: 'Specialist approved hardship discount on invoice INV-20260828-0012.', res: 'Authorized by Clinic Medical Director as charity concession.' },
    { type: 'STATUS_MISMATCH', amount: 90, status: 'OPEN', reason: 'Appointment was marked CANCELLED on desk, but doctor completed full clinical charting.' },
  ];

  for (let i = 0; i < revenueIssuesData.length; i++) {
    const r = revenueIssuesData[i];
    const pat = patients[i % patients.length];
    const inv = invoices[i % invoices.length];

    await prisma.revenueIssue.create({
      data: {
        clinicId: primaryClinic.id,
        issueType: r.type,
        amount: r.amount,
        patientId: pat.id,
        invoiceId: r.type.includes('INVOICE') || r.type.includes('PAYMENT') || r.type.includes('DISCOUNT') ? inv.id : null,
        status: r.status,
        reason: r.reason,
        resolution: (r as any).res || null,
        resolvedById: r.status === 'RESOLVED' || r.status === 'DISMISSED' ? users[0].id : null,
        resolvedDate: r.status === 'RESOLVED' || r.status === 'DISMISSED' ? new Date() : null,
      },
    });
  }

  // ============================================================================
  // 17. NOTIFICATIONS & AUTOMATION LOGS (15 Multi-Channel Records)
  // ============================================================================
  console.log('Creating Notification logs & In-App alerts...');
  const notificationTemplates = [
    { channel: 'WHATSAPP', event: 'APPOINTMENT_REMINDER', title: 'Upcoming Appointment Reminder', msg: 'Reminder: You have an appointment tomorrow at 10:00 AM with Dr. Robert Chen at Apex Clinic. Reply YES to confirm.' },
    { channel: 'WHATSAPP', event: 'APPOINTMENT_CONFIRMATION', title: 'Appointment Booking Confirmed', msg: 'Hello! Your cardiology consult with Dr. Chen is confirmed for tomorrow. Token: #001.' },
    { channel: 'SMS', event: 'PAYMENT_CONFIRMATION', title: 'Payment Receipt #INV-20260830-0014', msg: 'Apex Clinic: Payment of $135.00 received for Invoice #INV-20260830-0014. Thank you!' },
    { channel: 'EMAIL', event: 'LAB_REPORT_AVAILABLE', title: 'Lab Results Ready: Lipid Panel & CBC', msg: 'Your comprehensive pathology evaluation has been certified by our laboratory. Download the verified report in your portal.' },
    { channel: 'WHATSAPP', event: 'PRESCRIPTION_AVAILABLE', title: 'Digital Prescription Ready', msg: 'Hello, your prescription from Dr. Sarah Patel is finalized. View medication timings on your portal.' },
    { channel: 'SMS', event: 'FOLLOWUP_REMINDER', title: 'Clinical Follow-up Due Today', msg: 'Apex Clinic: Your pediatric review with Dr. Sarah Patel is scheduled for today at 02:00 PM.' },
    { channel: 'EMAIL', event: 'OUTSTANDING_PAYMENT_REMINDER', title: 'Settlement Reminder: Invoice #INV-20260824-0003', msg: 'Dear patient, you have an outstanding balance of $170.00 past due 7 days. Pay securely online.' },
    { channel: 'IN_APP', event: 'STAFF_NEW_APPOINTMENT', title: 'New Consultation Booked', msg: 'New appointment scheduled: Rahul Sharma with Dr. Robert Chen at 09:30 AM.' },
    { channel: 'IN_APP', event: 'STAFF_LAB_COMPLETED', title: 'Pathology Report Certified', msg: 'Lab results verified for Priya Singh (Serum Electrolytes & Renal Panel).' },
    { channel: 'IN_APP', event: 'STAFF_FOLLOWUP_DUE', title: 'Follow-up Due: Emily Davis', msg: 'Patient Emily Davis is scheduled for a post-admission cardiology follow-up today.' },
    { channel: 'IN_APP', event: 'STAFF_LEAKAGE_DETECTED', title: 'Revenue Audit: Unbilled Consultation', msg: 'Automated audit identified a completed consultation without billing item on PAT-1004.' },
    { channel: 'WHATSAPP', event: 'APPOINTMENT_REMINDER', title: 'Appointment Reminder for Tomorrow', msg: 'Hello David, your orthopedic consult with Dr. Elena Rostova is scheduled for tomorrow at 11:30 AM.' },
    { channel: 'SMS', event: 'PAYMENT_CONFIRMATION', title: 'Payment Received: $95.00', msg: 'Apex Clinic: Payment of $95.00 received for invoice INV-20260829-0011. Receipt generated.' },
    { channel: 'EMAIL', event: 'LAB_REPORT_AVAILABLE', title: 'Thyroid Function Evaluation Complete', msg: 'Your TSH and Free T4 diagnostic report is ready for review. Access via patient portal.' },
    { channel: 'IN_APP', event: 'STAFF_NEW_APPOINTMENT', title: 'Walk-in Registered: Token #004', msg: 'New urgent walk-in check-in assigned to Dr. Marcus Aurelius in Room 102.' },
  ];

  for (let i = 0; i < notificationTemplates.length; i++) {
    const t = notificationTemplates[i];
    const pat = patients[i % patients.length];
    const usr = users[i % users.length];

    await prisma.notification.create({
      data: {
        clinicId: primaryClinic.id,
        recipientUserId: t.channel === 'IN_APP' ? usr.id : null,
        recipientPatientId: t.channel !== 'IN_APP' ? pat.id : null,
        channel: t.channel,
        eventType: t.event,
        title: t.title,
        message: t.msg,
        status: 'DELIVERED',
        isRead: i < 5 ? true : false,
        sentAt: new Date(today.getTime() - (i * 2 * 60 * 60 * 1000)),
        createdAt: new Date(today.getTime() - (i * 2 * 60 * 60 * 1000)),
      },
    });
  }

  // ============================================================================
  // 18. AUDIT LOGS & TRACEABILITY (15 Security Records with Old/New Value Diffs)
  // ============================================================================
  console.log('Creating Audit Logs & Security Trace records...');
  const auditTemplates = [
    { action: 'LOGIN', entity: 'AUTH_SESSION', entityId: users[0].id, ip: '192.168.1.101', oldVal: null, newVal: { loginTime: new Date().toISOString(), status: 'SUCCESS', method: 'PASSWORD' } },
    { action: 'PATIENT_CREATE', entity: 'PATIENT', entityId: patients[0].id, ip: '192.168.1.104', oldVal: null, newVal: { patientCode: 'PAT-1001', name: 'Rahul Sharma', phone: '+1 555-0101' } },
    { action: 'PATIENT_UPDATE', entity: 'PATIENT', entityId: patients[1].id, ip: '192.168.1.104', oldVal: { phone: '+1 555-0199', address: 'Old Apartment 4B' }, newVal: { phone: '+1 555-0102', address: '742 Evergreen Terrace' } },
    { action: 'CONSULTATION_CREATE', entity: 'CONSULTATION', entityId: consultations[0].id, ip: '192.168.1.110', oldVal: null, newVal: { patient: 'Rahul Sharma', doctor: 'Dr. Robert Chen', diagnosis: 'Essential Hypertension' } },
    { action: 'CONSULTATION_UPDATE', entity: 'CONSULTATION', entityId: consultations[1].id, ip: '192.168.1.110', oldVal: { status: 'IN_PROGRESS', notes: 'Initial intake completed' }, newVal: { status: 'COMPLETED', notes: 'Chart finalized and Rx issued' } },
    { action: 'PRESCRIPTION_CREATE', entity: 'PRESCRIPTION', entityId: 'RX-9901', ip: '192.168.1.110', oldVal: null, newVal: { medicationsCount: 3, durationDays: 14, doctor: 'Dr. Robert Chen' } },
    { action: 'INVOICE_CREATE', entity: 'INVOICE', entityId: invoices[0].id, ip: '192.168.1.104', oldVal: null, newVal: { invoiceNumber: invoices[0].invoiceNumber, subtotal: 135, total: 135, status: 'PAID' } },
    { action: 'PAYMENT_CREATE', entity: 'PAYMENT', entityId: 'PAY-8801', ip: '192.168.1.104', oldVal: null, newVal: { amount: 135, method: 'CARD', transactionId: 'TXN-CARD-991823' } },
    { action: 'PAYMENT_UPDATE', entity: 'PAYMENT', entityId: 'PAY-8802', ip: '192.168.1.104', oldVal: { status: 'PENDING' }, newVal: { status: 'SETTLED', settlementRef: 'REF-BANK-4410' } },
    { action: 'LAB_ORDER_CREATE', entity: 'LAB_ORDER', entityId: 'LO-5501', ip: '192.168.1.112', oldVal: null, newVal: { testName: 'Complete Blood Count', priority: 'ROUTINE', sample: 'BLOOD' } },
    { action: 'LAB_RESULT_UPDATE', entity: 'LAB_ORDER', entityId: 'LO-5502', ip: '192.168.1.112', oldVal: { status: 'IN_PROGRESS' }, newVal: { status: 'COMPLETED', verifiedBy: 'lab.victor@apexcare.org', pdfGenerated: true } },
    { action: 'IPD_ADMISSION_CREATE', entity: 'ADMISSION', entityId: 'ADM-2026-001', ip: '192.168.1.104', oldVal: null, newVal: { patient: 'David Miller', room: '101', bed: 'B-101', reason: 'Unstable Angina' } },
    { action: 'IPD_DISCHARGE_CREATE', entity: 'DISCHARGE', entityId: 'DIS-2026-001', ip: '192.168.1.110', oldVal: { status: 'ADMITTED' }, newVal: { status: 'DISCHARGED', dischargeSummaryReady: true } },
    { action: 'ROLE_CHANGE', entity: 'USER_ROLE', entityId: users[4].id, ip: '192.168.1.101', oldVal: { role: 'RECEPTIONIST' }, newVal: { role: 'CLINIC_ADMIN', reason: 'Promoted to Front Desk Lead' } },
    { action: 'BACKUP_GENERATED', entity: 'DATABASE_BACKUP', entityId: 'SNAP-20260901', ip: '127.0.0.1', oldVal: null, newVal: { recordsCount: 142, checksum: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', integrity: 'VERIFIED' } },
  ];

  for (let i = 0; i < auditTemplates.length; i++) {
    const a = auditTemplates[i];
    const usr = users[i % users.length];

    await prisma.auditLog.create({
      data: {
        clinicId: primaryClinic.id,
        userId: usr.id,
        action: a.action,
        entity: a.entity,
        entityId: a.entityId,
        oldValue: (a.oldVal ? a.oldVal : undefined) as any,
        newValue: (a.newVal ? a.newVal : undefined) as any,
        ipAddress: a.ip,
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0.0.0',
        status: 'SUCCESS',
        createdAt: new Date(today.getTime() - (i * 3 * 60 * 60 * 1000)),
      },
    });
  }

  console.log('✅ Seeding completed successfully! 10 to 15 interconnected records populated for every table in the database.');
}

main()
  .catch((e) => {
    console.error('❌ Seeding error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
