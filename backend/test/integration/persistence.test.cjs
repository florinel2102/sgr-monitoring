const assert = require('node:assert/strict');
const { after, before, test } = require('node:test');
const { CommandTransactions } = require('../../dist/features/commands/command-transactions.js');
const { CommandCreator } = require('../../dist/features/commands/create-command.js');
const { CommandFinalizer } = require('../../dist/features/commands/finalize-command.js');
const { CommandReader } = require('../../dist/features/commands/read-command.js');
const { DevicesService } = require('../../dist/features/devices/devices.service.js');
const { DeviceEventsSubscriber } = require('../../dist/features/events/device-events.subscriber.js');
const { DeviceNotificationsService } = require('../../dist/features/events/device-notifications.service.js');
const { TelemetryService } = require('../../dist/features/telemetry/telemetry.service.js');
const { startPostgresFixture } = require('./postgres-fixture.cjs');

let postgres;

before(async () => {
  postgres = await startPostgresFixture();
});

after(() => postgres?.stop());

async function moveDeadlineToNow(database, commandId) {
  const { rows: [{ expiresAt }] } = await database.query(`
    WITH clock AS (SELECT date_trunc('milliseconds', clock_timestamp()) AS deadline)
    UPDATE device_commands
    SET created_at = deadline - interval '10 seconds', expires_at = deadline
    FROM clock
    WHERE id = $1
    RETURNING expires_at AS "expiresAt"
  `, [commandId]);
  return expiresAt;
}

test('stores a reading once and selects the latest by measurement time', async (t) => {
  const database = await postgres.createDatabase(t);
  const telemetry = new TelemetryService(database);
  const latest = {
    deviceId: 'sgr-01',
    readingId: 'c70a442b-1c9a-4905-b969-4415dea55e41',
    fillPercent: 96.5,
    measuredAt: '2026-01-15T12:00:10.000Z',
    incidentLocked: true,
  };

  await telemetry.record(latest);
  await telemetry.record({ ...latest, fillPercent: 10 });
  await telemetry.record({
    ...latest,
    readingId: '802bf8db-27b0-4b3b-b53f-d8bd810cce29',
    fillPercent: 50,
    measuredAt: '2026-01-15T12:00:05.000Z',
    incidentLocked: false,
  });

  const history = await database.query('SELECT reading_id FROM telemetry_readings WHERE device_id = $1', ['sgr-01']);
  assert.equal(history.rowCount, 2);
  const devices = await new DevicesService(database).list();
  assert.deepEqual(devices.find(({ id }) => id === 'sgr-01').latestReading, {
    readingId: latest.readingId,
    fillPercent: latest.fillPercent,
    measuredAt: latest.measuredAt,
    incidentLocked: latest.incidentLocked,
  });
  assert.equal(devices.find(({ id }) => id === 'sgr-02').latestReading, null);
});

test('accepts one concurrent Freeze and persists its confirmed mode and reason', async (t) => {
  const database = await postgres.createDatabase(t);
  const transactions = new CommandTransactions(database);
  const publish = t.mock.fn(async () => {});
  const creator = new CommandCreator(database, { publish }, transactions);
  const finalizer = new CommandFinalizer(transactions);
  const reader = new CommandReader(transactions);
  const devices = new DevicesService(database);
  const deviceId = 'sgr-02';
  const request = { type: 'setMode', mode: 'maintenance', freezeReason: 'waitingForReturo' };

  const results = await Promise.all([creator.create(deviceId, request), creator.create(deviceId, request)]);
  assert.deepEqual(results.map(({ kind }) => kind).sort(), ['conflict', 'created']);
  const { commandId, expiresAt } = results.find(({ kind }) => kind === 'created').command;
  assert.equal(results.find(({ kind }) => kind === 'conflict').commandId, commandId);
  assert.equal(publish.mock.callCount(), 1);
  assert.equal((await reader.find(deviceId, commandId)).status, 'pending');
  assert.equal((await devices.list()).find(({ id }) => id === deviceId).mode, 'active');

  const receivedAt = new Date(expiresAt.getTime() - 1);
  await finalizer.finalize({ deviceId, commandId, status: 'applied', reason: null }, receivedAt);
  await finalizer.finalize({ deviceId, commandId, status: 'failed', reason: 'Duplicate result' }, receivedAt);

  const command = await reader.find(deviceId, commandId);
  assert.equal(command.status, 'applied');
  assert.equal(command.failureReason, null);
  const device = (await devices.list()).find(({ id }) => id === deviceId);
  assert.equal(device.mode, 'maintenance');
  assert.equal(device.freezeReason, 'waitingForReturo');
});

