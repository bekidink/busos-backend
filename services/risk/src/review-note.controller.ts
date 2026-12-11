import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentTenantId, Roles } from '@busos/common';

import { ReviewNoteService } from './review-note.service.js';
import { CreateReviewNoteDto, UpdateReviewNoteDto } from './review-note.dto.js';

@ApiBearerAuth()
@ApiTags('review-notes')
@Controller('review-notes')
export class ReviewNoteController {
  constructor(private readonly reviewNotes: ReviewNoteService) {}

  @Roles('OWNER', 'ADMIN')
  @Post()
  create(@CurrentTenantId() tenantId: string, @Body() dto: CreateReviewNoteDto) {
    return this.reviewNotes.create(tenantId, dto);
  }

  @Roles('OWNER', 'ADMIN')
  @Get()
  list(@CurrentTenantId() tenantId: string, @Query('status') status?: string) {
    return this.reviewNotes.list(tenantId, status);
  }

  @Roles('OWNER', 'ADMIN')
  @Get(':id')
  findOne(@CurrentTenantId() tenantId: string, @Param('id') id: string) {
    return this.reviewNotes.findOne(tenantId, id);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch(':id')
  update(@CurrentTenantId() tenantId: string, @Param('id') id: string, @Body() dto: UpdateReviewNoteDto) {
    return this.reviewNotes.update(tenantId, id, dto);
  }
}
