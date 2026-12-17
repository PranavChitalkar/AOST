import { BadRequestException, ConflictException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { OrgMemberGuard } from '../common/guards/org-member.guard';
import { AuthService } from '../modules/auth/auth.service';

describe('AuthService', () => {
  const mockPrisma = {
    user: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    refreshToken: {
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
  };

  const jwtService = new JwtService({ secret: 'test-secret' });
  const configService = {
    get: (key: string) => {
      const map: Record<string, string> = {
        'jwt.accessSecret': 'test-access-secret-1234567890123456',
        'jwt.refreshSecret': 'test-refresh-secret-1234567890123456',
        'jwt.accessExpiresIn': '15m',
        'jwt.refreshExpiresIn': '7d',
      };
      return map[key];
    },
  } as unknown as ConfigService;

  let service: AuthService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AuthService(mockPrisma as any, jwtService, configService);
  });

  it('registers a new user with hashed password and issues JWT pair', async () => {
    mockPrisma.user.findUnique.mockResolvedValue(null);
    mockPrisma.user.create.mockResolvedValue({
      id: 'u1',
      email: 'alice@acme.dev',
      fullName: 'Alice',
      jobTitle: 'Engineer',
      avatarUrl: null,
      isActive: true,
      lastLoginAt: new Date(),
      createdAt: new Date(),
    });
    mockPrisma.refreshToken.create.mockResolvedValue({ id: 'rt1' });

    const res = await service.register({
      email: 'Alice@Acme.dev',
      password: 'Password123!',
      fullName: 'Alice',
      jobTitle: 'Engineer',
    });

    expect(res.user.email).toBe('alice@acme.dev');
    expect(res.accessToken).toBeDefined();
    expect(res.refreshToken).toBeDefined();
    const createCall = mockPrisma.user.create.mock.calls[0][0];
    expect(createCall.data.passwordHash).not.toBe('Password123!');
    expect(await bcrypt.compare('Password123!', createCall.data.passwordHash)).toBe(true);
  });

  it('rejects duplicate registration', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ id: 'u1' });
    await expect(
      service.register({
        email: 'alice@acme.dev',
        password: 'Password123!',
        fullName: 'Alice',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects invalid login password', async () => {
    const hash = await bcrypt.hash('CorrectPass123!', 10);
    mockPrisma.user.findUnique.mockResolvedValue({
      id: 'u1',
      email: 'alice@acme.dev',
      passwordHash: hash,
      isActive: true,
    });

    await expect(
      service.login({ email: 'alice@acme.dev', password: 'WrongPassword!' }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('rotates refresh token on valid refresh and revokes old token', async () => {
    const pair = await service.issueTokenPair('u1', 'alice@acme.dev');
    mockPrisma.refreshToken.findUnique.mockResolvedValue({
      id: 'rt1',
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60000),
      user: { id: 'u1', email: 'alice@acme.dev', fullName: 'Alice' },
    });
    mockPrisma.refreshToken.update.mockResolvedValue({});

    const rotated = await service.refresh(pair.refreshToken);
    expect(rotated.accessToken).toBeDefined();
    expect(rotated.refreshToken).not.toBe(pair.refreshToken);
    expect(mockPrisma.refreshToken.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'rt1' } }),
    );
  });
});

describe('OrgMemberGuard (Cross-Tenant Isolation)', () => {
  it('blocks users who do not belong to the requested organization', async () => {
    const mockPrisma = {
      organizationMember: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
    };
    const guard = new OrgMemberGuard(mockPrisma as any);
    const ctx: any = {
      switchToHttp: () => ({
        getRequest: () => ({
          user: { id: 'user-from-org-a' },
          params: { orgId: 'org-b' },
        }),
      }),
    };

    await expect(guard.canActivate(ctx)).rejects.toThrow('You do not have access to this organization');
    expect(mockPrisma.organizationMember.findUnique).toHaveBeenCalledWith({
      where: { organizationId_userId: { organizationId: 'org-b', userId: 'user-from-org-a' } },
    });
  });

  it('allows organization members and attaches orgRole', async () => {
    const req: any = {
      user: { id: 'user-1' },
      params: { orgId: 'org-1' },
    };
    const mockPrisma = {
      organizationMember: {
        findUnique: jest.fn().mockResolvedValue({ role: 'PROJECT_MANAGER' }),
      },
    };
    const guard = new OrgMemberGuard(mockPrisma as any);
    const ctx: any = { switchToHttp: () => ({ getRequest: () => req }) };

    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(req.user.orgRole).toBe('PROJECT_MANAGER');
    expect(req.user.organizationId).toBe('org-1');
  });

  it('rejects missing orgId', async () => {
    const guard = new OrgMemberGuard({} as any);
    const ctx: any = {
      switchToHttp: () => ({ getRequest: () => ({ user: { id: 'u1' }, params: {} }) }),
    };
    await expect(guard.canActivate(ctx)).rejects.toThrow(BadRequestException);
  });
});
