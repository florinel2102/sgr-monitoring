# Architecture

The browser reads device state and sends operator commands over HTTP. The backend and the simulator use MQTT to exchange readings, commands, results, and events.

```mermaid
flowchart LR
    Browser[React and Leaflet] -->|HTTP| Nginx
    Nginx -->|REST API| Backend[NestJS]
    Backend --> PostgreSQL[(PostgreSQL)]
    Backend <-->|MQTT| Mosquitto
    Mosquitto <-->|MQTT| Simulator[Node.js simulator]
    Simulator --> SQLite[(SQLite)]
```

| Component | Role |
| --- | --- |
| [Frontend](../frontend/src) | Nginx serves the React app and proxies `/api/` to NestJS. The map and operator console refresh device state every two seconds. |
| [Backend](../backend/src) | NestJS serves the HTTP API, processes MQTT messages, and runs migrations and demo seeding at startup. |
| [Simulator](../simulator/src) | One Node.js process simulates each device independently over a shared MQTT connection. Each device has its own fill rate and keeps reporting while collection is paused. |

## Storage

- **PostgreSQL** stores the device catalog, telemetry, commands, events, and simulated emails. The backend updates the confirmed device mode when the simulator reports that it applied a mode change.
- **SQLite** stores simulated device state, command results, and queued events. A state change and its event are written together. The simulator removes an event from its queue after the backend confirms storage.

Docker Compose keeps these databases in the `postgres-data` and `simulator-data` volumes. See the [device protocol](device-protocol.md) for message formats and delivery rules.
