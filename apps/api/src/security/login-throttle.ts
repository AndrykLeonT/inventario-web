import { Injectable } from '@nestjs/common';
import { LOGIN_IP_MAX_FAILURES, LOGIN_IP_WINDOW_MS } from '../auth/auth.constants.js';

/** Where the time comes from; the tests move it. */
export type Clock = () => number;

/** Above this many addresses with failures, the old ones are removed on the next failure (a bound on memory). */
const PRUNE_ABOVE = 10_000;

// Limit of failed sign ins per address (HT-24, D-107). The lock of 5 attempts protects one account; this one stops
// whoever tries one password on many accounts. It lives in memory: it starts again with the API and is not shared
// between instances (the design is one instance, P-85). It counts only failed passwords, in a sliding window; a
// successful sign in does not clear it, so that an attacker cannot reset it by signing in with an account of their own.
@Injectable()
export class LoginThrottle {
  private readonly failures = new Map<string, number[]>();

  /** The clock; a test replaces it to move the time. */
  now: Clock = () => Date.now();

  /** Whether `ip` has used up its failures in the window. */
  isBlocked(ip: string): boolean {
    return this.recent(ip).length >= LOGIN_IP_MAX_FAILURES;
  }

  /** One more failed password from `ip`. */
  recordFailure(ip: string): void {
    const times = this.recent(ip);
    times.push(this.now());
    this.failures.set(ip, times);
    if (this.failures.size > PRUNE_ABOVE) this.prune();
  }

  private recent(ip: string): number[] {
    const from = this.now() - LOGIN_IP_WINDOW_MS;
    const times = (this.failures.get(ip) ?? []).filter((time) => time > from);
    if (times.length === 0) this.failures.delete(ip);
    else this.failures.set(ip, times);
    return times;
  }

  private prune(): void {
    for (const ip of [...this.failures.keys()]) this.recent(ip);
  }
}
