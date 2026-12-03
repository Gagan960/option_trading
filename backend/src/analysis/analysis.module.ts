import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ChainsModule } from '../chains/chains.module.js';
import { AnalysisController } from './analysis.controller.js';
import { AnalysisService } from './analysis.service.js';
import {
  ResultSnapshot,
  ResultSnapshotSchema,
} from './schemas/result-snapshot.schema.js';

@Module({
  imports: [
    ChainsModule,
    MongooseModule.forFeature([
      { name: ResultSnapshot.name, schema: ResultSnapshotSchema },
    ]),
  ],
  controllers: [AnalysisController],
  providers: [AnalysisService],
  exports: [AnalysisService],
})
export class AnalysisModule {}
