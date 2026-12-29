package com.vrevium.hris.platform.service;

import com.vrevium.hris.audit.service.AuditService;
import com.vrevium.hris.exception.BusinessException;
import com.vrevium.hris.platform.dto.PlatformSubscriptionDtos.PlanResponse;
import com.vrevium.hris.platform.dto.PlatformSubscriptionDtos.TenantSubscriptionResponse;
import com.vrevium.hris.platform.dto.SubscriptionEnforcementDtos.SubscriptionRequestCreate;
import com.vrevium.hris.platform.dto.SubscriptionEnforcementDtos.SubscriptionRequestResponse;
import com.vrevium.hris.platform.dto.SubscriptionEnforcementDtos.SubscriptionStatusResponse;
import com.vrevium.hris.platform.entity.SysSubscriptionPlan;
import com.vrevium.hris.platform.entity.TenantSubscription;
import com.vrevium.hris.platform.entity.TenantSubscriptionRequest;
import com.vrevium.hris.platform.repository.SysSubscriptionPlanRepository;
import com.vrevium.hris.platform.repository.TenantSubscriptionRepository;
import com.vrevium.hris.platform.repository.TenantSubscriptionRequestRepository;
import com.vrevium.hris.platform.service.TenantSubscriptionService.SubscriptionAccess;
import com.vrevium.hris.tenant.PlatformAdminTransactionCallback;
import com.vrevium.hris.tenant.TenantAwareTransactionCallback;
import com.vrevium.hris.tenant.entity.Tenant;
import com.vrevium.hris.tenant.repository.TenantRepository;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Task 2: tenant subscription status, paid-plan catalogue and plan requests,
 * plus the platform Owner/Billing review queue and activation.
 */
@Service
public class SubscriptionRequestService {

    private static final List<String> LIVE_STATUSES = List.of(
            TenantSubscription.STATUS_TRIAL,
            TenantSubscription.STATUS_ACTIVE,
            TenantSubscription.STATUS_PAST_DUE);
    private static final Set<String> REQUEST_STATUSES = Set.of(
            TenantSubscriptionRequest.STATUS_PENDING,
            TenantSubscriptionRequest.STATUS_APPROVED,
            TenantSubscriptionRequest.STATUS_REJECTED,
            TenantSubscriptionRequest.STATUS_CANCELLED);
    private static final ZoneId BILLING_ZONE = TenantSubscriptionService.BILLING_ZONE;

    private final TenantSubscriptionRequestRepository requestRepository;
    private final TenantSubscriptionRepository subscriptionRepository;
    private final SysSubscriptionPlanRepository planRepository;
    private final TenantSubscriptionService tenantSubscriptionService;
    private final PlatformSubscriptionService platformSubscriptionService;
    private final TenantRepository tenantRepository;
    private final TenantAwareTransactionCallback transactionCallback;
    private final PlatformAdminTransactionCallback platformAdminCallback;
    private final AuditService auditService;
    private final JdbcTemplate jdbcTemplate;

    public SubscriptionRequestService(
            TenantSubscriptionRequestRepository requestRepository,
            TenantSubscriptionRepository subscriptionRepository,
            SysSubscriptionPlanRepository planRepository,
            TenantSubscriptionService tenantSubscriptionService,
            PlatformSubscriptionService platformSubscriptionService,
            TenantRepository tenantRepository,
            TenantAwareTransactionCallback transactionCallback,
            PlatformAdminTransactionCallback platformAdminCallback,
            AuditService auditService,
            JdbcTemplate jdbcTemplate) {
        this.requestRepository = requestRepository;
        this.subscriptionRepository = subscriptionRepository;
        this.planRepository = planRepository;
        this.tenantSubscriptionService = tenantSubscriptionService;
        this.platformSubscriptionService = platformSubscriptionService;
        this.tenantRepository = tenantRepository;
        this.transactionCallback = transactionCallback;
        this.platformAdminCallback = platformAdminCallback;
        this.auditService = auditService;
        this.jdbcTemplate = jdbcTemplate;
    }

    // ------------------------------------------------------------------
    // Tenant-facing
    // ------------------------------------------------------------------

