import {
  IsEmail,
  IsNotEmpty,
  IsString,
  MinLength,
  MaxLength,
  IsOptional,
  IsBoolean,
  IsNumber,
  IsEnum,
  IsArray,
  Matches,
} from 'class-validator';
import { UserRole, VisitType, VisitReasonCode } from '../types';

export class LoginDto {
  @IsString({ message: 'Email, mobile number, or ID is required' })
  @IsNotEmpty({ message: 'Email, mobile number, or ID is required' })
  email!: string;

  @IsString()
  @IsNotEmpty({ message: 'Password is required' })
  @MinLength(6, { message: 'Password must be at least 6 characters' })
  password!: string;
}

export class RegisterClinicDto {
  @IsString()
  @IsNotEmpty({ message: 'Clinic name is required' })
  clinicName!: string;

  @IsEmail({}, { message: 'Invalid admin email address' })
  @IsNotEmpty({ message: 'Admin email is required' })
  adminEmail!: string;

  @IsString()
  @IsNotEmpty({ message: 'Admin password is required' })
  @MinLength(6, { message: 'Admin password must be at least 6 characters' })
  adminPassword!: string;

  @IsString()
  @IsNotEmpty({ message: 'First name is required' })
  firstName!: string;

  @IsString()
  @IsNotEmpty({ message: 'Last name is required' })
  lastName!: string;

  @IsOptional()
  @IsString()
  @Matches(/^[a-zA-Z0-9._-]+$/, {
    message:
      'Username may only contain letters, numbers, periods, dashes, and underscores',
  })
  username?: string;

  @IsOptional()
  @IsString()
  dateOfBirth?: string;

  @IsOptional()
  @IsNumber()
  age?: number;

  @IsOptional()
  @IsString()
  gender?: string;
}

export class RefreshTokenDto {
  @IsString()
  @IsNotEmpty({ message: 'Refresh token is required' })
  refreshToken!: string;
}

export class ChangePasswordDto {
  @IsString()
  @IsNotEmpty({ message: 'Old password is required' })
  oldPassword!: string;

  @IsString()
  @IsNotEmpty({ message: 'New password is required' })
  @MinLength(6, { message: 'New password must be at least 6 characters' })
  newPassword!: string;
}

export class ForgotPasswordDto {
  @IsEmail({}, { message: 'Invalid email address' })
  @IsNotEmpty({ message: 'Email is required' })
  email!: string;
}

export class ResetPasswordDto {
  @IsString()
  @IsNotEmpty({ message: 'Token is required' })
  token!: string;

  @IsString()
  @IsNotEmpty({ message: 'New password is required' })
  @MinLength(6, { message: 'New password must be at least 6 characters' })
  password!: string;
}

export class UpdateUserStatusDto {
  @IsBoolean({ message: 'isActive status must be a boolean' })
  @IsNotEmpty({ message: 'isActive is required' })
  isActive!: boolean;
}

export class UpdateProfileDto {
  @IsOptional()
  @IsString()
  @MaxLength(100, { message: 'First name cannot exceed 100 characters' })
  firstName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100, { message: 'Last name cannot exceed 100 characters' })
  lastName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30, { message: 'Phone number cannot exceed 30 characters' })
  phone?: string;

  @IsOptional()
  @IsString()
  avatarUrl?: string;

  @IsOptional()
  @IsString()
  dateOfBirth?: string;

  @IsOptional()
  @IsString()
  gender?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500, { message: 'Address cannot exceed 500 characters' })
  address?: string;
}

export class UpdateClinicDto {
  @IsString()
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  logoUrl?: string;

  @IsString()
  @IsOptional()
  address?: string;

  @IsString()
  @IsOptional()
  phone?: string;

  @IsEmail()
  @IsOptional()
  email?: string;

  @IsOptional()
  workingHours?: any;

  @IsArray()
  @IsOptional()
  holidays?: string[];

  @IsString()
  @IsOptional()
  timezone?: string;

  @IsOptional()
  consultationSettings?: any;

  @IsOptional()
  invoiceSettings?: any;

  @IsOptional()
  prescriptionSettings?: any;
}

export class CreateUserDto {
  @IsEmail({}, { message: 'Invalid email address' })
  @IsNotEmpty({ message: 'Email is required' })
  email!: string;

  @IsString()
  @IsNotEmpty({ message: 'Password is required' })
  @MinLength(6, { message: 'Password must be at least 6 characters' })
  password!: string;

  @IsString()
  @IsNotEmpty({ message: 'First name is required' })
  firstName!: string;

  @IsString()
  @IsNotEmpty({ message: 'Last name is required' })
  lastName!: string;