test('expires a command on read without applying results from another device or at the deadline', async (t) => {
  const database = await postgres.createDatabase(t);
  const transactions = new CommandTransactions(database);
  const creator = new CommandCreator(database, { publish: async () => {} }, transactions);
  const finalizer = new CommandFinalizer(transactions);
  const reader = new CommandReader(transactions);
  const { command } = await creator.create('sgr-01', { type: 'setMode', mode: 'maintenance' });
  const result = { commandId: command.commandId, status: 'applied', reason: null };

  await finalizer.finalize({ ...result, deviceId: 'sgr-02' }, new Date(command.expiresAt.getTime() - 1));
  assert.equal((await reader.find('sgr-01', command.commandId)).status, 'pending');

  const expiresAt = await moveDeadlineToNow(database, command.commandId);
  await finalizer.finalize({ ...result, deviceId: 'sgr-01' }, expiresAt);
  assert.deepEqual(await reader.find('sgr-01', command.commandId), {
    commandId: command.commandId,
    type: 'setMode',
    status: 'expired',
    mode: 'maintenance',
    freezeReason: null,
    expiresAt: expiresAt.toISOString(),
    failureReason: null,
  });

  await finalizer.finalize({ ...result, deviceId: 'sgr-01' }, new Date(expiresAt.getTime() - 1));
  assert.equal((await reader.find('sgr-01', command.commandId)).status, 'expired');
  const devices = await new DevicesService(database).list();
  assert.equal(devices.find(({ id }) => id === 'sgr-01').mode, 'active');
  assert.equal(devices.find(({ id }) => id === 'sgr-02').mode, 'active');
});

test('releases the slot when a new command arrives after the previous deadline', async (t) => {
  const database = await postgres.createDatabase(t);
  const transactions = new CommandTransactions(database);
  const publish = t.mock.fn(async () => {});
  const creator = new CommandCreator(database, { publish }, transactions);
  const reader = new CommandReader(transactions);
  const deviceId = 'sgr-02';
  const { command: oldCommand } = await creator.create(deviceId, {
    type: 'setMode', mode: 'maintenance', freezeReason: 'waitingForReturo',
  });
  await moveDeadlineToNow(database, oldCommand.commandId);

  await creator.republishPending();
  assert.equal(publish.mock.callCount(), 1);

  const replacement = await creator.create(deviceId, { type: 'replaceBag' });
  assert.equal(replacement.kind, 'created');
  assert.notEqual(replacement.command.commandId, oldCommand.commandId);
  assert.equal(publish.mock.callCount(), 2);
  assert.equal((await reader.find(deviceId, oldCommand.commandId)).status, 'expired');
  assert.equal((await reader.find(deviceId, replacement.command.commandId)).status, 'pending');
  const device = (await new DevicesService(database).list()).find(({ id }) => id === deviceId);
  assert.equal(device.mode, 'active');
  assert.equal(device.freezeReason, null);
});

