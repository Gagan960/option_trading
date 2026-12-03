import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import { CreateStrategyDto } from './dto/create-strategy.dto.js';
import { UpdateStrategyDto } from './dto/update-strategy.dto.js';
import { StrategiesService } from './strategies.service.js';

@Controller('strategies')
export class StrategiesController {
  constructor(private readonly strategiesService: StrategiesService) {}

  // Declared before :id so Express matches /strategies/presets/:name first
  @Get('presets/:name')
  getPreset(
    @CurrentUser('id') userId: string,
    @Param('name') name: string,
    @Query('chainId', ParseObjectIdPipe) chainId: string,
  ) {
    return this.strategiesService.getPreset(userId, name, chainId);
  }

  @Get()
  list(@CurrentUser('id') userId: string) {
    return this.strategiesService.findAllForUser(userId);
  }

  @Post()
  create(@CurrentUser('id') userId: string, @Body() dto: CreateStrategyDto) {
    return this.strategiesService.create(userId, dto);
  }

  @Get(':id')
  findOne(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.strategiesService.findOneForUser(userId, id);
  }

  @Put(':id')
  update(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateStrategyDto,
  ) {
    return this.strategiesService.updateForUser(userId, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.strategiesService.removeForUser(userId, id);
  }
}
