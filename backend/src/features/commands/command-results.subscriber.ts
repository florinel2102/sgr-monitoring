import { Injectable, OnApplicationBootstrap, OnModuleInit } from '@nestjs/common';
import { MqttService } from '../../mqtt/mqtt.service';
import { CommandCreator } from './create-command';
import { CommandFinalizer, parseCommandResult } from './finalize-command';

@Injectable()
export class CommandResultsSubscriber implements OnModuleInit, OnApplicationBootstrap {
  constructor(
    private readonly mqtt: MqttService,
    private readonly finalizer: CommandFinalizer,
    private readonly creator: CommandCreator,
  ) {}

  onModuleInit(): void {
    this.mqtt.subscribe('sgr/devices/+/command-results', async (topic, payload, receivedAt) => {
      const result = parseCommandResult(topic, payload);
      if (result) await this.finalizer.finalize(result, receivedAt);
    });
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.mqtt.start();
    await this.creator.republishPending();
  }
}
