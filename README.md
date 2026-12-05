# SGR Monitoring

SGR Monitoring is a local demo of Romania's deposit-return system. It simulates three return machines at fictional locations in Cluj-Napoca. The public map shows which machines are accepting containers. The operator console lets you pause collection, confirm bag changes, and handle incidents.

## Run locally

Install Docker with Compose, then run this from the repository root.

```sh
docker compose up --build -d
```

| View | Address |
| --- | --- |
| Public map | [localhost:8080](http://localhost:8080/) |
| Operator console | [localhost:8080/admin](http://localhost:8080/admin) |
| Device API | [localhost:3000/devices](http://localhost:3000/devices) |

The backend loads the demo devices and the simulator publishes readings. The map uses OpenStreetMap tiles and needs an internet connection. Run `docker compose down` to stop the stack. Docker volumes retain the demo state between runs.

## Try the demo

Open the map and operator console side by side. The interface uses Romanian labels. Wait for **Aplicată** (Applied) after each action. On a fresh run, the first two machines fill within about 40 seconds.

1. **Change a full bag on `sgr-01`.** When the device shows **Plin** (Full), select **Sac schimbat** (Bag changed) to empty it and resume collection.
2. **Hold `sgr-02` for RetuRO.** Once full, select **Freeze · Așteaptă RetuRO**, then **Sac schimbat**. The device stays paused until you select **Unfreeze**.
3. **Handle an incident on `sgr-03`.** If the device is full, change its bag first. While it is accepting containers, select **Simulează deschiderea ușii** (Simulate door opening). Check the notification in **E-mailuri simulate** (Simulated emails), then select **Confirmă verificarea** (Confirm inspection) to resume collection.
4. **Simulate an outage.** Run `docker compose stop simulator`, then select **Freeze** on an active device. The console shows **Expirată** (Expired) after 10 seconds. The map shows **Date vechi** (Stale data) once the last reading is 20 seconds old. Run `docker compose start simulator` to resume updates.

## Development

Use Node.js 24 and run these commands from the repository root. The PostgreSQL integration tests use Docker.

```sh
npm --prefix backend ci
npm --prefix backend test
npm --prefix backend run test:integration
npm --prefix frontend ci
npm --prefix frontend test
npm --prefix frontend run build
```

- [Architecture](docs/architecture.md) covers the services, data flow, and storage.
- [Device protocol](docs/device-protocol.md) documents the HTTP API and MQTT messages.

## CI/CD

In public GitHub repositories, [GitHub Actions](.github/workflows/ci.yml) runs the checks on pull requests and pushes to `main`. Successful pushes to `main` also produce a Linux x86-64 Docker demo archive, available in the workflow run's **Artifacts** section for seven days.

Download the archive to an empty directory, then run these commands there.

```sh
tar -xzf sgr-monitoring-demo-linux-amd64-*.tar.gz
docker image load --input images.tar
docker compose up --no-build -d
```

## Screenshots

![Public map showing three simulated return machines in Cluj-Napoca](docs/screenshots/public-map.png)

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).

[View the operator console screenshot](docs/screenshots/operator-console.png).

## License

[MIT](LICENSE).
