import { Injectable, OnApplicationBootstrap, OnModuleInit } from '@nestjs/common';
import { MqttService } from '../../mqtt/mqtt.service';
import { parseTelemetryReading } from './telemetry-reading';
import { TelemetryService } from './telemetry.service';

@Injectable()
export class TelemetrySubscriber implements OnModuleInit, OnApplicationBootstrap {
  constructor(private readonly mqtt: MqttService, private readonly telemetry: TelemetryService) {}

  onModuleInit(): void {
    this.mqtt.subscribe('sgr/devices/+/telemetry', async (topic, payload) => {
      const reading = parseTelemetryReading(topic, payload);
      if (reading) await this.telemetry.record(reading);
    });
  }

  onApplicationBootstrap(): Promise<void> {
    return this.mqtt.start();
  }
}
