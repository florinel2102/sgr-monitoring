const assert = require('node:assert/strict');
const { test } = require('node:test');
const { CommandResultsSubscriber } = require('../dist/features/commands/command-results.subscriber.js');
const { DeviceEventsSubscriber } = require('../dist/features/events/device-events.subscriber.js');
const { TelemetryService } = require('../dist/features/telemetry/telemetry.service.js');
const { TelemetrySubscriber } = require('../dist/features/telemetry/telemetry.subscriber.js');

const messageId = 'c70a442b-1c9a-4905-b969-4415dea55e41';
const telemetry = {
  readingId: 'reading-01',
  fillPercent: 95.5,
  measuredAt: '2026-01-15T12:00:00.123456+02:00',
};
const incident = {
  eventId: messageId.toUpperCase(),
  typeId: 7,
  occurredAt: '2026-01-15T10:00:00.123Z',
};

function encode(message) {
  return Buffer.from(JSON.stringify(message));
}

function subscribe(subscriber, mqtt, filter) {
  subscriber.onModuleInit();
  assert.equal(mqtt.subscribe.mock.callCount(), 1);
  const [registeredFilter, handleMessage] = mqtt.subscribe.mock.calls[0].arguments;
  assert.equal(registeredFilter, filter);
  return handleMessage;
}

test('telemetry ingestion normalizes timestamps, preserves microseconds and supports older messages', async (t) => {
  const mqtt = { subscribe: t.mock.fn() };
  const database = { query: t.mock.fn(async () => ({ rows: [] })) };
  const subscriber = new TelemetrySubscriber(mqtt, new TelemetryService(database));
  const ingest = subscribe(subscriber, mqtt, 'sgr/devices/+/telemetry');

  await ingest('sgr/devices/sgr-01/telemetry', encode(telemetry));
  await ingest('sgr/devices/sgr-03/telemetry', encode({
    readingId: 'reading-03', fillPercent: 100, incidentLocked: true, measuredAt: '2026-01-15T10:00:00Z',
  }));

  assert.deepEqual(database.query.mock.calls.map(({ arguments: [, parameters] }) => parameters), [
    ['sgr-01', 'reading-01', 95.5, false, '2026-01-15T10:00:00.123456Z'],
    ['sgr-03', 'reading-03', 100, true, '2026-01-15T10:00:00.000Z'],
  ]);
});

test('telemetry ingestion skips malformed readings and messages from other topics', async (t) => {
  const mqtt = { subscribe: t.mock.fn() };
  const database = { query: t.mock.fn(async () => ({ rows: [] })) };
  const subscriber = new TelemetrySubscriber(mqtt, new TelemetryService(database));
  const ingest = subscribe(subscriber, mqtt, 'sgr/devices/+/telemetry');

  await ingest('sgr/devices/sgr-01/events', encode(telemetry));
  for (const payload of [
    encode({ ...telemetry, fillPercent: 101 }),
    encode({ ...telemetry, incidentLocked: 'true' }),
    encode({ ...telemetry, measuredAt: '2026-02-30T10:00:00Z' }),
    Buffer.from([0xff]),
    Buffer.concat([encode(telemetry), Buffer.alloc(4096, ' ')]),
  ]) {
    await ingest('sgr/devices/sgr-01/telemetry', payload);
  }

  assert.equal(database.query.mock.callCount(), 0);
});

test('the command result subscriber forwards valid results with their MQTT receipt time', async (t) => {
  const mqtt = { subscribe: t.mock.fn() };
  const finalizer = { finalize: t.mock.fn(async () => {}) };
  const subscriber = new CommandResultsSubscriber(mqtt, finalizer, {});
  const ingest = subscribe(subscriber, mqtt, 'sgr/devices/+/command-results');
  const receivedAt = new Date('2026-01-15T10:00:00.000Z');
  const reason = 'No incident is active';
  const topic = 'sgr/devices/sgr-03/command-results';

  await ingest(topic, encode({ commandId: messageId, status: 'applied' }), receivedAt);
  await ingest(topic, encode({ commandId: messageId, status: 'failed', reason }), receivedAt);
  await ingest(topic, encode({ commandId: messageId, status: 'failed', reason: ' ' }), receivedAt);
  await ingest(topic, encode({ commandId: 'invalid', status: 'applied' }), receivedAt);

  assert.deepEqual(finalizer.finalize.mock.calls.map(({ arguments: args }) => args), [
    [{ deviceId: 'sgr-03', commandId: messageId, status: 'applied', reason: null }, receivedAt],
    [{ deviceId: 'sgr-03', commandId: messageId, status: 'failed', reason }, receivedAt],
  ]);
});

test('event ingestion acknowledges a known event after persistence without waiting for MQTT delivery', async (t) => {
  const write = Promise.withResolvers();
  const delivery = Promise.withResolvers();
  t.after(() => delivery.resolve());
  const mqtt = { subscribe: t.mock.fn(), publish: t.mock.fn(() => delivery.promise) };
  const database = { query: t.mock.fn(() => write.promise) };
  const subscriber = new DeviceEventsSubscriber(mqtt, database);
  const ingest = subscribe(subscriber, mqtt, 'sgr/devices/+/events');

  const handling = ingest('sgr/devices/sgr-03/events', encode(incident));
  assert.equal(mqtt.publish.mock.callCount(), 0);
  write.resolve({ rows: [{ known: true }] });
  await handling;

  assert.deepEqual(database.query.mock.calls.map(({ arguments: [, parameters] }) => parameters), [
    ['sgr-03', messageId, incident.typeId, incident.occurredAt],
  ]);
  assert.equal(mqtt.publish.mock.callCount(), 1);
  const [topic, payload] = mqtt.publish.mock.calls[0].arguments;
  assert.equal(topic, 'sgr/devices/sgr-03/event-acks');
  assert.deepEqual(JSON.parse(payload), { eventId: messageId });
});

test('event ingestion skips invalid events and leaves unknown or failed writes unacknowledged', async (t) => {
  const mqtt = { subscribe: t.mock.fn(), publish: t.mock.fn(async () => {}) };
  const database = { query: t.mock.fn(async () => ({ rows: [{ known: false }] })) };
  const subscriber = new DeviceEventsSubscriber(mqtt, database);
  const ingest = subscribe(subscriber, mqtt, 'sgr/devices/+/events');
  const topic = 'sgr/devices/sgr-03/events';

  await ingest(topic, encode({ ...incident, occurredAt: '2026-02-30T10:00:00.123Z' }));
  await ingest('sgr/devices/sgr-03/telemetry', encode(incident));
  assert.equal(database.query.mock.callCount(), 0);

  await ingest(topic, encode(incident));
  assert.equal(database.query.mock.callCount(), 1);

  const error = new Error('Database unavailable');
  database.query.mock.mockImplementation(async () => { throw error; });
  await assert.rejects(ingest(topic, encode(incident)), error);
  assert.equal(mqtt.publish.mock.callCount(), 0);
});
