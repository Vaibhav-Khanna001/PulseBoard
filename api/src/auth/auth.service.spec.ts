import { HttpException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthService } from './auth.service.js';

const withPassword = (password?: string) =>
  new AuthService(new ConfigService(password === undefined ? {} : { ADMIN_PASSWORD: password }));

describe('AuthService', () => {
  afterEach(() => vi.useRealTimers());

  it('is off without ADMIN_PASSWORD, and then accepts no login or token', () => {
    const auth = withPassword();
    expect(auth.required).toBe(false);
    expect(() => auth.login('')).toThrow(UnauthorizedException);
    expect(auth.verify('9999999999999.abc')).toBe(false);
  });

  it('issues a token for the right password that verifies for 12 hours', () => {
    vi.useFakeTimers();
    const auth = withPassword('s3cret');
    const { token, expiresAt } = auth.login('s3cret');
    expect(auth.verify(token)).toBe(true);
    expect(new Date(expiresAt).getTime() - Date.now()).toBe(12 * 60 * 60 * 1000);

    vi.advanceTimersByTime(12 * 60 * 60 * 1000);
    expect(auth.verify(token)).toBe(false);
  });

  it('rejects a wrong password, a tampered token and a token signed with an old password', () => {
    const auth = withPassword('s3cret');
    expect(() => auth.login('wrong')).toThrow(UnauthorizedException);

    const { token } = auth.login('s3cret');
    const [expiry, signature] = token.split('.');
    expect(auth.verify(`${Number(expiry) + 1}.${signature}`)).toBe(false);
    expect(auth.verify(expiry)).toBe(false);
    expect(auth.verify('garbage')).toBe(false);
    expect(withPassword('rotated').verify(token)).toBe(false);
  });

  it('locks login for 15 minutes after 10 failures, even for the right password', () => {
    vi.useFakeTimers();
    const auth = withPassword('s3cret');
    for (let i = 0; i < 10; i++) expect(() => auth.login('wrong')).toThrow(UnauthorizedException);

    const locked = (() => {
      try {
        auth.login('s3cret');
      } catch (err) {
        return err;
      }
    })();
    expect(locked).toBeInstanceOf(HttpException);
    expect((locked as HttpException).getStatus()).toBe(429);

    vi.advanceTimersByTime(15 * 60 * 1000);
    expect(auth.verify(auth.login('s3cret').token)).toBe(true);
  });
});