    public SubscriptionStatusResponse getStatus(UUID tenantId) {
        return transactionCallback.executeInTenant(tenantId, () -> {
            SubscriptionAccess access = tenantSubscriptionService.evaluateAccess(tenantId);
            if (access.pastDueNeedsRecord() || access.scheduledChangeDue()
                    || (access.locked() && access.trialExpired())) {
                access = tenantSubscriptionService.settleLifecycle(tenantId);
            }
            return new SubscriptionStatusResponse(
                    access.locked(),
                    access.status(),
                    access.subscriptionId(),
                    access.planCode(),
                    access.planName(),
                    access.currentPeriodStart(),
                    access.currentPeriodEnd(),
                    access.trialEndsAt(),
                    access.trialDaysRemaining(),
                    access.trialExpired());
        });
    }

    /**
     * Paid plans a tenant can request after the trial. The Free plan is trial
     * only and is never offered here.
     */
    public List<PlanResponse> listPaidPlans() {
        return platformSubscriptionService.listPlans().stream()
                .filter(plan -> plan.active() && plan.publicPlan() && isPaid(plan))
                .toList();
    }

    public List<SubscriptionRequestResponse> listTenantRequests(UUID tenantId) {
        return transactionCallback.executeInTenant(tenantId, () -> {
            Tenant tenant = tenantRepository.findById(tenantId).orElse(null);
            List<SubscriptionRequestResponse> responses = new ArrayList<>();
            for (TenantSubscriptionRequest request : requestRepository
                    .findAllByTenantIdAndIsDeletedFalseOrderByCreatedAtDesc(tenantId)) {
                SysSubscriptionPlan plan = planRepository.findById(request.getPlanId()).orElse(null);
                responses.add(toResponse(request, plan, tenant));
            }
            return responses;
        });
    }

    public SubscriptionRequestResponse createRequest(
            UUID tenantId, UUID actorId, SubscriptionRequestCreate request) {
        String code = normalizeCode(request.planCode());
        String note = trimToNull(request.note());
        return transactionCallback.executeInTenant(tenantId, () -> {
            SysSubscriptionPlan plan = planRepository.findByCodeAndIsDeletedFalse(code)
                    .orElseThrow(() -> new BusinessException(
                            HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "Unknown plan code"));
            if (!plan.isActive() || !plan.isPublicPlan()) {
                throw new BusinessException(
                        HttpStatus.BAD_REQUEST, "PLAN_NOT_AVAILABLE",
                        "This plan is not available for subscription");
            }
            if (!isPaidPlan(plan)) {
                throw new BusinessException(
                        HttpStatus.BAD_REQUEST, "PLAN_NOT_SUBSCRIBEABLE",
                        "The Free plan is trial only and cannot be chosen after expiry");
            }
            requestRepository.findFirstByTenantIdAndRequestStatusAndIsDeletedFalse(
                    tenantId, TenantSubscriptionRequest.STATUS_PENDING).ifPresent(existing -> {
                        throw new BusinessException(
                                HttpStatus.CONFLICT, "SUBSCRIPTION_REQUEST_PENDING",
                                "A subscription request is already pending");
                    });
            TenantSubscriptionRequest entity =
                    new TenantSubscriptionRequest(tenantId, plan.getPlanId(), note, actorId);
            requestRepository.saveAndFlush(entity);
            Map<String, Object> metadata = new LinkedHashMap<>();
            metadata.put("requestId", entity.getRequestId().toString());
            metadata.put("planCode", plan.getCode());
            auditService.record("SUBSCRIPTION_REQUESTED", "SUBSCRIPTION_REQUEST",
                    entity.getRequestId(), metadata);
            Tenant tenant = tenantRepository.findById(tenantId).orElse(null);
            return toResponse(entity, plan, tenant);
        });
    }

    // ------------------------------------------------------------------
    // Platform-facing
    // ------------------------------------------------------------------

