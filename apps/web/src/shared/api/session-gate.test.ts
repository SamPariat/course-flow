import { describe, expect, it, vi } from 'vitest';

import { SessionGate } from './session-gate';

describe('SessionGate', () => {
  it('tells its listeners once that the person was signed out', () => {
    const gate = new SessionGate();
    const listener = vi.fn();
    gate.subscribe(listener);
    gate.signedOut();
    gate.signedOut();
    expect(listener.mock.calls).toEqual([['signed-out']]);
    expect(gate.isSignedOut).toBe(true);
  });

  it('ignores a refusal of a request that was sent before the person signed in again', () => {
    const gate = new SessionGate();
    const sentAt = gate.generation;
    gate.signedOut();
    gate.signedIn();
    gate.signedOut(sentAt);
    expect(gate.isSignedOut).toBe(false);
  });

  it('follows what the API says without telling about a sign-in twice', () => {
    const gate = new SessionGate();
    const listener = vi.fn();
    const stop = gate.subscribe(listener);
    gate.observe({ signedIn: false });
    gate.observe({ signedIn: true });
    expect(gate.isSignedOut).toBe(false);
    expect(listener.mock.calls).toEqual([['signed-out']]);
    stop();
    gate.signedIn();
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe('SessionGate, when somebody else is found to be signed in', () => {
  it('starts a new generation once, and says so', () => {
    const gate = new SessionGate();
    const heard = vi.fn();
    gate.subscribe(heard);
    gate.identify('one');
    gate.identify('one');
    expect(heard.mock.calls).toEqual([['found']]);
    const before = gate.generation;
    gate.identify('two');
    gate.identify('two');
    expect(gate.generation).toBe(before + 1);
    expect(heard.mock.calls).toEqual([['found'], ['switched']]);
  });

  it('forgets who it was at signing out, so the next person is not a switch', () => {
    const gate = new SessionGate();
    const heard = vi.fn();
    gate.identify('one');
    gate.signedOut();
    gate.subscribe(heard);
    gate.identify('two');
    expect(heard.mock.calls).toEqual([['found']]);
  });
});
