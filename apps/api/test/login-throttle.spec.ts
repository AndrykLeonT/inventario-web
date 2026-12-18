// The limit of failed sign ins per address (HT-24, D-107): the window moves with the time and each address is its own.
import { describe, expect, it } from 'vitest';
import { LOGIN_IP_MAX_FAILURES, LOGIN_IP_WINDOW_MS } from '../src/auth/auth.constants.js';
import { LoginThrottle } from '../src/security/login-throttle.js';

function throttle() {
  const t = new LoginThrottle();
  let now = 1_000_000;
  t.now = () => now;
  return { t, advance: (ms: number) => (now += ms) };
}
const fail = (t: LoginThrottle, ip: string, times: number) => {
  for (let i = 0; i < times; i += 1) t.recordFailure(ip);
};

describe('LoginThrottle', () => {
  it('blocks at the limit, not before', () => {
    const { t } = throttle();
    fail(t, '10.0.0.1', LOGIN_IP_MAX_FAILURES - 1);
    expect(t.isBlocked('10.0.0.1')).toBe(false);
    t.recordFailure('10.0.0.1');
    expect(t.isBlocked('10.0.0.1')).toBe(true);
  });

  it('counts each address on its own', () => {
    const { t } = throttle();
    fail(t, '10.0.0.1', LOGIN_IP_MAX_FAILURES);
    expect(t.isBlocked('10.0.0.1')).toBe(true);
    expect(t.isBlocked('10.0.0.2')).toBe(false);
  });

  it('forgets the failures one by one as the window goes by', () => {
    const { t, advance } = throttle();
    t.recordFailure('10.0.0.1'); // the oldest
    advance(60_000);
    fail(t, '10.0.0.1', LOGIN_IP_MAX_FAILURES - 1);
    expect(t.isBlocked('10.0.0.1')).toBe(true);
    // when the oldest leaves the window, there is room for one more
    advance(LOGIN_IP_WINDOW_MS - 60_000);
    expect(t.isBlocked('10.0.0.1')).toBe(false);
    t.recordFailure('10.0.0.1');
    expect(t.isBlocked('10.0.0.1')).toBe(true);
  });

  it('is free again when the whole window has gone by', () => {
    const { t, advance } = throttle();
    fail(t, '10.0.0.1', LOGIN_IP_MAX_FAILURES);
    advance(LOGIN_IP_WINDOW_MS + 1);
    expect(t.isBlocked('10.0.0.1')).toBe(false);
  });

  it('keeping blocked does not extend the block: only a failure that is let through counts', () => {
    const { t, advance } = throttle();
    fail(t, '10.0.0.1', LOGIN_IP_MAX_FAILURES);
    for (let i = 0; i < 100; i += 1) t.isBlocked('10.0.0.1'); // asking changes nothing
    advance(LOGIN_IP_WINDOW_MS + 1);
    expect(t.isBlocked('10.0.0.1')).toBe(false);
  });
});
