jest.mock('../config/env', () => ({
  env: {
    SESSION_SECRET: 'test-session-secret-that-is-at-least-32-characters-long',
  },
}));

import {
  createSessionToken,
  verifySessionToken,
  getSessionCookieOptions,
} from '../utils/session';

describe('Session utilities', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('creates and verifies a valid session token', () => {
    const token = createSessionToken('user-123', 'alice@example.com');
    const payload = verifySessionToken(token);

    expect(payload).not.toBeNull();
    expect(payload?.userId).toBe('user-123');
    expect(payload?.email).toBe('alice@example.com');
    expect(payload?.exp).toBeGreaterThan(payload!.iat);
  });

  it('rejects a tampered payload or signature', () => {
    const token = createSessionToken('user-123', 'alice@example.com');
    const [, signature] = token.split('.');
    const forgedPayload = Buffer.from(
      JSON.stringify({
        userId: 'admin-999',
        email: 'admin@example.com',
        iat: Date.now(),
        exp: Date.now() + 60_000,
      })
    ).toString('base64url');

    expect(verifySessionToken(`${forgedPayload}.${signature}`)).toBeNull();
    expect(verifySessionToken(`${token}tampered`)).toBeNull();
    expect(verifySessionToken('malformed-token')).toBeNull();
  });

  it('rejects an expired token', () => {
    const now = 1_700_000_000_000;
    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(now);
    const token = createSessionToken('user-123', 'alice@example.com');

    // Advance past 7-day expiry
    nowSpy.mockReturnValue(now + 8 * 24 * 60 * 60 * 1000);
    expect(verifySessionToken(token)).toBeNull();
  });

  it('returns httpOnly lax cookie options', () => {
    const opts = getSessionCookieOptions();
    expect(opts.httpOnly).toBe(true);
    expect(opts.sameSite).toBe('lax');
    expect(opts.path).toBe('/');
    expect(opts.maxAge).toBe(7 * 24 * 60 * 60 * 1000);
  });
});
