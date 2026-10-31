/**
 * Standardized Central Error Codes across all SaaS Modules
 */
export const ERROR_CODES = {
  // 1. General & System
  INTERNAL_SERVER_ERROR: 'SYS_INTERNAL_SERVER_ERROR',
  VALIDATION_FAILED: 'SYS_VALIDATION_FAILED',
  BAD_REQUEST: 'SYS_BAD_REQUEST',
  UNAUTHORIZED: 'SYS_UNAUTHORIZED',
  FORBIDDEN: 'SYS_FORBIDDEN',
  NOT_FOUND: 'SYS_NOT_FOUND',
  CONFLICT: 'SYS_CONFLICT',
  RATE_LIMIT_EXCEEDED: 'SYS_RATE_LIMIT_EXCEEDED',

  // 2. Auth & Tenant Security
  AUTH_INVALID_CREDENTIALS: 'AUTH_INVALID_CREDENTIALS',
  AUTH_TOKEN_EXPIRED: 'AUTH_TOKEN_EXPIRED',
  AUTH_TOKEN_INVALID: 'AUTH_TOKEN_INVALID',
  AUTH_USER_DISABLED: 'AUTH_USER_DISABLED',
  AUTH_USER_NOT_FOUND: 'AUTH_USER_NOT_FOUND',
  AUTH_EMAIL_ALREADY_EXISTS: 'AUTH_EMAIL_ALREADY_EXISTS',
  AUTH_INVITATION_EXPIRED: 'AUTH_INVITATION_EXPIRED',
  AUTH_INVITATION_INVALID: 'AUTH_INVITATION_INVALID',
  TENANT_ACCESS_DENIED: 'TENANT_ACCESS_DENIED',
  INSUFFICIENT_PERMISSIONS: 'INSUFFICIENT_PERMISSIONS',

  // 3. Patients & EMR
  PATIENT_NOT_FOUND: 'PATIENT_NOT_FOUND',
  PATIENT_ALREADY_EXISTS: 'PATIENT_ALREADY_EXISTS',
  PATIENT_DOCUMENT_UPLOAD_FAILED: 'PATIENT_DOCUMENT_UPLOAD_FAILED',
  PATIENT_DOCUMENT_NOT_FOUND: 'PATIENT_DOCUMENT_NOT_FOUND',

  // 4. Appointments & Queue
  APPOINTMENT_NOT_FOUND: 'APPOINTMENT_NOT_FOUND',
  APPOINTMENT_SLOT_UNAVAILABLE: 'APPOINTMENT_SLOT_UNAVAILABLE',
  APPOINTMENT_ALREADY_CHECKED_IN: 'APPOINTMENT_ALREADY_CHECKED_IN',
  APPOINTMENT_CANNOT_BE_CANCELLED: 'APPOINTMENT_CANNOT_BE_CANCELLED',
  QUEUE_TOKEN_NOT_FOUND: 'QUEUE_TOKEN_NOT_FOUND',
  PRACTITIONER_NOT_AVAILABLE: 'PRACTITIONER_NOT_AVAILABLE',

  // 5. Consultations & Prescriptions
  CONSULTATION_NOT_FOUND: 'CONSULTATION_NOT_FOUND',
  CONSULTATION_ALREADY_FINALIZED: 'CONSULTATION_ALREADY_FINALIZED',
  CONSULTATION_DOCTOR_MISMATCH: 'CONSULTATION_DOCTOR_MISMATCH',
  PRESCRIPTION_NOT_FOUND: 'PRESCRIPTION_NOT_FOUND',

  // 6. Invoices & Billing
  INVOICE_NOT_FOUND: 'INVOICE_NOT_FOUND',
  INVOICE_ALREADY_PAID: 'INVOICE_ALREADY_PAID',
  INVOICE_CANCELLED: 'INVOICE_CANCELLED',
  INVOICE_CALCULATION_ERROR: 'INVOICE_CALCULATION_ERROR',

  // 7. Payments
  PAYMENT_NOT_FOUND: 'PAYMENT_NOT_FOUND',
  PAYMENT_EXCEEDS_BALANCE: 'PAYMENT_EXCEEDS_BALANCE',
  PAYMENT_INVALID_AMOUNT: 'PAYMENT_INVALID_AMOUNT',
  PAYMENT_GATEWAY_FAILED: 'PAYMENT_GATEWAY_FAILED',

  // 8. Laboratory & Diagnostics
  LAB_TEST_NOT_FOUND: 'LAB_TEST_NOT_FOUND',
  LAB_ORDER_NOT_FOUND: 'LAB_ORDER_NOT_FOUND',
  LAB_ORDER_ALREADY_COMPLETED: 'LAB_ORDER_ALREADY_COMPLETED',

  // 9. Inpatient (IPD)
  ROOM_NOT_FOUND: 'ROOM_NOT_FOUND',
  ROOM_ALREADY_EXISTS: 'ROOM_ALREADY_EXISTS',
  BED_NOT_FOUND: 'BED_NOT_FOUND',
  BED_ALREADY_OCCUPIED: 'BED_ALREADY_OCCUPIED',
  BED_IN_MAINTENANCE: 'BED_IN_MAINTENANCE',
  ADMISSION_NOT_FOUND: 'ADMISSION_NOT_FOUND',
  ADMISSION_ALREADY_ACTIVE: 'ADMISSION_ALREADY_ACTIVE',
  DISCHARGE_SUMMARY_NOT_FOUND: 'DISCHARGE_SUMMARY_NOT_FOUND',

  // 10. Revenue Control & Leakage
  REVENUE_ISSUE_NOT_FOUND: 'REVENUE_ISSUE_NOT_FOUND',
  REVENUE_AUDIT_SCAN_FAILED: 'REVENUE_AUDIT_SCAN_FAILED',

  // 11. Automations & Alerts
  NOTIFICATION_SEND_FAILED: 'NOTIFICATION_SEND_FAILED',
  QUEUE_JOB_DISPATCH_FAILED: 'QUEUE_JOB_DISPATCH_FAILED',

  // 12. Audit Logs & Security
  AUDIT_LOG_NOT_FOUND: 'AUDIT_LOG_NOT_FOUND',
  BACKUP_GENERATION_FAILED: 'BACKUP_GENERATION_FAILED',
} as const;

