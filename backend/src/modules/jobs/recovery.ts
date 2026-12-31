import { getLogger } from '../../config/logger.js';
import { ScanJobModel, ScanModel } from '../../models/index.js';

export interface RecoverySummary {
  releasedLeases: number;
  pausedScans: number;
  cancelledScans: number;
}

/**
 * Startup pause recovery:
 * 1. Release orphaned leases (`status: "queued"`, `lockedBy: null`, `leaseExpiresAt: null`).
 * 2. Finish pending cancellations as `cancelled`.
 * 3. Set every remaining `running` scan to `paused` / `keys_required`, since the vault is empty.
 * 4. Preserve all executions and findings.
 */
export async function runStartupRecovery(): Promise<RecoverySummary> {
  const logger = getLogger();

  const leaseRes = await ScanJobModel.updateMany(
    { status: 'leased' },
    {
      $set: {
        status: 'queued',
        lockedBy: null,
        leaseExpiresAt: null,
        lastHeartbeatAt: null,
      },
    }
  );

  // Finish pending cancellations
  const pendingCancelScans = await ScanModel.find({
    status: 'running',
    cancelRequestedAt: { $ne: null },
  })
    .select('_id')
    .lean();

  let cancelledScans = 0;
  for (const scan of pendingCancelScans) {
    const remainingCancel = await ScanJobModel.updateMany(
      { scanId: scan._id, status: { $in: ['queued', 'leased'] } },
      {
        $set: {
          status: 'cancelled',
          lockedBy: null,
          leaseExpiresAt: null,
        },
      }
    );
    await ScanModel.updateOne(
      { _id: scan._id },
      {
        $set: {
          status: 'cancelled',
          pauseReason: null,
          completedAt: new Date(),
        },
        $inc: {
          'counts.cancelled': remainingCancel.modifiedCount,
        },
      }
    );
    cancelledScans += 1;
  }

  // Pause all remaining running scans because the in-memory vault is empty on startup
  const pauseRes = await ScanModel.updateMany(
    {
      status: 'running',
      cancelRequestedAt: null,
    },
    {
      $set: {
        status: 'paused',
        pauseReason: 'keys_required',
      },
    }
  );

  const summary: RecoverySummary = {
    releasedLeases: leaseRes.modifiedCount,
    pausedScans: pauseRes.modifiedCount,
    cancelledScans,
  };

  logger.info(summary, 'Startup recovery complete');
  return summary;
}
