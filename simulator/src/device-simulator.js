import { EventTypeId } from './event-types.js';

const fullThreshold = 95;

export class DeviceSimulator {
  #fillIncrement;
  #store;
  #state;

  constructor(id, { initialFillPercent, fillIncrement, initialMode = 'active' }, store) {
    this.id = id;
    this.#fillIncrement = fillIncrement;
    this.#store = store;
    this.#state = store.readDeviceState(id);
    if (!this.#state) {
      this.#state = { fillPercent: initialFillPercent, mode: initialMode, incidentLocked: false };
      store.recordTransition(id, { state: this.#state });
    }
  }

  get fillPercent() {
    return this.#state.fillPercent;
  }

  get incidentLocked() {
    return this.#state.incidentLocked;
  }

  get #isFull() {
    return this.fillPercent > fullThreshold;
  }

  get #isAccepting() {
    return this.#state.mode === 'active' && !this.#isFull && !this.incidentLocked;
  }

  step() {
    if (!this.#isAccepting) return;

    const fillPercent = Math.min(100, this.fillPercent + this.#fillIncrement);
    const state = { ...this.#state, fillPercent };
    const eventTypeId = fillPercent > fullThreshold ? EventTypeId.ContainerFull : undefined;
    this.#store.recordTransition(this.id, { state, eventTypeId });
    this.#state = state;
  }

  applyCommand({ commandId, type, mode, expiresAt }) {
    const previousResult = this.#store.readCommandResult(this.id, commandId);
    if (previousResult) return previousResult;

    let reason;
    let state;
    let eventTypeId;
    if (Date.now() >= expiresAt) {
      reason = 'Comanda a expirat înainte de aplicare.';
    } else {
      switch (type) {
        case 'setMode':
          state = { ...this.#state, mode };
          break;
        case 'replaceBag':
          if (this.#isFull) {
            state = { ...this.#state, fillPercent: 0 };
            eventTypeId = EventTypeId.ContainerEmptied;
          } else {
            reason = 'Aparatul nu a ajuns la pragul de umplere.';
          }
          break;
        case 'simulateDoorOpen':
          if (this.#isAccepting) {
            state = { ...this.#state, incidentLocked: true };
            eventTypeId = EventTypeId.SuspectedTampering;
          } else {
            reason = 'Simularea cere un aparat care acceptă ambalaje.';
          }
          break;
        case 'resolveIncident':
          if (this.incidentLocked) {
            state = { ...this.#state, incidentLocked: false };
          } else {
            reason = 'Aparatul nu are un incident deschis.';
          }
          break;
        default:
          reason = 'Comandă necunoscută.';
      }
    }

    const commandResult = reason ? { commandId, status: 'failed', reason } : { commandId, status: 'applied' };
    this.#store.recordTransition(this.id, { state, eventTypeId, commandResult });
    if (state) {
      if (state.mode !== this.#state.mode) console.info(`Set ${this.id} mode to ${state.mode}.`);
      this.#state = state;
    }
    return commandResult;
  }
}
