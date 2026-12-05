const ackTopic = 'sgr/devices/+/event-acks';
const ackTopicPattern = /^sgr\/devices\/([^/\u0000]+)\/event-acks$/u;
const utf8Decoder = new TextDecoder('utf-8', { fatal: true });
const retryIntervalMs = 10_000;

export function createEventDelivery(client, queue) {
  const retryAt = new Map();
  let subscribed = false;
  let stopped = false;
  let pendingPublishes = 0;

  function flush() {
    if (stopped || !subscribed || !client.connected) return;

    const now = performance.now();
    for (const { deviceId, ...event } of queue.heads()) {
      if (now < (retryAt.get(deviceId) ?? 0)) continue;

      retryAt.set(deviceId, now + retryIntervalMs);
      pendingPublishes += 1;
      client.publish(`sgr/devices/${deviceId}/events`, JSON.stringify(event), { qos: 1 }, (error) => {
        pendingPublishes -= 1;
        if (error) console.warn(`Could not publish event ${event.eventId}: ${error.message}`);
      });
    }
  }

  client.on('connect', () => {
    if (stopped) return;

    const connection = client.stream;
    client.subscribe(ackTopic, { qos: 1 }, (error, granted) => {
      if (stopped || !client.connected || client.stream !== connection) return;
      if (error || granted?.[0]?.qos !== 1) {
        console.warn('Could not subscribe to event confirmations at QoS 1.', error?.message ?? '');
        connection.destroy();
        return;
      }

      subscribed = true;
      flush();
    });
  });
  client.on('close', () => {
    subscribed = false;
    retryAt.clear();
  });
  client.on('message', (topic, payload, packet) => {
    const match = ackTopicPattern.exec(topic);
    if (stopped || !match || packet.retain || payload.byteLength > 4096) return;

    let ack;
    try {
      ack = JSON.parse(utf8Decoder.decode(payload));
    } catch {
      return;
    }
    if (typeof ack?.eventId !== 'string') return;

    const [, deviceId] = match;
    if (queue.acknowledge(deviceId, ack.eventId)) {
      retryAt.delete(deviceId);
      flush();
    }
  });

  function stop() {
    if (!stopped) {
      stopped = true;
      queue.close();
    }
    return pendingPublishes > 0;
  }

  return { flush, stop };
}
