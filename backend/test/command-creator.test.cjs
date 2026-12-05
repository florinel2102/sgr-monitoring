const assert = require('node:assert/strict');
const { test } = require('node:test');
const { CommandTransactions } = require('../dist/features/commands/command-transactions.js');
const { CommandCreator } = require('../dist/features/commands/create-command.js');

const deviceId = 'sgr-02';
const expiresAt = new Date('2026-01-15T12:00:10.000Z');

test('a command is published with the persisted ID and expiry after the transaction commits', async (t) => {
  const command = { type: 'setMode', mode: 'maintenance', freezeReason: 'waitingForReturo' };
  const commit = Promise.withResolvers();
  const readyToCommit = Promise.withResolvers();
  const query = t.mock.fn(async (sql, parameters) => {
    if (sql.includes('FOR UPDATE')) return { rowCount: 1 };
    if (parameters.length === 1) return { rows: [] };
    const [commandId] = parameters;
    return { rows: [{ commandId, deviceId, expiresAt }] };
  });
  const database = {
    async transaction(run) {
      const result = await run({ query });
      readyToCommit.resolve();
      await commit.promise;
      return result;
    },
  };
  const publish = t.mock.fn(async () => {});
  const creator = new CommandCreator(database, { publish }, new CommandTransactions(database));

  const pending = creator.create(deviceId, command);
  await Promise.race([readyToCommit.promise, pending]);
  assert.equal(publish.mock.callCount(), 0);
  commit.resolve();
  const result = await pending;

  assert.equal(result.kind, 'created');
  const { commandId } = result.command;
  assert.match(commandId, /^[\da-f-]{36}$/u);
  assert.deepEqual(query.mock.calls.map(({ arguments: [, parameters] }) => parameters), [
    [deviceId],
    [deviceId],
    [commandId, deviceId, 'setMode', 'maintenance', 'waitingForReturo'],
  ]);
  assert.equal(publish.mock.callCount(), 1);
  const [topic, payload] = publish.mock.calls[0].arguments;
  assert.equal(topic, 'sgr/devices/sgr-02/commands');
  assert.deepEqual(JSON.parse(payload), { commandId, ...command, expiresAt: expiresAt.toISOString() });
});

test('a conflicting command exposes the pending ID and publishes nothing', async (t) => {
  const pendingId = 'c70a442b-1c9a-4905-b969-4415dea55e41';
  const responses = [{ rowCount: 1 }, { rows: [] }, { rows: [] }, { rows: [{ commandId: pendingId }] }];
  const database = { transaction: (run) => run({ query: async () => responses.shift() }) };
  const publish = t.mock.fn(async () => {});
  const creator = new CommandCreator(database, { publish }, new CommandTransactions(database));

  const result = await creator.create(deviceId, { type: 'replaceBag' });

  assert.deepEqual(result, { kind: 'conflict', commandId: pendingId });
  assert.equal(publish.mock.callCount(), 0);
});
