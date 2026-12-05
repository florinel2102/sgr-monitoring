const { execFile } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const { promisify } = require('node:util');
const { Pool } = require('pg');
const { DatabaseService } = require('../../dist/db/database.service.js');

const exec = promisify(execFile);

function createDatabaseService(connectionString) {
  const previous = process.env.DATABASE_URL;
  process.env.DATABASE_URL = connectionString;
  try {
    return new DatabaseService();
  } finally {
    if (previous === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previous;
  }
}

async function waitForPostgres(admin) {
  const deadline = Date.now() + 30_000;
  while (true) {
    try {
      await admin.query('SELECT 1');
      return;
    } catch (error) {
      if (Date.now() >= deadline) {
        throw new Error('Timed out waiting for the PostgreSQL test container', { cause: error });
      }
      await delay(250);
    }
  }
}

async function startPostgresFixture() {
  const name = `sgr-test-postgres-${randomUUID()}`;
  await exec('docker', [
    'run', '--detach', '--rm', '--name', name, '--publish', '127.0.0.1::5432',
    '--env', 'POSTGRES_USER=sgr', '--env', 'POSTGRES_PASSWORD=sgr_test',
    'postgres:17-alpine',
  ]);

  let admin;
  async function stop() {
    try {
      await admin?.end();
    } finally {
      await exec('docker', ['rm', '--force', name]);
    }
  }

  try {
    const { stdout } = await exec('docker', ['port', name, '5432/tcp']);
    const server = stdout.trim();
    const url = new URL(`postgresql://sgr:sgr_test@${server}/postgres?sslmode=disable&sslnegotiation=postgres`);
    admin = new Pool({ connectionString: url.href, connectionTimeoutMillis: 1_000 });
    await waitForPostgres(admin);

    return {
      async createDatabase(t) {
        const databaseName = `test_${randomUUID().replaceAll('-', '')}`;
        await admin.query(`CREATE DATABASE ${databaseName}`);
        const databaseUrl = new URL(url);
        databaseUrl.pathname = `/${databaseName}`;
        const database = createDatabaseService(databaseUrl.href);
        t.after(() => database.onApplicationShutdown());
        await database.onModuleInit();
        return database;
      },
      stop,
    };
  } catch (error) {
    await stop();
    throw error;
  }
}

module.exports = { startPostgresFixture };
