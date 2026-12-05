const assert = require('node:assert/strict');
const { test } = require('node:test');
const { Module } = require('@nestjs/common');
const { NestFactory } = require('@nestjs/core');
const { CommandsController } = require('../dist/features/commands/commands.controller.js');
const { CommandCreator } = require('../dist/features/commands/create-command.js');
const { CommandReader } = require('../dist/features/commands/read-command.js');

const commandId = 'c70a442b-1c9a-4905-b969-4415dea55e41';

async function startCommandsApi(t, { create = t.mock.fn(), find = t.mock.fn() } = {}) {
  class TestModule {}
  Module({
    controllers: [CommandsController],
    providers: [
      { provide: CommandCreator, useValue: { create } },
      { provide: CommandReader, useValue: { find } },
    ],
  })(TestModule);

  const app = await NestFactory.create(TestModule, { logger: false, abortOnError: false });
  t.after(() => app.close());
  await app.listen(0, '127.0.0.1');
  const url = `${await app.getUrl()}/devices/sgr-02/commands`;

  return {
    post: (body) => fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
    get: (id) => fetch(`${url}/${id}`),
  };
}

test('POST accepts a Freeze command with the RetuRO reason', async (t) => {
  const create = t.mock.fn(async () => ({ kind: 'created', command: { commandId } }));
  const api = await startCommandsApi(t, { create });
  const command = { type: 'setMode', mode: 'maintenance', freezeReason: 'waitingForReturo' };

  const response = await api.post(command);

  assert.equal(response.status, 202);
  assert.deepEqual(await response.json(), { commandId });
  assert.deepEqual(create.mock.calls.map(({ arguments: args }) => args), [['sgr-02', command]]);
});

test('POST rejects inconsistent command fields before calling the creator', async (t) => {
  const create = t.mock.fn();
  const api = await startCommandsApi(t, { create });
  const invalidCommands = [
    { type: 'setMode', mode: 'active', freezeReason: 'waitingForReturo' },
    { type: 'setMode', mode: 'freeze' },
    { type: 'replaceBag', mode: 'active' },
    { type: 'unrecognized' },
  ];

  for (const command of invalidCommands) {
    const response = await api.post(command);
    assert.equal(response.status, 400, JSON.stringify(command));
    assert.equal((await response.json()).message, 'Invalid device command');
  }
  assert.equal(create.mock.callCount(), 0);
});

test('POST returns the current command ID on conflict', async (t) => {
  const api = await startCommandsApi(t, { create: async () => ({ kind: 'conflict', commandId }) });

  const response = await api.post({ type: 'replaceBag' });

  assert.equal(response.status, 409);
  assert.equal((await response.json()).commandId, commandId);
});

test('POST returns 404 when the device is absent', async (t) => {
  const api = await startCommandsApi(t, { create: async () => ({ kind: 'device-not-found' }) });

  const response = await api.post({ type: 'simulateDoorOpen' });

  assert.equal(response.status, 404);
  assert.equal((await response.json()).message, 'Device not found');
});

test('GET returns the command status with no caching and looks it up by device', async (t) => {
  const command = {
    commandId,
    type: 'resolveIncident',
    status: 'failed',
    mode: null,
    freezeReason: null,
    expiresAt: '2026-01-15T12:00:10.000Z',
    failureReason: 'No incident is active',
  };
  const find = t.mock.fn(async () => command);
  const api = await startCommandsApi(t, { find });

  const response = await api.get(commandId);

  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(await response.json(), command);
  assert.deepEqual(find.mock.calls.map(({ arguments: args }) => args), [['sgr-02', commandId]]);
});

test('GET returns 404 for invalid or unknown command IDs', async (t) => {
  const find = t.mock.fn(async () => null);
  const api = await startCommandsApi(t, { find });

  const invalid = await api.get('not-a-uuid');
  assert.equal(invalid.status, 404);
  assert.equal((await invalid.json()).message, 'Command not found');
  assert.equal(find.mock.callCount(), 0);

  const unknown = await api.get(commandId);
  assert.equal(unknown.status, 404);
  assert.equal((await unknown.json()).message, 'Command not found');
  assert.deepEqual(find.mock.calls.map(({ arguments: args }) => args), [['sgr-02', commandId]]);
});
