import { jest } from '@jest/globals';
import {
  ConflictException,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  AuthenticationError,
  AuthenticationRegistry,
  PasswordHasher,
} from '@nestjs/authentication';
import { Prisma } from '@prisma/client';
import { AuthService } from './auth.service.js';
import { JwtAuthProvider } from './jwt-auth.provider.js';
import { PrismaService } from '../prisma/prisma.service.js';

describe('AuthService & JwtAuthProvider', () => {
  const sampleUser = {
    id: 'user-1',
    name: 'Asha Trader',
    email: 'asha@example.com',
    createdAt: new Date('2026-12-01T10:00:00Z'),
    updatedAt: new Date('2026-12-01T10:00:00Z'),
  };

  let prismaMock: {
    user: {
      create: jest.Mock<(args: unknown) => Promise<typeof sampleUser>>;
      findUnique: jest.Mock<
        (
          args: unknown,
        ) => Promise<(typeof sampleUser & { passwordHash?: string }) | null>
      >;
    };
  };
  let hasher: PasswordHasher;
  let jwtService: JwtService;
  let authService: AuthService;

  beforeEach(() => {
    prismaMock = {
      user: {
        create: jest.fn(),
        findUnique: jest.fn(),
      },
    };
    // Use low scrypt cost in unit tests for speed while still exercising real crypto
    hasher = new PasswordHasher({ logN: 10 });
    jwtService = new JwtService({
      secret: 'unit-test-secret-key-at-least-32-chars',
      signOptions: { expiresIn: '1h' },
    });

    authService = new AuthService(
      prismaMock as unknown as PrismaService,
      hasher,
      jwtService,
    );
  });

  it('hashes password on signup, normalizes email, and returns JWT + SafeUser', async () => {
    prismaMock.user.create.mockResolvedValue(sampleUser);

    const res = await authService.signup({
      name: '  Asha Trader  ',
      email: '  Asha@Example.com ',
      password: 'Password123!',
    });

    expect(prismaMock.user.create).toHaveBeenCalledTimes(1);
    const createArg = prismaMock.user.create.mock.calls[0][0] as {
      data: { name: string; email: string; passwordHash: string };
    };
    expect(createArg.data.name).toBe('Asha Trader');
    expect(createArg.data.email).toBe('asha@example.com');
    expect(createArg.data.passwordHash).not.toBe('Password123!');
    expect(
      await hasher.verify('Password123!', createArg.data.passwordHash),
    ).toBe(true);

    expect(res.user).toEqual(sampleUser);
    const decoded = await jwtService.verifyAsync<{
      sub: string;
      email: string;
    }>(res.accessToken);
    expect(decoded.sub).toBe('user-1');
    expect(decoded.email).toBe('asha@example.com');
  });

  it('throws 409 Conflict when email already exists (Prisma P2002)', async () => {
    const p2002 = new Prisma.PrismaClientKnownRequestError(
      'Unique constraint failed',
      { code: 'P2002', clientVersion: '6.19.3' },
    );
    prismaMock.user.create.mockRejectedValue(p2002);

    await expect(
      authService.signup({
        name: 'Asha',
        email: 'asha@example.com',
        password: 'Password123!',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('verifies password hash on login and omits passwordHash from response', async () => {
    const passwordHash = await hasher.hash('Password123!');
    prismaMock.user.findUnique.mockResolvedValue({
      ...sampleUser,
      passwordHash,
    });

    const res = await authService.login({
      email: 'ASHA@example.com',
      password: 'Password123!',
    });

    expect(res.user).toEqual(sampleUser);
    expect('passwordHash' in res.user).toBe(false);
    expect(typeof res.accessToken).toBe('string');
  });

  it('runs timing-safe dummy verify when email is unknown and throws UnauthorizedException', async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);
    const verifySpy = jest.spyOn(hasher, 'verify');

    await expect(
      authService.login({
        email: 'nobody@example.com',
        password: 'Password123!',
      }),
    ).rejects.toThrow(UnauthorizedException);

    expect(verifySpy).toHaveBeenCalledWith('Password123!', undefined);
  });

  it('throws UnauthorizedException when password is wrong', async () => {
    const passwordHash = await hasher.hash('CorrectPassword1!');
    prismaMock.user.findUnique.mockResolvedValue({
      ...sampleUser,
      passwordHash,
    });

    await expect(
      authService.login({
        email: 'asha@example.com',
        password: 'WrongPassword!',
      }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('JwtAuthProvider authenticates valid Bearer token and rejects bad/deleted users', async () => {
    const registryMock = {
      registerProvider: jest.fn(),
    } as unknown as AuthenticationRegistry;
    const provider = new JwtAuthProvider(jwtService, authService, registryMock);

    const makeContext = (authHeader?: string): ExecutionContext =>
      ({
        getType: () => 'http',
        switchToHttp: () => ({
          getRequest: () => ({
            headers: authHeader ? { authorization: authHeader } : {},
          }),
        }),
      }) as unknown as ExecutionContext;

    // Missing header -> null (guard handles 401)
    await expect(provider.authenticate(makeContext())).resolves.toBeNull();

    // Forged token -> AuthenticationError (401)
    await expect(
      provider.authenticate(makeContext('Bearer bad.token.here')),
    ).rejects.toThrow(AuthenticationError);

    // Valid token + existing user -> { user }
    const token = await jwtService.signAsync({
      sub: sampleUser.id,
      email: sampleUser.email,
    });
    prismaMock.user.findUnique.mockResolvedValue(sampleUser);
    await expect(
      provider.authenticate(makeContext(`Bearer ${token}`)),
    ).resolves.toEqual({ user: sampleUser });

    // Valid token + deleted user -> AuthenticationError (401)
    prismaMock.user.findUnique.mockResolvedValue(null);
    await expect(
      provider.authenticate(makeContext(`Bearer ${token}`)),
    ).rejects.toThrow(AuthenticationError);
  });
});
