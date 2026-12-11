import { Module } from '@nestjs/common';
import { coreModules, OutboxRelayHost } from '@busos/common';

import { env, SERVICE_NAME } from './config.js';
import { PrismaModule, PrismaService } from './prisma.service.js';
import { PeersService } from './peers.service.js';
import { FinanceController } from './finance.controller.js';
import { FinanceService } from './finance.service.js';
import { InternalController } from './internal.controller.js';
import { AccountingPeriodsService } from './ledger/accounting-periods.service.js';
import { ChartOfAccountsService } from './ledger/chart-of-accounts.service.js';
import { JournalPostingService } from './ledger/journal-posting.service.js';
import { LedgerController } from './ledger/ledger.controller.js';
import { LedgerReportsService } from './ledger/ledger-reports.service.js';
import { PeriodCloseChecklistService } from './ledger/period-close-checklist.service.js';
import { FxController } from './fx/fx.controller.js';
import { FxService } from './fx/fx.service.js';
import { TaxController } from './tax/tax.controller.js';
import { TaxService } from './tax/tax.service.js';

@Module({
  imports: coreModules({ serviceName: SERVICE_NAME, env, prismaService: PrismaService, prismaModule: PrismaModule }),
  controllers: [FinanceController, LedgerController, InternalController, FxController, TaxController],
  providers: [
    PeersService,
    FinanceService,
    ChartOfAccountsService,
    JournalPostingService,
    AccountingPeriodsService,
    LedgerReportsService,
    PeriodCloseChecklistService,
    FxService,
    TaxService,
    OutboxRelayHost(PrismaService),
  ],
})
export class AppModule {}
