import { ExecutionContext, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  AuthenticationError,
  AuthenticationProvider,
  AuthenticationRegistry,
  AuthenticationResult,
} from '@nestjs/authentication';
import { AuthService } from './auth.service.js';
import { SafeUser } from './auth.types.js';

@Injectable()
export class JwtAuthProvider extends AuthenticationProvider<SafeUser> {
  constructor(
    private readonly jwtService: JwtService,
    private readonly authService: AuthService,
    registry: AuthenticationRegistry,
  ) {
    super();
    registry.registerProvider(this);
  }

  async authenticate(
    context: ExecutionContext,
  ): Promise<AuthenticationResult<SafeUser> | null> {
    const header = this.header(context, 'authorization');
    if (!header?.startsWith('Bearer ')) {
      return null;
    }

    const token = header.slice(7).trim();
    if (!token) {
      throw new AuthenticationError('Invalid or expired token');
    }

    let sub: string;
    try {
      const payload = await this.jwtService.verifyAsync<{ sub: string }>(token);
      sub = payload.sub;
    } catch {
      throw new AuthenticationError('Invalid or expired token');
    }

    const user = await this.authService.findSafeUserById(sub);
    if (!user) {
      throw new AuthenticationError('Invalid or expired token');
    }

    return { user };
  }

  challenge(): string {
    return 'Bearer';
  }
}