    public List<SubscriptionRequestResponse> listPlatformRequests(
            String status, UUID tenantId) {
        String normalized = status == null || status.isBlank()
                ? null : status.trim().toUpperCase(Locale.ROOT);
        if (normalized != null && !REQUEST_STATUSES.contains(normalized)) {
            throw new BusinessException(
                    HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "Unsupported request status");
        }
        return platformAdminCallback.execute(() -> {
            StringBuilder sql = new StringBuilder("""
                    SELECT r.request_id, r.tenant_id, t.display_name, t.slug,
                           p.code AS plan_code, p.name AS plan_name,
                           r.request_status, r.note, r.decision_note, r.decided_by,
                           r.decided_at, r.subscription_id, r.created_by, r.created_at
                      FROM vrmhr_tenant.tenant_subscription_requests r
                      JOIN vrmhr_tenant.tenant_tenants t ON t.tenant_id = r.tenant_id
                      JOIN vrmhr_sys.sys_subscription_plans p ON p.plan_id = r.plan_id
                     WHERE r.is_deleted = FALSE
                    """);
            List<Object> args = new ArrayList<>();
            if (normalized != null) {
                sql.append(" AND r.request_status = ?");
                args.add(normalized);
            }
            if (tenantId != null) {
                sql.append(" AND r.tenant_id = ?");
                args.add(tenantId);
            }
            sql.append(" ORDER BY r.created_at DESC");
            return jdbcTemplate.query(sql.toString(), (rs, rowNum) -> {
                java.sql.Timestamp decidedAt = rs.getTimestamp("decided_at");
                return new SubscriptionRequestResponse(
                        rs.getObject("request_id", UUID.class),
                        rs.getObject("tenant_id", UUID.class),
                        rs.getString("display_name"),
                        rs.getString("slug"),
                        rs.getString("plan_code"),
                        rs.getString("plan_name"),
                        rs.getString("request_status"),
                        rs.getString("note"),
                        rs.getString("decision_note"),
                        rs.getObject("decided_by", UUID.class),
                        decidedAt == null ? null : decidedAt.toInstant(),
                        rs.getObject("subscription_id", UUID.class),
                        rs.getObject("created_by", UUID.class),
                        rs.getTimestamp("created_at").toInstant());
            }, args.toArray());
        });
    }

    public SubscriptionRequestResponse approveRequest(
            UUID requestId, String note, UUID actorId) {
        String decisionNote = trimToNull(note);
        return platformAdminCallback.execute(() -> {
            UUID tenantId = lockRequestTenant(requestId);
            return transactionCallback.executeInTenant(tenantId, () ->
                    approveInternal(requestId, tenantId, decisionNote, actorId));
        });
    }

    public SubscriptionRequestResponse rejectRequest(
            UUID requestId, String note, UUID actorId) {
        String decisionNote = trimToNull(note);
        return platformAdminCallback.execute(() -> {
            UUID tenantId = lockRequestTenant(requestId);
            return transactionCallback.executeInTenant(tenantId, () ->
                    rejectInternal(requestId, tenantId, decisionNote, actorId));
        });
    }

    private UUID lockRequestTenant(UUID requestId) {
        List<Map<String, Object>> rows = jdbcTemplate.queryForList("""
                SELECT tenant_id, request_status
                  FROM vrmhr_tenant.tenant_subscription_requests
                 WHERE request_id = ? AND is_deleted = FALSE
                   FOR UPDATE
                """, requestId);
        if (rows.isEmpty()) {
            throw new BusinessException(
                    HttpStatus.NOT_FOUND, "NOT_FOUND", "Subscription request was not found");
        }
        if (!TenantSubscriptionRequest.STATUS_PENDING.equals(
                rows.get(0).get("request_status"))) {
            throw new BusinessException(
                    HttpStatus.CONFLICT, "REQUEST_ALREADY_DECIDED",
                    "This subscription request has already been decided");
        }
        return (UUID) rows.get(0).get("tenant_id");
    }