export type ErrorCodeKey = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

/**
 * Descriptive User-Facing Error Messages
 */
export const ERROR_MESSAGES: Record<
  string,
  { message: string; statusCode: number }
> = {
  // System
  [ERROR_CODES.INTERNAL_SERVER_ERROR]: {
    message:
      'An unexpected internal error occurred on the server. Please try again later.',
    statusCode: 500,
  },
  [ERROR_CODES.VALIDATION_FAILED]: {
    message: 'The submitted request payload failed schema validation.',
    statusCode: 400,
  },
  [ERROR_CODES.BAD_REQUEST]: {
    message: 'Invalid request parameters provided.',
    statusCode: 400,
  },
  [ERROR_CODES.UNAUTHORIZED]: {
    message:
      'Authentication is required to access this resource. Please sign in.',
    statusCode: 401,
  },
  [ERROR_CODES.FORBIDDEN]: {
    message: 'You do not have permission to execute this operation.',
    statusCode: 403,
  },
  [ERROR_CODES.NOT_FOUND]: {
    message: 'The requested resource could not be found.',
    statusCode: 404,
  },
  [ERROR_CODES.CONFLICT]: {
    message: 'The requested operation conflicts with existing resource state.',
    statusCode: 409,
  },
  [ERROR_CODES.RATE_LIMIT_EXCEEDED]: {
    message:
      'Too many requests received. Please slow down and try again in a minute.',
    statusCode: 429,
  },

  // Auth
  [ERROR_CODES.AUTH_INVALID_CREDENTIALS]: {
    message: 'Invalid email address or password provided.',
    statusCode: 401,
  },
  [ERROR_CODES.AUTH_TOKEN_EXPIRED]: {
    message: 'Your session token has expired. Please sign in again.',
    statusCode: 401,
  },
  [ERROR_CODES.AUTH_TOKEN_INVALID]: {
    message: 'Invalid security token provided.',
    statusCode: 401,
  },
  [ERROR_CODES.AUTH_USER_DISABLED]: {
    message:
      'This user account has been deactivated. Please contact your clinic administrator.',
    statusCode: 403,
  },
  [ERROR_CODES.AUTH_USER_NOT_FOUND]: {
    message: 'User account not found.',
    statusCode: 404,
  },
  [ERROR_CODES.AUTH_EMAIL_ALREADY_EXISTS]: {
    message: 'An account with this email address already exists.',
    statusCode: 409,
  },
  [ERROR_CODES.TENANT_ACCESS_DENIED]: {
    message:
      'Cross-tenant access forbidden. You can only view and manage records in your assigned clinic.',
    statusCode: 403,
  },
  [ERROR_CODES.INSUFFICIENT_PERMISSIONS]: {
    message:
      'You do not have the required role privileges to access this clinic resource.',
    statusCode: 403,
  },

  // Patient
  [ERROR_CODES.PATIENT_NOT_FOUND]: {
    message: 'The requested patient record could not be found in this clinic.',
    statusCode: 404,
  },
  [ERROR_CODES.PATIENT_ALREADY_EXISTS]: {
    message:
      'A patient with this phone number or identification already exists.',
    statusCode: 409,
  },

  // Appointment & Queue
  [ERROR_CODES.APPOINTMENT_NOT_FOUND]: {
    message: 'Appointment booking record not found.',
    statusCode: 404,
  },
  [ERROR_CODES.APPOINTMENT_SLOT_UNAVAILABLE]: {
    message:
      'The selected appointment time slot is already booked or falls during practitioner break hours.',
    statusCode: 409,
  },
  [ERROR_CODES.APPOINTMENT_ALREADY_CHECKED_IN]: {
    message:
      'This patient is already checked in and has an active queue token.',
    statusCode: 400,
  },
  [ERROR_CODES.PRACTITIONER_NOT_AVAILABLE]: {
    message:
      'The selected practitioner is not scheduled for duty on this date.',
    statusCode: 400,
  },

  // Consultation & Prescription
  [ERROR_CODES.CONSULTATION_NOT_FOUND]: {
    message: 'Clinical consultation encounter not found.',
    statusCode: 404,
  },
  [ERROR_CODES.CONSULTATION_ALREADY_FINALIZED]: {
    message: 'Cannot modify a finalized and certified medical chart.',
    statusCode: 400,
  },
  [ERROR_CODES.CONSULTATION_DOCTOR_MISMATCH]: {
    message:
      'Only the assigned practitioner can start or finalize this consultation.',
    statusCode: 403,
  },

  // Invoices & Billing
  [ERROR_CODES.INVOICE_NOT_FOUND]: {
    message: 'Invoice record not found.',
    statusCode: 404,
  },
  [ERROR_CODES.INVOICE_ALREADY_PAID]: {
    message: 'This invoice is already fully paid and settled.',
    statusCode: 400,
  },
  [ERROR_CODES.PAYMENT_EXCEEDS_BALANCE]: {
    message: 'Payment amount exceeds the outstanding balance on this invoice.',
    statusCode: 400,
  },

  // Lab
  [ERROR_CODES.LAB_ORDER_NOT_FOUND]: {
    message: 'Diagnostic lab order record not found.',
    statusCode: 404,
  },

  // IPD
  [ERROR_CODES.BED_NOT_FOUND]: {
    message: 'Inpatient bed not found.',
    statusCode: 404,
  },
  [ERROR_CODES.BED_ALREADY_OCCUPIED]: {
    message:
      'The selected bed is currently occupied by another admitted patient.',
    statusCode: 400,
  },
  [ERROR_CODES.ADMISSION_NOT_FOUND]: {
    message: 'Active inpatient admission not found.',
    statusCode: 404,
  },

  // Revenue Control
  [ERROR_CODES.REVENUE_ISSUE_NOT_FOUND]: {
    message: 'Revenue leakage audit checkpoint not found.',
    statusCode: 404,
  },
};