  @IsOptional()
  @IsString()
  @Matches(/^[a-zA-Z0-9._-]+$/, {
    message:
      'Username may only contain letters, numbers, periods, dashes, and underscores',
  })
  username?: string;

  @IsOptional()
  @IsString()
  dateOfBirth?: string;

  @IsOptional()
  @IsNumber()
  age?: number;

  @IsOptional()
  @IsString()
  gender?: string;

  @IsEnum(UserRole, { message: 'Invalid user role' })
  @IsNotEmpty({ message: 'Role is required' })
  role!: UserRole;

  @IsOptional()
  @IsString()
  clinicId?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsString()
  department?: string;

  @IsOptional()
  @IsString()
  jobTitle?: string;

  @IsOptional()
  @IsString()
  specialization?: string;

  @IsOptional()
  @IsString()
  registrationNumber?: string;

  @IsOptional()
  @IsNumber()
  consultationFee?: number;
}

// WHY: Structured payload for administrative user modification.
// Enforces that only permitted fields can be modified.
export class UpdateUserDto {
  @IsOptional()
  @IsString()
  @Matches(/^[a-zA-Z0-9._-]+$/, {
    message:
      'Username may only contain letters, numbers, periods, dashes, and underscores',
  })
  username?: string;

  @IsOptional()
  @IsString()
  dateOfBirth?: string;

  @IsOptional()
  @IsNumber()
  age?: number;

  @IsOptional()
  @IsString()
  gender?: string;

  @IsOptional()
  @IsString()
  firstName?: string;

  @IsOptional()
  @IsString()
  lastName?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsEnum(UserRole, { message: 'Invalid user role' })
  role?: UserRole;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsString()
  department?: string;

  @IsOptional()
  @IsString()
  jobTitle?: string;

  @IsOptional()
  @IsString()
  specialization?: string;

  @IsOptional()
  @IsString()
  registrationNumber?: string;

  @IsOptional()
  @IsNumber()
  consultationFee?: number;
}

// WHY: Allows clinic administrators to define custom classification tags.
export class CreateTagDto {
  @IsString()
  @IsNotEmpty({ message: 'Tag name is required' })
  name!: string;

  @IsOptional()
  @IsString()
  color?: string;
}

export class InviteUserDto {
  @IsEmail({}, { message: 'Invalid email address' })
  @IsNotEmpty({ message: 'Email is required' })
  email!: string;

  @IsEnum(UserRole, { message: 'Invalid user role' })
  @IsNotEmpty({ message: 'Role is required' })
  role!: UserRole;

  @IsOptional()
  @IsString()
  clinicId?: string;
}

export class AcceptInviteDto {
  @IsString()
  @IsNotEmpty({ message: 'Token is required' })
  token!: string;

  @IsString()
  @IsNotEmpty({ message: 'Password is required' })
  @MinLength(6, { message: 'Password must be at least 6 characters' })
  password!: string;

  @IsString()
  @IsNotEmpty({ message: 'First name is required' })
  firstName!: string;

  @IsString()
  @IsNotEmpty({ message: 'Last name is required' })
  lastName!: string;

  @IsOptional()
  @IsString()
  @Matches(/^[a-zA-Z0-9._-]+$/, {
    message:
      'Username may only contain letters, numbers, periods, dashes, and underscores',
  })
  username?: string;

  @IsOptional()
  @IsString()
  dateOfBirth?: string;

  @IsOptional()
  @IsNumber()
  age?: number;

  @IsOptional()
  @IsString()
  gender?: string;
}

export class UpdateDoctorProfileDto {
  @IsString()
  @IsNotEmpty({ message: 'Specialization is required' })
  specialization!: string;

  @IsString()
  @IsNotEmpty({ message: 'Registration number is required' })
  registrationNumber!: string;

  @IsNumber({}, { message: 'Fee must be a number' })
  @IsNotEmpty({ message: 'Consultation fee is required' })
  consultationFee!: number;

  @IsArray({ message: 'Availability must be an array of slots' })
  @IsNotEmpty({ message: 'Availability is required' })
  availability!: any[];

  @IsOptional()
  schedule?: any;

  @IsOptional()
  breaks?: any;

  @IsOptional()
  leaves?: any;
}

export class UpdateStaffProfileDto {
  @IsString()
  @IsOptional()
  department?: string;

  @IsString()
  @IsOptional()
  jobTitle?: string;
}

export class CreatePatientDto {
  @IsString()
  @IsNotEmpty({ message: 'First name is required' })
  firstName!: string;

  @IsString()
  @IsNotEmpty({ message: 'Last name is required' })
  lastName!: string;