test('waits for a result received in time even when its DB transaction starts after the status read', async (t) => {
  const database = await postgres.createDatabase(t);
  const creator = new CommandCreator(database, { publish: async () => {} }, new CommandTransactions(database));
  const deviceId = 'sgr-03';
  const { command } = await creator.create(deviceId, { type: 'setMode', mode: 'maintenance' });
  const expiresAt = await moveDeadlineToNow(database, command.commandId);

  const startFinalization = Promise.withResolvers();
  const firstReadReleasedLock = Promise.withResolvers();
  let transactionCount = 0;
  const transactions = new CommandTransactions({
    transaction(run) {
      transactionCount++;
      if (transactionCount === 1) return startFinalization.promise.then(() => database.transaction(run));
      if (transactionCount === 2) return database.transaction(run).finally(firstReadReleasedLock.resolve);
      return database.transaction(run);
    },
  });
  const finalizer = new CommandFinalizer(transactions);
  const reader = new CommandReader(transactions);

  const finalizing = finalizer.finalize({
    deviceId, commandId: command.commandId.toUpperCase(), status: 'applied', reason: null,
  }, new Date(expiresAt.getTime() - 1));
  const statusRead = reader.find(deviceId, command.commandId);
  try {
    await Promise.race([firstReadReleasedLock.promise, statusRead]);
  } finally {
    startFinalization.resolve();
  }

  await finalizing;
  assert.equal((await statusRead).status, 'applied');
  const device = (await new DevicesService(database).list()).find(({ id }) => id === deviceId);
  assert.equal(device.mode, 'maintenance');
});

test('upgrading backfills old pending commands and preserves commands already finalized', async (t) => {
  const database = await postgres.createDatabase(t);
  const transactions = new CommandTransactions(database);
  const creator = new CommandCreator(database, { publish: async () => {} }, transactions);
  const finalizer = new CommandFinalizer(transactions);
  const reader = new CommandReader(transactions);
  const request = { type: 'setMode', mode: 'maintenance' };

  await database.query(`
    DELETE FROM schema_migrations WHERE version = '008-add-expired-command-status';
    DELETE FROM command_statuses WHERE code = 'expired';
  `);

  const { command: pending } = await creator.create('sgr-01', request);
  const { command: failed } = await creator.create('sgr-02', request);
  await finalizer.finalize({
    deviceId: failed.deviceId, commandId: failed.commandId, status: 'failed', reason: 'Rejected',
  }, new Date(failed.expiresAt.getTime() - 1));
  await moveDeadlineToNow(database, pending.commandId);
  await moveDeadlineToNow(database, failed.commandId);

  await database.onModuleInit();

  const { rows } = await database.query(`
    SELECT command_statuses.code AS status
    FROM device_commands JOIN command_statuses ON command_statuses.id = device_commands.status_id
    WHERE device_commands.id = $1
  `, [pending.commandId]);
  assert.deepEqual(rows, [{ status: 'expired' }]);
  const finalized = await reader.find(failed.deviceId, failed.commandId);
  assert.equal(finalized.status, 'failed');
  assert.equal(finalized.failureReason, 'Rejected');
});

test('records one event and one simulated email while acknowledging duplicate deliveries', async (t) => {
  const database = await postgres.createDatabase(t);
  const subscribe = t.mock.fn();
  const publish = t.mock.fn(async () => {});
  new DeviceEventsSubscriber({ subscribe, publish }, database).onModuleInit();
  const [, receive] = subscribe.mock.calls[0].arguments;
  const event = {
    eventId: 'c70a442b-1c9a-4905-b969-4415dea55e41',
    typeId: 3,
    occurredAt: '2026-01-15T12:00:00.000Z',
  };
  const topic = 'sgr/devices/sgr-03/events';
  const payload = Buffer.from(JSON.stringify(event));

  await Promise.all([receive(topic, payload), receive(topic, payload)]);

  const history = await database.query('SELECT event_id, type_id FROM device_events WHERE device_id = $1', ['sgr-03']);
  assert.deepEqual(history.rows, [{ event_id: event.eventId, type_id: event.typeId }]);
  const emails = await new DeviceNotificationsService(database).list();
  assert.equal(emails.length, 1);
  assert.equal(emails[0].eventId, event.eventId);
  assert.equal(emails[0].recipient, 'sgr-03@example.test');
  assert.equal(emails[0].occurredAt, event.occurredAt);
  const acknowledgement = ['sgr/devices/sgr-03/event-acks', JSON.stringify({ eventId: event.eventId })];
  assert.deepEqual(publish.mock.calls.map(({ arguments: args }) => args), [acknowledgement, acknowledgement]);
});
