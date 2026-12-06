package com.vrevium.hris.dashboard.dto;

import java.time.Instant;
import java.util.UUID;

/**
 * One event from the append-only employee, attendance, or leave history
 * tables. Phase 9 replaces this union with a dedicated audit log.
 */
public record RecentActivity(
        String eventType,
        Instant occurredAt,
        UUID actorUserId,
        String actorName,
        String summary,
        UUID referenceId,
        String referenceType) {
}