  @IsString()
  @IsNotEmpty({ message: 'Phone number is required' })
  phone!: string;

  @IsEmail({}, { message: 'Invalid email address' })
  @IsOptional()
  email?: string;

  @IsString()
  @IsNotEmpty({ message: 'Date of birth is required' })
  dateOfBirth!: string;

  @IsString()
  @IsNotEmpty({ message: 'Gender is required' })
  gender!: string;

  @IsString()
  @IsOptional()
  address?: string;

  @IsOptional()
  emergencyContact?: any;

  @IsOptional()
  demographics?: any;
}

export class UpdatePatientDto {
  @IsString()
  @IsOptional()
  firstName?: string;

  @IsString()
  @IsOptional()
  lastName?: string;

  @IsString()
  @IsOptional()
  phone?: string;

  @IsEmail()
  @IsOptional()
  email?: string;

  @IsString()
  @IsOptional()
  dateOfBirth?: string;

  @IsString()
  @IsOptional()
  gender?: string;

  @IsString()
  @IsOptional()
  address?: string;

  @IsOptional()
  emergencyContact?: any;

  @IsOptional()
  demographics?: any;
}

export class CreateDocumentDto {
  @IsString()
  @IsNotEmpty({ message: 'Document name is required' })
  name!: string;

  @IsString()
  @IsNotEmpty({ message: 'MIME type is required' })
  mimeType!: string;

  @IsNumber()
  @IsNotEmpty({ message: 'File size is required' })
  fileSize!: number;

  @IsString()
  @IsNotEmpty({ message: 'File data (base64) is required' })
  fileData!: string;

  @IsOptional()
  metadata?: any;
}

export class CreateAppointmentDto {
  @IsString()
  @IsNotEmpty({ message: 'Patient ID is required' })
  patientId!: string;

  @IsString()
  @IsNotEmpty({ message: 'Doctor ID is required' })
  doctorId!: string;

  @IsString()
  @IsNotEmpty({ message: 'Appointment date is required' })
  appointmentDate!: string;

  @IsString()
  @IsNotEmpty({ message: 'Appointment type is required' })
  type!: string;

  @IsNumber()
  @IsNotEmpty({ message: 'Duration is required' })
  duration!: number;

  @IsEnum(VisitType)
  @IsOptional()
  visitType?: string;

  @IsEnum(VisitReasonCode)
  @IsOptional()
  visitReason?: string;

  @IsString()
  @IsOptional()
  chiefComplaint?: string;

  @IsString()
  @IsOptional()
  notes?: string;
}

export class UpdateAppointmentDto {
  @IsString()
  @IsOptional()
  appointmentDate?: string;

  @IsString()
  @IsOptional()
  status?: string;

  @IsString()
  @IsOptional()
  type?: string;

  @IsEnum(VisitType)
  @IsOptional()
  visitType?: string;

  @IsEnum(VisitReasonCode)
  @IsOptional()
  visitReason?: string;

  @IsString()
  @IsOptional()
  chiefComplaint?: string;

  @IsBoolean()
  @IsOptional()
  isFreeFollowUp?: boolean;

  @IsNumber()
  @IsOptional()
  duration?: number;

  @IsString()
  @IsOptional()
  notes?: string;
}

export class WalkInCheckInDto {
  @IsString()
  @IsNotEmpty({ message: 'Patient ID is required' })
  patientId!: string;

  @IsString()
  @IsNotEmpty({ message: 'Doctor ID is required' })
  doctorId!: string;

  @IsEnum(VisitType)
  @IsOptional()
  visitType?: string;

  @IsEnum(VisitReasonCode)
  @IsOptional()
  visitReason?: string;

  @IsString()
  @IsOptional()
  chiefComplaint?: string;

  @IsString()
  @IsOptional()
  notes?: string;
}

export class QueueUpdateDto {
  @IsString()
  @IsNotEmpty({ message: 'Queue status is required' })
  queueStatus!: string;

  @IsNumber()
  @IsOptional()
  priority?: number;
}

export class StartConsultationDto {
  @IsString()
  @IsNotEmpty({ message: 'Patient ID is required' })
  patientId!: string;

  @IsString()
  @IsOptional()
  appointmentId?: string;
}

export class UpdateConsultationDto {
  @IsString()
  @IsOptional()
  chiefComplaint?: string;

  @IsString()
  @IsOptional()
  symptoms?: string;

  @IsString()
  @IsOptional()
  history?: string;

  @IsOptional()
  vitals?: any;

  @IsString()
  @IsOptional()
  examination?: string;

  @IsOptional()
  diagnosis?: any;

