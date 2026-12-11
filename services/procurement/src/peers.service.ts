import { Inject, Injectable } from '@nestjs/common';
import { INTERNAL_CLIENT } from '@busos/common';
import type { InternalClient } from '@busos/common';
import type { InternalApprovalRequest } from '@busos/contracts';

import { env } from './config.js';

/** Calls Approvals (four-eyes sign-off for a large purchase order before it can be sent to its
 * supplier - see PurchaseOrderService.approve). */
@Injectable()
export class PeersService {
  constructor(@Inject(INTERNAL_CLIENT) private readonly client: InternalClient) {}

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

  /** Polls an approval request's current outcome - see PurchaseOrderService.syncApprovalStatus. */
  getApprovalRequest(tenantId: string, approvalRequestId: string): Promise<InternalApprovalRequest> {
    return this.client.get<InternalApprovalRequest>(
      `${env.APPROVALS_URL}/api/v1/internal/approval-requests/${approvalRequestId}?tenantId=${tenantId}`,
    );
  }
}
