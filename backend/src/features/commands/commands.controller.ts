import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
} from '@nestjs/common';
import { isCommandId } from './command';
import type { CommandStatus } from './command';
import { CommandCreator, parseCommandRequest } from './create-command';
import { CommandReader } from './read-command';

@Controller('devices/:deviceId/commands')
export class CommandsController {
  constructor(private readonly creator: CommandCreator, private readonly reader: CommandReader) {}

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  async create(@Param('deviceId') deviceId: string, @Body() body: unknown): Promise<{ commandId: string }> {
    const request = parseCommandRequest(body);
    if (!request) throw new BadRequestException('Invalid device command');
    if (deviceId.includes('\0')) throw new NotFoundException('Device not found');

    const result = await this.creator.create(deviceId, request);
    if (result.kind === 'device-not-found') throw new NotFoundException('Device not found');
    if (result.kind === 'conflict') {
      throw new ConflictException({
        statusCode: HttpStatus.CONFLICT,
        message: 'A pending command already exists for this device',
        commandId: result.commandId,
      });
    }

    return { commandId: result.command.commandId };
  }

  @Get(':commandId')
  @Header('Cache-Control', 'no-store')
  async find(
    @Param('deviceId') deviceId: string,
    @Param('commandId') commandId: string,
  ): Promise<CommandStatus> {
    if (deviceId.includes('\0') || !isCommandId(commandId)) throw new NotFoundException('Command not found');

    const command = await this.reader.find(deviceId, commandId);
    if (!command) throw new NotFoundException('Command not found');
    return command;
  }
}
