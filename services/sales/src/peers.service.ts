import { Inject, Injectable } from '@nestjs/common';
import { badRequest, INTERNAL_CLIENT } from '@busos/common';
import type { InternalClient } from '@busos/common';
import type { InternalApprovalRequest, InternalBookingSummary } from '@busos/contracts';

import { env } from './config.js';

/** Calls Booking (reconciliation reads) and Approvals (four-eyes sign-off for a large
 * corporate-account credit-limit increase - see SalesService.updateCorporateAccount). */
@Injectable()
export class PeersService {
  constructor(@Inject(INTERNAL_CLIENT) private readonly client: InternalClient) {}

  async listConfirmedBookingsFor(
    tenantId: string,
    filters: { brokerId?: string; agentId?: string; from?: string; to?: string },
  ): Promise<InternalBookingSummary[]> {
    const params = new URLSearchParams({ tenantId });
    if (filters.brokerId) params.set('brokerId', filters.brokerId);
    if (filters.agentId) params.set('agentId', filters.agentId);
    if (filters.from) params.set('from', filters.from);
    if (filters.to) params.set('to', filters.to);
    try {
      return await this.client.get<InternalBookingSummary[]>(`${env.BOOKING_URL}/api/v1/internal/bookings?${params}`);
    } catch {
      throw badRequest('bookings_unavailable', 'Could not look up bookings from the booking service.');
    }
  }

  /** Opens a PENDING four-eyes approval request against the approvals service. */
  createApprovalRequest(body: {
    tenantId: string;
    requestType: string;
    referenceId: string;
    requestedByUserId: string;
    amountCents?: number;
    reason: string;
  }): Promise<InternalApprovalRequest> {
    return this.client.post<InternalApprovalRequest>(`${env.APPROVALS_URL}/api/v1/internal/approval-requests`, body);
  }

  /** Polls an approval request's current outcome - see SalesService.syncCreditLimitApprovalStatus. */
  getApprovalRequest(tenantId: string, approvalRequestId: string): Promise<InternalApprovalRequest> {
    return this.client.get<InternalApprovalRequest>(
      `${env.APPROVALS_URL}/api/v1/internal/approval-requests/${approvalRequestId}?tenantId=${tenantId}`,
    );
  }
}
