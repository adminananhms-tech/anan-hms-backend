/**
 * File: staff-duty.controller.ts
 *
 * Purpose:
 * REST API Controller for Hospital Staff Duty Tracking, Emergency Dispatch, and Auxiliary Tasks.
 *
 * Why this file exists:
 * Provides secure endpoints for staff presence tracking (Available, In Procedure, On Break, Off Duty),
 * real-time Emergency Team dispatching (Code Blue, Trauma Crash Cart), and auxiliary task delegation
 * (Ward Boy stretcher transport, Housekeeping bed sanitization, Lab sample collection).
 *
 * Important:
 * - Scoped strictly to the active clinic workspace.
 * - Emergency dispatch triggers real-time in-app alerts and automatically registers critical tasks.
 *
 * Related features:
 * Emergency Triage, Hospital Operations, Staff Directory, IPD Wards.
 */
import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  Query,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import {
  StaffDutyService,
  UpdateDutyStatusDto,
  EmergencyDispatchDto,
  CreateStaffTaskDto,
} from '../services/staff-duty.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { UserContext } from '@clinic-management/types';

@ApiTags('Staff Duty & Dispatch')
@ApiBearerAuth()
@Controller('staff-duty')
export class StaffDutyController {
  constructor(private staffDutyService: StaffDutyService) {}

  @Get('statuses')
  @ApiOperation({
    summary: 'Get live staff duty board and presence statuses for the clinic',
  })
  @ApiResponse({
    status: 200,
    description: 'List of staff members with duty status.',
  })
  getAllStaffDutyStatuses(
    @CurrentUser() user: UserContext,
    @Query('department') department?: string,
    @Query('status') status?: string,
    @Query('role') role?: string,
    @Query('clinicId') clinicId?: string,
  ) {
    return this.staffDutyService.getAllStaffDutyStatuses(user, {
      department,
      status,
      role,
      clinicId,
    });
  }

  @Patch('my-status')
  @ApiOperation({
    summary:
      'Update duty presence status (Available, In Procedure, On Break, Off Duty) for current logged-in user',
  })
  @ApiResponse({ status: 200, description: 'Duty status updated.' })
  updateMyDutyStatus(
    @CurrentUser() user: UserContext,
    @Body() dto: UpdateDutyStatusDto,
    @Query('clinicId') clinicId?: string,
  ) {
    return this.staffDutyService.updateMyDutyStatus(user, dto, clinicId);
  }

  @Get('emergency-available')
  @ApiOperation({
    summary:
      'Get available on-duty doctors and nurses for emergency crash response',
  })
  @ApiResponse({
    status: 200,
    description: 'Available emergency responders returned.',
  })
  getEmergencyAvailableStaff(
    @CurrentUser() user: UserContext,
    @Query('clinicId') clinicId?: string,
  ) {
    return this.staffDutyService.getEmergencyAvailableStaff(user, clinicId);
  }

  @Post('dispatch-emergency')
  @ApiOperation({
    summary:
      '1-Click Code Blue / Emergency Team Dispatch: alerts available on-duty clinicians and binds to encounter',
  })
  @ApiResponse({
    status: 201,
    description: 'Emergency team dispatched successfully.',
  })
  dispatchEmergencyTeam(
    @CurrentUser() user: UserContext,
    @Body() dto: EmergencyDispatchDto,
    @Query('clinicId') clinicId?: string,
  ) {
    return this.staffDutyService.dispatchEmergencyTeam(user, dto, clinicId);
  }

  @Get('tasks')
  @ApiOperation({
    summary:
      'List hospital staff auxiliary tasks (transport, cleaning, sample collection)',
  })
  @ApiResponse({ status: 200, description: 'List of tasks returned.' })
  getAllTasks(
    @CurrentUser() user: UserContext,
    @Query('status') status?: string,
    @Query('category') category?: string,
    @Query('priority') priority?: string,
    @Query('clinicId') clinicId?: string,
  ) {
    return this.staffDutyService.getAllTasks(user, {
      status,
      category,
      priority,
      clinicId,
    });
  }

  @Post('tasks')
  @ApiOperation({
    summary:
      'Dispatch a new staff task (bed cleaning, patient transport, lab sample)',
  })
  @ApiResponse({ status: 201, description: 'Task created and dispatched.' })
  createTask(
    @CurrentUser() user: UserContext,
    @Body() dto: CreateStaffTaskDto,
    @Query('clinicId') clinicId?: string,
  ) {
    return this.staffDutyService.createTask(user, dto, clinicId);
  }

  @Patch('tasks/:id/status')
  @ApiOperation({
    summary:
      'Update task progress status (Accepted, In Progress, Completed, Cancelled)',
  })
  @ApiResponse({ status: 200, description: 'Task status updated.' })
  updateTaskStatus(
    @Param('id') id: string,
    @CurrentUser() user: UserContext,
    @Body()
    body: { status: 'ACCEPTED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED' },
  ) {
    return this.staffDutyService.updateTaskStatus(id, user, body.status);
  }
}
