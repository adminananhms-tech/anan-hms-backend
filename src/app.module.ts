import { Module, MiddlewareConsumer, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { DatabaseModule } from './database/database.module';
import { AuthModule } from './auth/auth.module';
import { ClinicsModule } from './clinics/clinics.module';
import { HealthModule } from './health/health.module';
import { UsersModule } from './users/users.module';
import { PatientsModule } from './patients/patients.module';
import { AppointmentsModule } from './appointments/appointments.module';
import { ConsultationsModule } from './consultations/consultations.module';
import { FollowUpsModule } from './follow-ups/follow-ups.module';
import { InvoicesModule } from './invoices/invoices.module';
import { PaymentsModule } from './payments/payments.module';
import { LabsModule } from './labs/labs.module';
import { IpdModule } from './ipd/ipd.module';
import { RevenueControlModule } from './revenue-control/revenue-control.module';
import { NotificationsModule } from './notifications/notifications.module';
import { ReportsModule } from './reports/reports.module';
import { AuditLogsModule } from './audit-logs/audit-logs.module';
import { PermissionsModule } from './permissions/permissions.module';
import { PharmacyModule } from './pharmacy/pharmacy.module';
import { NursingModule } from './nursing/nursing.module';
import { InsuranceModule } from './insurance/insurance.module';
import { OtModule } from './ot/ot.module';
import { EmergencyModule } from './emergency/emergency.module';
import { AbdmModule } from './abdm/abdm.module';
import { StaffDutyModule } from './staff-duty/staff-duty.module';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { JwtAuthGuard } from './auth/jwt-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { PermissionsGuard } from './common/guards/permissions.guard';
import { TenantGuard } from './common/guards/tenant.guard';
import { validate } from './config/env.validation';
import { RequestIdMiddleware } from './common/middleware/request-id.middleware';
import { LoggingMiddleware } from './common/middleware/logging.middleware';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate,
    }),
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot([
      {
        ttl: 60000,
        limit: 150,
      },
    ]),
    DatabaseModule,
    AuthModule,
    ClinicsModule,
    HealthModule,
    UsersModule,
    PatientsModule,
    AppointmentsModule,
    ConsultationsModule,
    FollowUpsModule,
    InvoicesModule,
    PaymentsModule,
    LabsModule,
    IpdModule,
    RevenueControlModule,
    NotificationsModule,
    ReportsModule,
    AuditLogsModule,
    PermissionsModule,
    PharmacyModule,
    NursingModule,
    InsuranceModule,
    OtModule,
    EmergencyModule,
    AbdmModule,
    StaffDutyModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      // WHY: Enforce rate limiting across sensitive clinical authentication and mutation endpoints
      // to guard against brute force and DDoS attempts while preserving high throughput for medical staff.
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
    {
      provide: APP_GUARD,
      useClass: PermissionsGuard,
    },
    {
      provide: APP_GUARD,
      useClass: TenantGuard,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(RequestIdMiddleware, LoggingMiddleware).forRoutes('*');
  }
}