/**
 * Standardized Success Messages across Modules
 */
export const SUCCESS_MESSAGES = {
  AUTH_LOGIN_SUCCESS: 'User logged in successfully.',
  AUTH_LOGOUT_SUCCESS: 'User logged out successfully.',
  PATIENT_CREATED: 'Patient registered successfully.',
  PATIENT_UPDATED: 'Patient information updated successfully.',
  APPOINTMENT_SCHEDULED: 'Appointment scheduled successfully.',
  APPOINTMENT_CHECKED_IN: 'Patient checked in and queue token issued.',
  CONSULTATION_STARTED: 'Clinical consultation initiated.',
  CONSULTATION_COMPLETED: 'Consultation finalized and prescription charted.',
  INVOICE_CREATED: 'Billing invoice generated successfully.',
  PAYMENT_RECORDED: 'Payment transaction processed and balance updated.',
  LAB_ORDER_COMPLETED: 'Diagnostic test results verified and published.',
  ADMISSION_COMPLETED: 'Patient admitted to inpatient ward.',
  DISCHARGE_COMPLETED: 'Discharge summary finalized and bed released.',
  REVENUE_AUDIT_COMPLETED: 'Revenue leakage audit scan completed.',
  BACKUP_COMPLETED: 'Encrypted database backup generated successfully.',
};

/**
 * Helper to retrieve message and status code by ErrorCode
 */
export function getErrorInfo(
  code: string,
  defaultMessage = 'An error occurred',
  defaultStatus = 400,
) {
  const info = ERROR_MESSAGES[code];
  if (info) {
    return {
      errorCode: code,
      message: info.message,
      statusCode: info.statusCode,
    };
  }
  return {
    errorCode: code,
    message: defaultMessage,
    statusCode: defaultStatus,
  };
}
