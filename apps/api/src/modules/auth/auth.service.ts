import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { createHash, randomUUID } from 'crypto';
import { parseDurationToMs } from '../../common/utils/duration.util';
import { PrismaService } from '../../database/prisma.service';
import { USER_PUBLIC_SELECT } from '../users/users.service';
import { LoginDto, RegisterDto } from './dto/auth.dto';

export interface SessionMeta {
  userAgent?: string;
  ipAddress?: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  async register(dto: RegisterDto, meta?: SessionMeta) {
    const email = dto.email.toLowerCase().trim();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException('An account with this email already exists');
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const user = await this.prisma.user.create({
      data: {
        email,
        passwordHash,
        fullName: dto.fullName.trim(),
        jobTitle: dto.jobTitle?.trim() || null,
        lastLoginAt: new Date(),
      },
      select: USER_PUBLIC_SELECT,
    });

    const tokens = await this.issueTokenPair(user.id, user.email, meta);
    return { user, ...tokens };
  }

  async login(dto: LoginDto, meta?: SessionMeta) {
    const email = dto.email.toLowerCase().trim();
    const userRecord = await this.prisma.user.findUnique({ where: { email } });

    if (!userRecord || !userRecord.isActive) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const passwordValid = await bcrypt.compare(dto.password, userRecord.passwordHash);
    if (!passwordValid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const user = await this.prisma.user.update({
      where: { id: userRecord.id },
      data: { lastLoginAt: new Date() },
      select: USER_PUBLIC_SELECT,
    });

    const tokens = await this.issueTokenPair(user.id, user.email, meta);
    return { user, ...tokens };
  }

  async refresh(refreshToken: string, meta?: SessionMeta) {
    const refreshSecret = this.configService.get<string>('jwt.refreshSecret')!;
    let payload: { sub: string; email: string; type: string };
    try {
      payload = await this.jwtService.verifyAsync(refreshToken, { secret: refreshSecret });
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    if (payload.type !== 'refresh') {
      throw new UnauthorizedException('Invalid token type');
    }

    const tokenHash = this.hashToken(refreshToken);
    const storedToken = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: { select: USER_PUBLIC_SELECT } },
    });

    if (!storedToken || storedToken.revokedAt || storedToken.expiresAt < new Date()) {
      throw new UnauthorizedException('Refresh session has been revoked or expired');
    }

    // Rotate refresh token atomically
    await this.prisma.refreshToken.update({
      where: { id: storedToken.id },
      data: { revokedAt: new Date() },
    });

    const tokens = await this.issueTokenPair(storedToken.user.id, storedToken.user.email, meta);
    return { user: storedToken.user, ...tokens };
  }

  async logout(userId: string, refreshToken?: string) {
    if (refreshToken) {
      const tokenHash = this.hashToken(refreshToken);
      await this.prisma.refreshToken.updateMany({
        where: { userId, tokenHash, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    } else {
      await this.prisma.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    return { success: true };
  }

  async getSessions(userId: string) {
    return this.prisma.refreshToken.findMany({
      where: {
        userId,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      select: {
        id: true,
        userAgent: true,
        ipAddress: true,
        expiresAt: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async issueTokenPair(userId: string, email: string, meta?: SessionMeta) {
    const accessSecret = this.configService.get<string>('jwt.accessSecret')!;
    const refreshSecret = this.configService.get<string>('jwt.refreshSecret')!;
    const accessExpiresIn = this.configService.get<string>('jwt.accessExpiresIn') ?? '15m';
    const refreshExpiresIn = this.configService.get<string>('jwt.refreshExpiresIn') ?? '7d';

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(
        { sub: userId, email, type: 'access' },
        { secret: accessSecret, expiresIn: accessExpiresIn as any },
      ),
      this.jwtService.signAsync(
        { sub: userId, email, type: 'refresh', jti: randomUUID() },
        { secret: refreshSecret, expiresIn: refreshExpiresIn as any },
      ),
    ]);

    const expiresAt = new Date(Date.now() + parseDurationToMs(refreshExpiresIn));
    await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash: this.hashToken(refreshToken),
        userAgent: meta?.userAgent?.slice(0, 255) ?? null,
        ipAddress: meta?.ipAddress?.slice(0, 64) ?? null,
        expiresAt,
      },
    });

    return { accessToken, refreshToken };
  }
}
