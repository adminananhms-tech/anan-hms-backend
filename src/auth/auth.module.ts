/**
 * File: auth.module.ts
 *
 * Purpose:
 * Configures JWT authentication, Passport strategy registration, and dependency injection
 * for user authentication and authorization in Anan HMS.
 *
 * Why this file exists:
 * Binds the AuthService, JwtStrategy, and AuthController together with dynamic JWT configuration.
 * Configures session lifetime to 24 hours so active clinical sessions persist for 24 hours,
 * after which tokens expire and require re-authentication.
 *
 * Important:
 * - Session lifetime is set to 24 hours (24h).
 * - Depends on JWT_ACCESS_SECRET from ConfigService.
 *
 * Related features:
 * User login, token refresh, protected API routes, RBAC guards.
 */
import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthService } from './services/auth.service';
import { AuthController } from './controllers/auth.controller';
import { JwtStrategy } from './jwt.strategy';

@Module({
  imports: [
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => ({
        secret:
          configService.get<string>('JWT_ACCESS_SECRET') ||
          'super-secret-access-token-key-123',
        signOptions: { expiresIn: '24h' },
      }),
      inject: [ConfigService],
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy],
  exports: [AuthService, JwtStrategy, PassportModule],
})
export class AuthModule {}
