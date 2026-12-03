import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import { AnalysisService } from './analysis.service.js';
import { RunAnalysisDto } from './dto/run-analysis.dto.js';

@Controller('analysis')
export class AnalysisController {
  constructor(private readonly analysisService: AnalysisService) {}

  @Post()
  run(@CurrentUser('id') userId: string, @Body() dto: RunAnalysisDto) {
    return this.analysisService.runAndSave(userId, dto);
  }

  @Get()
  list(@CurrentUser('id') userId: string) {
    return this.analysisService.findAllForUser(userId);
  }

  @Get(':id')
  findOne(
    @CurrentUser('id') userId: string,
    @Param('id', ParseObjectIdPipe) id: string,
  ) {
    return this.analysisService.findOneForUser(userId, id);
  }
}
