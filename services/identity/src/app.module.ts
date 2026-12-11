import { Module } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { coreModules } from '@busos/common';

import { env, SERVICE_NAME } from './config.js';
import { PrismaModule, PrismaService } from './prisma.service.js';
import { AuthController } from './auth/auth.controller.js';
import { AuthService } from './auth/auth.service.js';
import { GoogleStrategy } from './auth/google.strategy.js';
import { TenancyController } from './tenancy/tenancy.controller.js';
import { TenancyService } from './tenancy/tenancy.service.js';
import { PeersService } from './peers.service.js';
import { InternalController } from './internal/internal.controller.js';
import { SessionsController } from './sessions/sessions.controller.js';
import { SessionsService } from './sessions/sessions.service.js';
import { PlatformController } from './platform/platform.controller.js';
import { PlatformService } from './platform/platform.service.js';
import { DevicesController } from './devices/devices.controller.js';
import { DevicesService } from './devices/devices.service.js';
import { DeviceSyncService } from './devices/device-sync.service.js';
import { SsoProviderController } from './sso/sso-provider.controller.js';
import { SsoProviderService } from './sso/sso-provider.service.js';
import { SsoAuthController } from './sso/sso-auth.controller.js';
import { SsoAuthService } from './sso/sso-auth.service.js';

@Module({
  imports: [
    ...coreModules({ serviceName: SERVICE_NAME, env, prismaService: PrismaService, prismaModule: PrismaModule }),
    PassportModule,
  ],
  controllers: [
    AuthController,
    TenancyController,
    InternalController,
    SessionsController,
    PlatformController,
    DevicesController,
    SsoProviderController,
    SsoAuthController,
  ],
  providers: [
    AuthService,
    TenancyService,
    PeersService,
    GoogleStrategy,
    SessionsService,
    PlatformService,
    DevicesService,
    DeviceSyncService,
    SsoProviderService,
    SsoAuthService,
  ],
})
export class AppModule {}