  @IsString()
  @IsOptional()
  treatmentPlan?: string;

  @IsOptional()
  prescription?: any[];

  @IsOptional()
  labOrders?: any[];

  @IsOptional()
  followUp?: any;

  @IsString()
  @IsOptional()
  notes?: string;
}

export class CreateFollowUpDto {
  @IsString()
  @IsNotEmpty({ message: 'Patient ID is required' })
  patientId!: string;

  @IsString()
  @IsNotEmpty({ message: 'Doctor ID is required' })
  doctorId!: string;

  @IsString()
  @IsOptional()
  consultationId?: string;

  @IsString()
  @IsNotEmpty({ message: 'Follow-up date is required' })
  date!: string;

  @IsString()
  @IsOptional()
  reason?: string;

  @IsString()
  @IsOptional()
  notes?: string;

  @IsString()
  @IsOptional()
  status?: string;
}

export class UpdateFollowUpDto {
  @IsString()
  @IsOptional()
  date?: string;

  @IsString()
  @IsOptional()
  reason?: string;

  @IsString()
  @IsOptional()
  notes?: string;

  @IsString()
  @IsOptional()
  status?: string;
}

export class CreateInvoiceDto {
  @IsString()
  @IsNotEmpty({ message: 'Patient ID is required' })
  patientId!: string;

  @IsString()
  @IsOptional()
  appointmentId?: string;

  @IsString()
  @IsOptional()
  consultationId?: string;

  @IsArray()
  @IsNotEmpty({ message: 'Invoice items are required' })
  items!: any[];

  @IsNumber()
  @IsNotEmpty({ message: 'Subtotal is required' })
  subtotal!: number;

  @IsNumber()
  @IsOptional()
  discount?: number;

  @IsNumber()
  @IsOptional()
  tax?: number;

  @IsNumber()
  @IsNotEmpty({ message: 'Total is required' })
  total!: number;

  @IsString()
  @IsOptional()
  status?: string;

  @IsString()
  @IsOptional()
  dueDate?: string;
}

export class CreatePaymentDto {
  @IsNumber()
  @IsNotEmpty({ message: 'Amount is required' })
  amount!: number;

  @IsString()
  @IsNotEmpty({ message: 'Payment method is required' })
  method!: string;

  @IsString()
  @IsOptional()
  transactionId?: string;
}

export class VerifyPaymentDto {
  @IsString()
  @IsNotEmpty({ message: 'Order ID is required' })
  orderId!: string;

  @IsString()
  @IsNotEmpty({ message: 'Payment session ID is required' })
  paymentSessionId!: string;

  @IsString()
  @IsNotEmpty({ message: 'Status is required' })
  status!: string;

  @IsNumber()
  @IsNotEmpty({ message: 'Amount is required' })
  amount!: number;

  @IsString()
  @IsNotEmpty({ message: 'Signature is required' })
  signature!: string;
}

export class CreateLabTestDto {
  @IsString()
  @IsNotEmpty({ message: 'Test name is required' })
  name!: string;

  @IsNumber()
  @IsNotEmpty({ message: 'Price is required' })
  price!: number;

  @IsString()
  @IsNotEmpty({ message: 'Sample type is required' })
  sampleType!: string;

  @IsString()
  @IsNotEmpty({ message: 'Normal range is required' })
  normalRange!: string;

  @IsString()
  @IsNotEmpty({ message: 'Units is required' })
  units!: string;
}

export class CreateLabOrderDto {
  @IsString()
  @IsNotEmpty({ message: 'Patient ID is required' })
  patientId!: string;

  @IsString()
  @IsNotEmpty({ message: 'Test name is required' })
  testName!: string;

  @IsString()
  @IsOptional()
  consultationId?: string;
}

export class UpdateLabOrderDto {
  @IsString()
  @IsOptional()
  status?: string;

  @IsString()
  @IsOptional()
  resultValue?: string;

  @IsString()
  @IsOptional()
  reportFileUrl?: string;

  @IsString()
  @IsOptional()
  notes?: string;
}

export class CreateRoomDto {
  @IsString()
  @IsNotEmpty({ message: 'Room number is required' })
  roomNumber!: string;

  @IsString()
  @IsNotEmpty({ message: 'Room type is required' })
  roomType!: string;

  @IsNumber()
  @IsNotEmpty({ message: 'Price per day is required' })
  pricePerDay!: number;

  @IsString()
  @IsOptional()
  floor?: string;

  @IsNumber()
  @IsOptional()
  capacity?: number;
}

export class CreateBedDto {
  @IsString()
  @IsNotEmpty({ message: 'Bed number is required' })
  bedNumber!: string;

