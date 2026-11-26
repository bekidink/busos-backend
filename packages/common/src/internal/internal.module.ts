import { type DynamicModule, Global, Module } from '@nestjs/common';

import { InternalClient, type InternalClientOptions } from './internal-client.js';

export const INTERNAL_CLIENT = Symbol('INTERNAL_CLIENT');

/** One shared InternalClient per service process; peer base URLs are passed per call. */
@Global()
@Module({})
export class InternalModule {
  static forRoot(options: InternalClientOptions): DynamicModule {
    return {
      module: InternalModule,
      providers: [{ provide: INTERNAL_CLIENT, useValue: new InternalClient(options) }],
      exports: [INTERNAL_CLIENT],
    };
  }
}
