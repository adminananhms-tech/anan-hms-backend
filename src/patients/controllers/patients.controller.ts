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
import { PatientsService } from '../services/patients.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { UserContext, Permission } from '@clinic-management/types';
import {
  CreatePatientDto,
  UpdatePatientDto,
  CreateDocumentDto,
} from '@clinic-management/validation';

@ApiTags('Patients')
@ApiBearerAuth()
@Controller('patients')
export class PatientsController {
  constructor(private patientsService: PatientsService) {}

  @Post()
  @RequirePermissions(Permission.PATIENT_CREATE)
  @ApiOperation({ summary: 'Register a new patient record' })
  @ApiResponse({ status: 201, description: 'Patient registered successfully.' })
  create(@CurrentUser() user: UserContext, @Body() dto: CreatePatientDto) {
    return this.patientsService.create(user, dto);
  }

  @Get()
  @RequirePermissions(Permission.PATIENT_VIEW)
  @ApiOperation({ summary: 'List and search patient directory' })
  @ApiResponse({
    status: 200,
    description: 'List of matching patient records.',
  })
  findAll(@CurrentUser() user: UserContext, @Query('search') search?: string) {
    return this.patientsService.findAll(user, search);
  }

  @Get(':id')
  @RequirePermissions(Permission.PATIENT_VIEW)
  @ApiOperation({ summary: 'Fetch patient file details' })
  @ApiResponse({ status: 200, description: 'Patient record details.' })
  @ApiResponse({ status: 403, description: 'Tenant access forbidden.' })
  @ApiResponse({ status: 404, description: 'Patient not found.' })
  findOne(@Param('id') id: string, @CurrentUser() user: UserContext) {
    return this.patientsService.findOne(id, user);
  }

  @Patch(':id')
  @RequirePermissions(Permission.PATIENT_UPDATE)
  @ApiOperation({ summary: 'Update patient information details' })
  @ApiResponse({
    status: 200,
    description: 'Patient record updated successfully.',
  })
  update(
    @Param('id') id: string,
    @CurrentUser() user: UserContext,
    @Body() dto: UpdatePatientDto,
  ) {
    return this.patientsService.update(id, user, dto);
  }

  @Delete(':id')
  @RequirePermissions(Permission.PATIENT_UPDATE)
  @ApiOperation({ summary: 'Delete patient record' })
  @ApiResponse({ status: 200, description: 'Patient record deleted.' })
  remove(@Param('id') id: string, @CurrentUser() user: UserContext) {
    return this.patientsService.remove(id, user);
  }

  @Get(':id/timeline')
  @RequirePermissions(Permission.PATIENT_VIEW)
  @ApiOperation({ summary: 'Retrieve patient chronological activity feed' })
  @ApiResponse({
    status: 200,
    description: 'Timeline list of historic medical events.',
  })
  getTimeline(@Param('id') id: string, @CurrentUser() user: UserContext) {
    return this.patientsService.getTimeline(id, user);
  }

  @Post(':id/documents')
  @RequirePermissions(Permission.PATIENT_CREATE)
  @ApiOperation({ summary: 'Upload file to patient document vault' })
  @ApiResponse({ status: 201, description: 'Document uploaded successfully.' })
  addDocument(
    @Param('id') id: string,
    @CurrentUser() user: UserContext,
    @Body() dto: CreateDocumentDto,
  ) {
    return this.patientsService.addDocument(id, user, dto);
  }

  @Delete(':id/documents/:docId')
  @RequirePermissions(Permission.PATIENT_UPDATE)
  @ApiOperation({ summary: 'Remove file from patient document vault' })
  @ApiResponse({ status: 200, description: 'Document successfully deleted.' })
  removeDocument(
    @Param('id') id: string,
    @Param('docId') docId: string,
    @CurrentUser() user: UserContext,
  ) {
    return this.patientsService.removeDocument(id, docId, user);
  }
}
