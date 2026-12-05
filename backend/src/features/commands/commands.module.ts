import { Module } from '@nestjs/common';
import { DbModule } from '../../db/db.module';
import { MqttModule } from '../../mqtt/mqtt.module';
import { CommandResultsSubscriber } from './command-results.subscriber';
import { CommandTransactions } from './command-transactions';
import { CommandsController } from './commands.controller';
import { CommandCreator } from './create-command';
import { CommandFinalizer } from './finalize-command';
import { CommandReader } from './read-command';

@Module({
  imports: [DbModule, MqttModule],
  controllers: [CommandsController],
  providers: [CommandCreator, CommandReader, CommandFinalizer, CommandTransactions, CommandResultsSubscriber],
})
export class CommandsModule {}