  @IsString()
  @IsNotEmpty({ message: 'Room ID is required' })
  roomId!: string;
}

export class UpdateBedStatusDto {
  @IsString()
  @IsNotEmpty({ message: 'Bed status is required' })
  status!: 'AVAILABLE' | 'OCCUPIED' | 'MAINTENANCE';
}

export class CreateAdmissionDto {
  @IsString()
  @IsNotEmpty({ message: 'Patient ID is required' })
  patientId!: string;

  @IsString()
  @IsNotEmpty({ message: 'Doctor ID is required' })
  doctorId!: string;

  @IsString()
  @IsNotEmpty({ message: 'Bed ID is required' })
  bedId!: string;

  @IsString()
  @IsNotEmpty({ message: 'Reason for admission is required' })
  reason!: string;

  @IsOptional()
  initialAssessment?: any;
}

export class CreateIpdDailyLogDto {
  @IsString()
  @IsNotEmpty({ message: 'Log type is required' })
  logType!: 'DOCTOR_ROUND' | 'NURSING_NOTE' | 'MEDICATION' | 'PROCEDURE';

  @IsString()
  @IsNotEmpty({ message: 'Notes content is required' })
  notes!: string;

  @IsOptional()
  vitals?: any;

  @IsNumber()
  @IsOptional()
  charges?: number;
}

export class DischargePatientDto {
  @IsString()
  @IsNotEmpty({ message: 'Final diagnosis is required' })
  finalDiagnosis!: string;

  @IsString()
  @IsNotEmpty({ message: 'Treatment summary is required' })
  treatmentSummary!: string;

  @IsOptional()
  dischargeMedications?: any;

  @IsString()
  @IsOptional()
  followUpAdvice?: string;

  @IsBoolean()
  @IsOptional()
  createInvoice?: boolean;
}

export class UpdateRevenueIssueDto {
  @IsString()
  @IsNotEmpty({ message: 'Issue status is required' })
  status!: 'OPEN' | 'UNDER_REVIEW' | 'RESOLVED' | 'DISMISSED';

  @IsString()
  @IsOptional()
  reason?: string;

  @IsString()
  @IsOptional()
  resolution?: string;
}

export class RunRevenueAuditDto {
  @IsNumber()
  @IsOptional()
  discountThresholdPercentage?: number;
}

export class SendNotificationDto {
  @IsString()
  @IsOptional()
  recipientUserId?: string;

  @IsString()
  @IsOptional()
  recipientPatientId?: string;

  @IsString()
  @IsNotEmpty({ message: 'Notification channel is required' })
  channel!: 'IN_APP' | 'EMAIL' | 'SMS' | 'WHATSAPP';

  @IsString()
  @IsNotEmpty({ message: 'Notification event type is required' })
  eventType!: string;

  @IsString()
  @IsNotEmpty({ message: 'Title is required' })
  title!: string;

  @IsString()
  @IsNotEmpty({ message: 'Message content is required' })
  message!: string;

  @IsOptional()
  metadata?: any;
}

export class TestDispatchNotificationDto {
  @IsString()
  @IsNotEmpty({ message: 'Channel is required' })
  channel!: 'IN_APP' | 'EMAIL' | 'SMS' | 'WHATSAPP';

  @IsString()
  @IsNotEmpty({ message: 'Recipient target is required' })
  recipient!: string;

  @IsString()
  @IsNotEmpty({ message: 'Event type is required' })
  eventType!: string;

  @IsString()
  @IsNotEmpty({ message: 'Message body is required' })
  message!: string;
}

export class GetReportQueryDto {
  @IsString()
  @IsOptional()
  period?: 'TODAY' | 'WEEK' | 'MONTH' | 'YEAR' | 'ALL' | 'CUSTOM';

  @IsString()
  @IsOptional()
  startDate?: string;

  @IsString()
  @IsOptional()
  endDate?: string;

  @IsString()
  @IsOptional()
  doctorId?: string;

  @IsString()
  @IsOptional()
  format?: 'JSON' | 'CSV';
}

export class GetAuditLogsQueryDto {
  @IsString()
  @IsOptional()
  period?: 'TODAY' | 'WEEK' | 'MONTH' | 'YEAR' | 'ALL' | 'CUSTOM';

  @IsString()
  @IsOptional()
  action?: string;

  @IsString()
  @IsOptional()
  entity?: string;

  @IsString()
  @IsOptional()
  userId?: string;

  @IsString()
  @IsOptional()
  search?: string;
}

export class TriggerBackupDto {
  @IsOptional()
  includeAuditLogs?: boolean;
}
