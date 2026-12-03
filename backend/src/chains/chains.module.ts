import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ChainsController } from './chains.controller.js';
import { ChainsService } from './chains.service.js';
import {
  ChainSnapshot,
  ChainSnapshotSchema,
} from './schemas/chain-snapshot.schema.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: ChainSnapshot.name, schema: ChainSnapshotSchema },
    ]),
  ],
  controllers: [ChainsController],
  providers: [ChainsService],
  exports: [ChainsService],
})
export class ChainsModule {}
