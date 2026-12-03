import { Logger, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule, JwtSignOptions } from '@nestjs/jwt';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { JwtAuthProvider } from './jwt-auth.provider.js';

@Module({
  imports: [
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const logger = new Logger(AuthModule.name);
        const configuredSecret = config.get<string>('JWT_SECRET');
        const isProd = config.get<string>('NODE_ENV') === 'production';

        if (!configuredSecret && isProd) {
          throw new Error('JWT_SECRET must be set in production');
        }

        const secret =
          configuredSecret ?? 'dev-only-jwt-secret-change-me-at-least-32-chars';

        if (secret.length < 32) {
          logger.warn(
            'JWT_SECRET is shorter than 32 characters; use a stronger secret in production.',
          );
        }

        const expiresIn = (config.get<string>('JWT_EXPIRES_IN') ??
          '7d') as JwtSignOptions['expiresIn'];

        return {
          secret,
          signOptions: { expiresIn },
        };
      },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtAuthProvider],
  exports: [AuthService],
})
export class AuthModule {}
