package com.vrevium.hris.scheduler.service;

import com.vrevium.hris.audit.service.AuditService;
import com.vrevium.hris.billing.BillingAutopayService;
import com.vrevium.hris.billing.BillingEventService;
import com.vrevium.hris.billing.BillingService;
import com.vrevium.hris.scheduler.entity.JobRun;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Scheduled billing maintenance every 15 minutes (G-05/G-15): expires stale
 * PENDING orders, retries the outbox event queue with dead-letter alerts, and
 * reconciles captured Razorpay payments for the tenant.
 */
@Component
public class BillingReconcileJob implements TenantJob {

    private final JdbcTemplate jdbc;
    private final BillingService billingService;
    private final BillingEventService eventService;
    private final AuditService auditService;
    private final BillingAutopayService autopayService;

    public BillingReconcileJob(JdbcTemplate jdbc, BillingService billingService,
                               BillingEventService eventService, AuditService auditService,
                               BillingAutopayService autopayService) {
        this.jdbc = jdbc;
        this.billingService = billingService;
        this.eventService = eventService;
        this.auditService = auditService;
        this.autopayService = autopayService;
    }

    @Override
    public String name() {
        return JobRun.BILLING_RECONCILE;
    }

    @Override
    public int execute(UUID tenantId) {
        int processed = 0;
        List<Map<String, Object>> stale = jdbc.queryForList("""
                SELECT order_id, book_mode FROM vrmhr_billing.billing_orders
                WHERE tenant_id = ? AND order_status = 'PENDING'
                  AND expires_at IS NOT NULL AND expires_at < CURRENT_TIMESTAMP
                  AND is_deleted = FALSE
                FOR UPDATE
                """, tenantId);
        for (Map<String, Object> order : stale) {
            UUID orderId = (UUID) order.get("order_id");
            jdbc.update("""
                    UPDATE vrmhr_billing.billing_orders
                    SET order_status = 'EXPIRED', updated_at = CURRENT_TIMESTAMP,
                        row_version = row_version + 1
                    WHERE order_id = ?
                    """, orderId);
            Map<String, Object> meta = new LinkedHashMap<>();
            meta.put("orderId", orderId.toString());
            meta.put("tenantId", tenantId.toString());
            meta.put("reason", "ORDER_EXPIRED");
            auditService.recordSystem(tenantId, "BILLING_ORDER_EXPIRED", "BILLING_PAYMENT",
                    orderId, meta);
            eventService.enqueue("ORDER_EXPIRED", "ORDER_EXPIRED:" + orderId, tenantId, orderId,
                    meta, order.get("book_mode") == null ? "DEMO" : order.get("book_mode").toString());
            processed++;
        }
        processed += eventService.processDueForTenant(tenantId);
        processed += billingService.reconcileTenantPending(tenantId);
        processed += billingService.reconcileTenantRefunds(tenantId);
        processed += autopayService.processTenant(tenantId);
        return processed;
    }
}
