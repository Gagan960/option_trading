import {
  Controller,
  Get,
  Param,
  Post,
  UploadedFile,
  UseInterceptors,
  Body,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ParseObjectIdPipe } from '@nestjs/mongoose';
import { FileInterceptor } from '@nestjs/platform-express';
import { ChainsService, type UploadedCsvFile } from './chains.service.js';
import { UploadChainDto } from './dto/upload-chain.dto.js';

@Controller('chains')
export class ChainsController {
  constructor(private readonly chainsService: ChainsService) {}

  @Post()
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 2 * 1024 * 1024 },
    }),
  )
  upload(
    @CurrentUser('id') userId: string,
    @Body() dto: UploadChainDto,
    @UploadedFile() file?: UploadedCsvFile,
  ) {
    return this.chainsService.uploadChain(userId, dto, file);
  }

  @Get()
  list(@CurrentUser('id') userId: string) {
    return this.chainsService.findAllForUser(userId);
  }

  @Get(':id')
  findOne(
    @CurrentUser('id') userId: string,
    @Param('id', ParseObjectIdPipe) id: string,
  ) {
    return this.chainsService.findOneForUser(userId, id);
  }
}