    private SubscriptionRequestResponse approveInternal(
            UUID requestId, UUID tenantId, String decisionNote, UUID actorId) {
        TenantSubscriptionRequest request = requirePendingRequest(requestId, tenantId);
        SysSubscriptionPlan plan = planRepository.findByPlanIdAndIsDeletedFalse(request.getPlanId())
                .orElseThrow(() -> new BusinessException(
                        HttpStatus.BAD_REQUEST, "PLAN_NOT_AVAILABLE",
                        "The requested plan is no longer available"));
        if (!plan.isActive() || !isPaidPlan(plan)) {
            throw new BusinessException(
                    HttpStatus.BAD_REQUEST, "PLAN_NOT_AVAILABLE",
                    "The requested plan is no longer available");
        }
        LocalDate today = LocalDate.now(BILLING_ZONE);
        LocalDate periodEnd = today.plusDays(30);
                    List<TenantSubscription> live = subscriptionRepository
                    .findLiveForUpdate(tenantId, LIVE_STATUSES);
            String previousStatus;
            String previousPlanCode = null;
            UUID previousPlanId = null;
            TenantSubscription subscription;
            String historyType;
            if (live.isEmpty()) {
                previousStatus = null;
                historyType = "ASSIGNMENT";
                subscription = new TenantSubscription(
                        tenantId, plan.getPlanId(), TenantSubscription.STATUS_ACTIVE,
                        today, periodEnd, null, actorId);
                subscriptionRepository.saveAndFlush(subscription);
            } else {
                subscription = live.get(0);
                previousStatus = subscription.getSubscriptionStatus();
                SysSubscriptionPlan previousPlan = planRepository
                        .findById(subscription.getPlanId()).orElse(null);
                if (previousPlan != null) {
                    previousPlanId = previousPlan.getPlanId();
                    previousPlanCode = previousPlan.getCode();
                }
                historyType = "PLAN_CHANGE";
                subscription.markActive(plan.getPlanId(), today, periodEnd, actorId);
                subscription.setBillingCycle("MONTHLY");
                subscriptionRepository.saveAndFlush(subscription);
            }
        tenantSubscriptionService.syncUsage(tenantId, plan.getPlanId(), actorId);
        request.approve(actorId, decisionNote, subscription.getSubscriptionId());
        requestRepository.saveAndFlush(request);

        String reason = decisionNote == null ? "Subscription request approved" : decisionNote;
        jdbcTemplate.update("""
                INSERT INTO vrmhr_tenant.tenant_subscription_history
                    (history_id, tenant_id, subscription_id, from_plan_id, from_plan_code,
                     from_status, to_plan_id, to_plan_code, to_status, change_type,
                     reason, effective_date, changed_by)
                VALUES (gen_random_uuid(), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, tenantId, subscription.getSubscriptionId(),
                previousPlanId, previousPlanCode, previousStatus,
                plan.getPlanId(), plan.getCode(), TenantSubscription.STATUS_ACTIVE,
                historyType, reason, today, actorId);

        Map<String, Object> requestMeta = new LinkedHashMap<>();
        requestMeta.put("requestId", requestId.toString());
        requestMeta.put("planCode", plan.getCode());
        if (decisionNote != null) {
            requestMeta.put("note", decisionNote);
        }
        auditService.recordSystem(tenantId, "SUBSCRIPTION_REQUEST_APPROVED",
                "SUBSCRIPTION_REQUEST", requestId, requestMeta);
        auditService.recordPlatformEvent(actorId, "SUBSCRIPTION_REQUEST_APPROVED",
                "SUBSCRIPTION_REQUEST", requestId, requestMeta);

        Map<String, Object> activatedMeta = new LinkedHashMap<>();
        activatedMeta.put("tenantId", tenantId.toString());
        activatedMeta.put("subscriptionId", subscription.getSubscriptionId().toString());
        activatedMeta.put("planCode", plan.getCode());
        activatedMeta.put("requestId", requestId.toString());
        auditService.recordSystem(tenantId, "SUBSCRIPTION_ACTIVATED", "TENANT",
                tenantId, activatedMeta);
        auditService.recordPlatformEvent(actorId, "SUBSCRIPTION_ACTIVATED", "TENANT",
                tenantId, activatedMeta);
        notifyAdmins(tenantId,
                "SUBSCRIPTION_ACTIVATED",
                "Subscription activated",
                "Your subscription to " + plan.getName() + " is now active.",
                subscription.getSubscriptionId(),
                "/dashboard/settings/subscription");

        Tenant tenant = tenantRepository.findById(tenantId).orElse(null);
        return toResponse(request, plan, tenant);
    }

    private SubscriptionRequestResponse rejectInternal(
            UUID requestId, UUID tenantId, String decisionNote, UUID actorId) {
        TenantSubscriptionRequest request = requirePendingRequest(requestId, tenantId);
        request.reject(actorId, decisionNote);
        requestRepository.saveAndFlush(request);
        SysSubscriptionPlan plan = planRepository.findById(request.getPlanId()).orElse(null);
        Map<String, Object> metadata = new LinkedHashMap<>();
        metadata.put("requestId", requestId.toString());
        if (plan != null) {
            metadata.put("planCode", plan.getCode());
        }
        if (decisionNote != null) {
            metadata.put("note", decisionNote);
        }
        auditService.recordSystem(tenantId, "SUBSCRIPTION_REQUEST_REJECTED",
                "SUBSCRIPTION_REQUEST", requestId, metadata);
        auditService.recordPlatformEvent(actorId, "SUBSCRIPTION_REQUEST_REJECTED",
                "SUBSCRIPTION_REQUEST", requestId, metadata);
        String body = decisionNote == null
                ? "Your subscription request was not approved. Contact your administrator."
                : "Your subscription request was not approved: " + decisionNote;
        notifyAdmins(tenantId,
                "SUBSCRIPTION_REQUEST_REJECTED",
                "Subscription request rejected",
                body,
                requestId,
                "/dashboard/settings/subscription");
        Tenant tenant = tenantRepository.findById(tenantId).orElse(null);
        return toResponse(request, plan, tenant);
    }

    private TenantSubscriptionRequest requirePendingRequest(UUID requestId, UUID tenantId) {
        TenantSubscriptionRequest request = requestRepository
                .findByRequestIdAndTenantIdAndIsDeletedFalse(requestId, tenantId)
                .orElseThrow(() -> new BusinessException(
                        HttpStatus.NOT_FOUND, "NOT_FOUND",
                        "Subscription request was not found"));
        if (!TenantSubscriptionRequest.STATUS_PENDING.equals(request.getRequestStatus())) {
            throw new BusinessException(
                    HttpStatus.CONFLICT, "REQUEST_ALREADY_DECIDED",
                    "This subscription request has already been decided");
        }
        return request;
    }

    private void notifyAdmins(
            UUID tenantId, String templateCode, String title, String body,
            UUID entityId, String actionUrl) {
        List<UUID> admins = jdbcTemplate.queryForList("""
                SELECT DISTINCT u.tenant_user_id
                FROM vrmhr_tenant.tenant_users u
                JOIN vrmhr_iam.iam_user_role_assignments a
                  ON a.tenant_id = u.tenant_id AND a.tenant_user_id = u.tenant_user_id
                 AND a.is_deleted = FALSE AND a.is_active = TRUE
                JOIN vrmhr_iam.iam_roles r
                  ON r.role_id = a.role_id AND r.is_deleted = FALSE
                WHERE u.tenant_id = ?
                  AND u.is_deleted = FALSE AND u.is_active = TRUE
                  AND r.code IN ('TENANT_ADMIN', 'HR_ADMIN')
                """, UUID.class, tenantId);
        for (UUID adminId : admins) {
            jdbcTemplate.update("""
                    INSERT INTO vrmhr_notif.notif_notifications
                        (notification_id, tenant_id, user_id, template_code, title, body,
                         entity_type, entity_id, action_url, is_read, created_at)
                    VALUES (gen_random_uuid(), ?, ?, ?, ?, ?, 'SUBSCRIPTION', ?, ?, FALSE,
                            CURRENT_TIMESTAMP)
                    ON CONFLICT DO NOTHING
                    """, tenantId, adminId, templateCode, title, body, entityId, actionUrl);
        }
    }

    private SubscriptionRequestResponse toResponse(
            TenantSubscriptionRequest request, SysSubscriptionPlan plan, Tenant tenant) {
        return new SubscriptionRequestResponse(
                request.getRequestId(),
                request.getTenantId(),
                tenant == null ? null : tenant.getDisplayName(),
                tenant == null ? null : tenant.getSlug(),
                plan == null ? null : plan.getCode(),
                plan == null ? null : plan.getName(),
                request.getRequestStatus(),
                request.getNote(),
                request.getDecisionNote(),
                request.getDecidedBy(),
                request.getDecidedAt(),
                request.getSubscriptionId(),
                request.getCreatedBy(),
                request.getCreatedAt());
    }

    private boolean isPaid(PlanResponse plan) {
        return !"FREE".equalsIgnoreCase(plan.code())
                && (isPositive(plan.monthlyPrice()) || isPositive(plan.annualPrice()));
    }

    private boolean isPaidPlan(SysSubscriptionPlan plan) {
        return !"FREE".equalsIgnoreCase(plan.getCode())
                && (isPositive(plan.getMonthlyPrice()) || isPositive(plan.getAnnualPrice()));
    }

    private boolean isPositive(BigDecimal value) {
        return value != null && value.signum() > 0;
    }

    private String normalizeCode(String code) {
        return code == null ? "" : code.trim().toUpperCase(Locale.ROOT);
    }

    private String trimToNull(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
