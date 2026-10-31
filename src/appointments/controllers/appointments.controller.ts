import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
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
import { AppointmentsService } from '../services/appointments.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { UserContext, Permission } from '@clinic-management/types';
import {
  CreateAppointmentDto,
  UpdateAppointmentDto,
  WalkInCheckInDto,
  QueueUpdateDto,
} from '@clinic-management/validation';

@ApiTags('Appointments')
@ApiBearerAuth()
@Controller('appointments')
export class AppointmentsController {
  constructor(private appointmentsService: AppointmentsService) {}

  @Post()
  @RequirePermissions(Permission.APPOINTMENT_CREATE)
  @ApiOperation({ summary: 'Book a new medical appointment' })
  @ApiResponse({
    status: 201,
    description: 'Appointment successfully scheduled.',
  })
  @ApiResponse({
    status: 409,
    description: 'Slot is already booked or practitioner is unavailable.',
  })
  create(@CurrentUser() user: UserContext, @Body() dto: CreateAppointmentDto) {
    return this.appointmentsService.create(user, dto);
  }

  @Get()
  @RequirePermissions(Permission.APPOINTMENT_VIEW)
  @ApiOperation({ summary: 'List and filter appointment bookings' })
  @ApiResponse({ status: 200, description: 'List of matching appointments.' })
  findAll(
    @CurrentUser() user: UserContext,
    @Query('date') date?: string,
    @Query('doctorId') doctorId?: string,
    @Query('patientId') patientId?: string,
    @Query('status') status?: string,
  ) {
    return this.appointmentsService.findAll(
      user,
      date,
      doctorId,
      patientId,
      status,
    );
  }

  @Get('availability')
  @RequirePermissions(Permission.APPOINTMENT_VIEW)
  @ApiOperation({ summary: 'Query practitioner availability slots for a date' })
  @ApiResponse({
    status: 200,
    description: 'List of time slots and availability status.',
  })
  getAvailability(
    @Query('doctorId') doctorId: string,
    @Query('date') date: string,
    @CurrentUser() user: UserContext,
  ) {
    return this.appointmentsService.getAvailability(doctorId, date, user);
  }

  @Get('queue/live')
  @RequirePermissions(Permission.APPOINTMENT_VIEW)
  @ApiOperation({
    summary: 'Real-time live queue broadcast for clinic queue operations',
  })
  @ApiResponse({
    status: 200,
    description: 'Live queue and doctor room statuses.',
  })
  getLiveQueue(@CurrentUser() user: UserContext) {
    return this.appointmentsService.getLiveQueue(user);
  }

  @Get(':id')
  @RequirePermissions(Permission.APPOINTMENT_VIEW)
  @ApiOperation({ summary: 'Get specific appointment details' })
  @ApiResponse({ status: 200, description: 'Appointment details found.' })
  @ApiResponse({ status: 404, description: 'Appointment not found.' })
  findOne(@Param('id') id: string, @CurrentUser() user: UserContext) {
    return this.appointmentsService.findOne(id, user);
  }

  @Patch(':id')
  @RequirePermissions(Permission.APPOINTMENT_UPDATE)
  @ApiOperation({
    summary: 'Reschedule or update appointment lifecycle status',
  })
  @ApiResponse({
    status: 200,
    description: 'Appointment updated successfully.',
  })
  update(
    @Param('id') id: string,
    @CurrentUser() user: UserContext,
    @Body() dto: UpdateAppointmentDto,
  ) {
    return this.appointmentsService.update(id, user, dto);
  }

  @Delete(':id')
  @RequirePermissions(Permission.APPOINTMENT_CANCEL)
  @ApiOperation({ summary: 'Cancel and remove appointment' })
  @ApiResponse({
    status: 200,
    description: 'Appointment successfully deleted.',
  })
  remove(@Param('id') id: string, @CurrentUser() user: UserContext) {
    return this.appointmentsService.remove(id, user);
  }

  @Post(':id/check-in')
  @RequirePermissions(Permission.APPOINTMENT_UPDATE)
  @ApiOperation({
    summary: 'Check in a scheduled appointment and generate queue token',
  })
  @ApiResponse({ status: 200, description: 'Patient successfully checked in.' })
  checkIn(@Param('id') id: string, @CurrentUser() user: UserContext) {
    return this.appointmentsService.checkIn(id, user);
  }

  @Post('walk-in')
  @RequirePermissions(Permission.APPOINTMENT_CREATE)
  @ApiOperation({
    summary: 'Direct walk-in check-in and queue token generation',
  })
  @ApiResponse({
    status: 201,
    description: 'Walk-in patient checked in successfully.',
  })
  createWalkIn(
    @CurrentUser() user: UserContext,
    @Body() dto: WalkInCheckInDto,
  ) {
    return this.appointmentsService.createWalkIn(user, dto);
  }

  @Patch(':id/queue')
  @RequirePermissions(Permission.APPOINTMENT_UPDATE)
  @ApiOperation({
    summary: 'Update patient status and priority in the live queue',
  })
  @ApiResponse({
    status: 200,
    description: 'Queue status updated successfully.',
  })
  updateQueueStatus(
    @Param('id') id: string,
    @CurrentUser() user: UserContext,
    @Body() dto: QueueUpdateDto,
  ) {
    return this.appointmentsService.updateQueueStatus(id, user, dto);
  }
}
