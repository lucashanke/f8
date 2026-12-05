import { describe, expect, it, vi } from 'vitest';
import { UpdateGate } from '../src/lib/update-gate';

function gate(idle: boolean) {
  const state = { idle };
  const apply = vi.fn();
  return { gate: new UpdateGate(() => state.idle, apply), state, apply };
}

describe('UpdateGate', () => {
  it('applies a ready update straight away when idle', () => {
    const { gate: g, apply } = gate(true);
    g.ready();
    expect(apply).toHaveBeenCalledOnce();
  });

  it('holds the update while busy and applies it on the first poke after going idle', () => {
    const { gate: g, state, apply } = gate(false);
    g.ready();
    g.poke();
    expect(apply).not.toHaveBeenCalled();
    state.idle = true;
    g.poke();
    expect(apply).toHaveBeenCalledOnce();
  });

  it('applies at most once, however often it is poked or told an update is ready while pending', () => {
    const { gate: g, state, apply } = gate(false);
    g.ready();
    g.ready();
    state.idle = true;
    g.poke();
    g.poke();
    expect(apply).toHaveBeenCalledOnce();
  });

  it('does nothing when poked with no update waiting', () => {
    const { gate: g, apply } = gate(true);
    g.poke();
    expect(apply).not.toHaveBeenCalled();
  });

  it('checks idleness at poke time, not when the update arrived', () => {
    const { gate: g, state, apply } = gate(true);
    state.idle = false;
    g.ready();
    expect(apply).not.toHaveBeenCalled();
    state.idle = true;
    g.poke();
    expect(apply).toHaveBeenCalledOnce();
  });
});
