/**
 * File: ot.controller.ts
 *
 * Purpose:
 * HTTP controller exposing REST endpoints for Operation Theatre suites, surgical bookings,
 * intra-operative progression, and digital WHO Surgical Safety Checklists.
 *
 * Why this file exists:
 * Exposes securely authenticated and RBAC-governed endpoints for surgeons, anaesthetists,
 * circulating nurses, and hospital operating theatre administrators.
 *
 * Important:
 * - Multi-tenancy strictly enforced via `getClinicId(user)`.
 * - Verifier details captured from JWT token during surgical checklist sign-off.
 *
 * Related features:
 * Web OT Hub, Mobile OT Roster, IPD Surgical Management.
 */

import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { Permission, UserContext } from '../../types';
import { OtService } from '../services/ot.service';
import { CreateOtRoomDto } from '../dto/create-ot-room.dto';
import { CreateOtBookingDto } from '../dto/create-ot-booking.dto';
import { UpdateOtBookingDto } from '../dto/update-ot-booking.dto';
import { UpdateOtChecklistDto } from '../dto/update-ot-checklist.dto';

@ApiTags('Operation Theatre (OT)')
@ApiBearerAuth()
@Controller('ot')
export class OtController {
  constructor(private readonly otService: OtService) {}

  /**
   * Function: getClinicId
   *
   * Why:
   * Safely isolates clinic context from authenticated token.
   */
  private getClinicId(user: UserContext): string {
    if (!user.clinicId) {
      throw new BadRequestException(
        'Clinic context is required for OT operations.',
      );
    }
    return user.clinicId;
  }

  /**
   * Function: createOtRoom
   *
   * Why:
   * Adds an operating room or procedural suite to the hospital inventory.
   */
  @Post('rooms')
  @RequirePermissions(Permission.OT_SCHEDULE_MANAGE)
  @ApiOperation({ summary: 'Register new Operation Theatre suite' })
  @ApiResponse({ status: 201, description: 'OT suite created successfully.' })
  async createOtRoom(
    @CurrentUser() user: UserContext,
    @Body() dto: CreateOtRoomDto,
  ) {
    return this.otService.createOtRoom(this.getClinicId(user), dto);
  }

  /**
   * Function: getOtRooms
   *
   * Why:
   * Returns list of operating suites and booking counts.
   */
  @Get('rooms')
  @RequirePermissions(Permission.OT_VIEW)
  @ApiOperation({ summary: 'List all OT suites and capability flags' })
  async getOtRooms(@CurrentUser() user: UserContext) {
    return this.otService.getOtRooms(this.getClinicId(user));
  }

  /**
   * Function: getOtSummary
   *
   * Why:
   * Returns real-time metrics: surgeries in progress, scheduled today, emergency cases.
   */
  @Get('summary')
  @RequirePermissions(Permission.OT_VIEW)
  @ApiOperation({
    summary: 'Get aggregate OT occupancy and surgical workload summary',
  })
  async getOtSummary(@CurrentUser() user: UserContext) {
    return this.otService.getOtSummary(this.getClinicId(user));
  }

  /**
   * Function: createBooking
   *
   * Why:
   * Schedules a surgical procedure and reserves the OT suite.
   */
  @Post('bookings')
  @RequirePermissions(Permission.OT_SCHEDULE_MANAGE)
  @ApiOperation({ summary: 'Schedule surgery and reserve OT suite' })
  @ApiResponse({ status: 201, description: 'Surgical booking created.' })
  async createBooking(
    @CurrentUser() user: UserContext,
    @Body() dto: CreateOtBookingDto,
  ) {
    return this.otService.createBooking(this.getClinicId(user), dto);
  }

  /**
   * Function: getBookings
   *
   * Why:
   * Lists surgical bookings with optional room, date, status, or surgeon filters.
   */
  @Get('bookings')
  @RequirePermissions(Permission.OT_VIEW)
  @ApiOperation({ summary: 'List surgical bookings with filters' })
  async getBookings(
    @CurrentUser() user: UserContext,
    @Query('otRoomId') otRoomId?: string,
    @Query('date') date?: string,
    @Query('status') status?: string,
    @Query('leadSurgeonId') leadSurgeonId?: string,
  ) {
    return this.otService.getBookings(this.getClinicId(user), {
      otRoomId,
      date,
      status,
      leadSurgeonId,
    });
  }

  /**
   * Function: getBookingById
   *
   * Why:
   * Retrieves complete surgical dossier and WHO checklist by booking ID.
   */
  @Get('bookings/:id')
  @RequirePermissions(Permission.OT_VIEW)
  @ApiOperation({ summary: 'Get full surgical booking dossier by ID' })
  async getBookingById(
    @CurrentUser() user: UserContext,
    @Param('id') id: string,
  ) {
    return this.otService.getBookingById(this.getClinicId(user), id);
  }

  /**
   * Function: updateBooking
   *
   * Why:
   * Updates surgery progression (IN_SURGERY, RECOVERY, COMPLETED) or post-op notes.
   */
  @Patch('bookings/:id')
  @RequirePermissions(Permission.OT_SCHEDULE_MANAGE)
  @ApiOperation({
    summary: 'Update surgical progression status and clinical notes',
  })
  async updateBooking(
    @CurrentUser() user: UserContext,
    @Param('id') id: string,
    @Body() dto: UpdateOtBookingDto,
  ) {
    return this.otService.updateBooking(this.getClinicId(user), id, dto);
  }

  /**
   * Function: updateChecklist
   *
   * Why:
   * Signs off WHO Surgical Safety Checklist (Sign-in, Time-out, Sign-out).
   */
  @Patch('bookings/:id/checklist')
  @RequirePermissions(Permission.OT_SURGERY_RECORD)
  @ApiOperation({ summary: 'Sign off WHO Surgical Safety Checklist' })
  async updateChecklist(
    @CurrentUser() user: UserContext,
    @Param('id') id: string,
    @Body() dto: UpdateOtChecklistDto,
  ) {
    const verifierName = `${user.email}`;
    return this.otService.updateChecklist(
      this.getClinicId(user),
      id,
      dto,
      verifierName,
    );
  }
}
