package com.vrevium.hris.platform.service;

import com.vrevium.hris.exception.BusinessException;
import com.vrevium.hris.platform.dto.PlatformSubscriptionDtos.TenantSubscriptionResponse;
import com.vrevium.hris.platform.dto.PlatformSubscriptionDtos.UsageResponse;
import com.vrevium.hris.platform.entity.SysSubscriptionPlan;
import com.vrevium.hris.platform.entity.TenantFeatureUsage;
import com.vrevium.hris.platform.entity.TenantSubscription;
import com.vrevium.hris.platform.repository.SysSubscriptionPlanRepository;
import com.vrevium.hris.platform.repository.TenantFeatureUsageRepository;
import com.vrevium.hris.platform.repository.TenantSubscriptionRepository;
import jakarta.persistence.EntityManager;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Tenant-owned subscription and usage.
 *
 * <p>Every method must run inside a tenant context: the underlying tables are
 * RLS-protected. {@link #provisionTrial(UUID, UUID)} is also called from tenant
 * registration, inside the provisioning transaction.</p>
 */
@Service
public class TenantSubscriptionService {

    private static final List<String> LIVE_STATUSES =
            List.of(TenantSubscription.STATUS_TRIAL,
                    TenantSubscription.STATUS_ACTIVE,
                    TenantSubscription.STATUS_PAST_DUE);

    private final TenantSubscriptionRepository subscriptionRepository;
    private final TenantFeatureUsageRepository usageRepository;
    private final SysSubscriptionPlanRepository planRepository;
    private final PlatformDefaultsService defaultsService;
    private final EntityManager entityManager;

    public TenantSubscriptionService(
            TenantSubscriptionRepository subscriptionRepository,
            TenantFeatureUsageRepository usageRepository,
            SysSubscriptionPlanRepository planRepository,
            PlatformDefaultsService defaultsService,
            EntityManager entityManager) {
        this.subscriptionRepository = subscriptionRepository;
        this.usageRepository = usageRepository;
        this.planRepository = planRepository;
        this.defaultsService = defaultsService;
        this.entityManager = entityManager;
    }

    /**
     * Creates the initial TRIAL subscription on the platform default plan and
     * populates the current-period usage meters. Idempotent: an existing live
     * subscription is left untouched.
     */
    @Transactional
    public void provisionTrial(UUID tenantId, UUID actorId) {
        if (subscriptionRepository
                .findFirstByTenantIdAndSubscriptionStatusInAndIsDeletedFalseOrderByCreatedAtDesc(
                        tenantId, LIVE_STATUSES)
                .isPresent()) {
            return;
        }

        PlatformDefaultsService.TenantDefaults defaults = defaultsService.load();
        SysSubscriptionPlan plan = planRepository.findByCodeAndIsDeletedFalse(defaults.defaultPlanCode())
                .orElseThrow(() -> new BusinessException(
                        HttpStatus.INTERNAL_SERVER_ERROR,
                        "PLAN_NOT_CONFIGURED",
                        "The default subscription plan is not configured"));

        int trialDays = plan.getTrialDays() > 0 ? plan.getTrialDays() : defaults.trialDays();
        LocalDate periodStart = LocalDate.now();
        LocalDate periodEnd = periodStart.plusDays(Math.max(trialDays, 1));
        Instant trialEndsAt = periodEnd.atStartOfDay(java.time.ZoneOffset.UTC).toInstant();

        subscriptionRepository.saveAndFlush(new TenantSubscription(
                tenantId,
                plan.getPlanId(),
                TenantSubscription.STATUS_TRIAL,
                periodStart,
                periodEnd,
                trialEndsAt,
                actorId));

        syncUsage(tenantId, plan.getPlanId(), actorId);
    }

    @Transactional(readOnly = true)
    public TenantSubscriptionResponse getSubscription(UUID tenantId) {
        TenantSubscription subscription = liveSubscription(tenantId);
        SysSubscriptionPlan plan = planRepository.findById(subscription.getPlanId())
                .orElseThrow(() -> new BusinessException(
                        HttpStatus.NOT_FOUND, "NOT_FOUND", "Subscription plan was not found"));

        long trialDaysRemaining = 0;
        if (subscription.getTrialEndsAt() != null) {
            trialDaysRemaining = Math.max(0,
                    ChronoUnit.DAYS.between(Instant.now(), subscription.getTrialEndsAt()));
        }

        return new TenantSubscriptionResponse(
                subscription.getSubscriptionId(),
                tenantId,
                plan.getCode(),
                plan.getName(),
                subscription.getSubscriptionStatus(),
                subscription.getCurrentPeriodStart(),
                subscription.getCurrentPeriodEnd(),
                subscription.getTrialEndsAt(),
                trialDaysRemaining,
                currentUsage(tenantId, plan.getPlanId()));
    }

    @Transactional(readOnly = true)
    public List<UsageResponse> getUsage(UUID tenantId) {
        TenantSubscription subscription = liveSubscription(tenantId);
        return currentUsage(tenantId, subscription.getPlanId());
    }

    /**
     * WF-TENANT-003: enforces a plan limit inside a create path that already
     * runs in the tenant transaction. Unlimited plans and tenants without a
     * live subscription are not blocked. The count is read live from the same
     * tables that `GET /tenant/usage` reports.
     */
    public void requireCapacity(UUID tenantId, String featureCode) {
        requireCapacityFor(tenantId, featureCode, 1);
    }

    /**
     * Checks that the tenant can add {@code additional} records of the metered
     * feature before a bulk operation writes any row.
     */
    public void requireCapacityFor(UUID tenantId, String featureCode, int additional) {
        TenantSubscription subscription = subscriptionRepository
                .findFirstByTenantIdAndSubscriptionStatusInAndIsDeletedFalseOrderByCreatedAtDesc(
                        tenantId, LIVE_STATUSES)
                .orElse(null);
        if (subscription == null) {
            return;
        }
        PlanFeature feature = planFeatures(subscription.getPlanId()).get(featureCode);
        if (feature == null || feature.limit() == null) {
            return;
        }
        long currentValue = switch (featureCode) {
            case "MAX_EMPLOYEES" -> countRows("vrmhr_emp.emp_employees");
            case "MAX_BRANCHES" -> countRows("vrmhr_org.org_branches");
            default -> 0;
        };
        if (currentValue + Math.max(additional, 1) > feature.limit()) {
            throw new BusinessException(
                    HttpStatus.CONFLICT,
                    "PLAN_LIMIT_REACHED",
                    "The tenant plan limit for " + featureCode + " has been reached");
        }
    }

    private TenantSubscription liveSubscription(UUID tenantId) {
        return subscriptionRepository
                .findFirstByTenantIdAndSubscriptionStatusInAndIsDeletedFalseOrderByCreatedAtDesc(
                        tenantId, LIVE_STATUSES)
                .orElseThrow(() -> new BusinessException(
                        HttpStatus.NOT_FOUND,
                        "SUBSCRIPTION_NOT_FOUND",
                        "This tenant has no active subscription"));
    }

    /**
     * Returns one row per plan feature, with the stored meter value refreshed
     * against the live count for the features this phase can measure.
     */
    private List<UsageResponse> currentUsage(UUID tenantId, UUID planId) {
        Map<String, PlanFeature> planFeatures = planFeatures(planId);
        List<TenantFeatureUsage> stored = usageRepository
                .findAllByTenantIdAndIsDeletedFalseOrderByFeatureCodeAsc(tenantId);
        Map<String, TenantFeatureUsage> byCode = new LinkedHashMap<>();
        stored.forEach(usage -> byCode.put(usage.getFeatureCode(), usage));

        long employeeCount = countRows("vrmhr_emp.emp_employees");
        long branchCount = countRows("vrmhr_org.org_branches");

        List<UsageResponse> responses = new ArrayList<>();
        planFeatures.forEach((code, feature) -> {
            TenantFeatureUsage usage = byCode.get(code);
            long currentValue = switch (code) {
                case "MAX_EMPLOYEES" -> employeeCount;
                case "MAX_BRANCHES" -> branchCount;
                default -> usage == null ? 0 : usage.getCurrentValue();
            };
            Long limit = feature.limit();
            boolean unlimited = limit == null;
            Long remaining = unlimited ? null : Math.max(0, limit - currentValue);
            responses.add(new UsageResponse(
                    code,
                    feature.name(),
                    currentValue,
                    limit,
                    remaining,
                    unlimited,
                    usage == null ? null : usage.getPeriodStart(),
                    usage == null ? null : usage.getPeriodEnd()));
        });
        return responses;
    }

    private long countRows(String qualifiedTable) {
        Object result = entityManager
                .createNativeQuery("SELECT count(*) FROM " + qualifiedTable + " WHERE is_deleted = FALSE")
                .getSingleResult();
        return ((Number) result).longValue();
    }

    private record PlanFeature(String name, Long limit) {
    }

    @SuppressWarnings("unchecked")
    private Map<String, PlanFeature> planFeatures(UUID planId) {
        List<Object[]> rows = entityManager
                .createNativeQuery("""
                        SELECT f.feature_code, f.name, pf.limit_value
                        FROM vrmhr_sys.sys_plan_features pf
                        JOIN vrmhr_sys.sys_features f ON f.feature_id = pf.feature_id
                        WHERE pf.plan_id = ?1
                          AND f.is_active = TRUE
                          AND f.is_deleted = FALSE
                        ORDER BY f.sort_order, f.feature_code
                        """)
                .setParameter(1, planId)
                .getResultList();
        Map<String, PlanFeature> features = new LinkedHashMap<>();
        for (Object[] row : rows) {
            Long limit = row[2] == null ? null : ((Number) row[2]).longValue();
            features.put(row[0].toString(), new PlanFeature(row[1].toString(), limit));
        }
        return features;
    }

    /**
     * Writes the plan's limit matrix into the tenant's current-period meters.
     * Existing meter values for the current period are preserved.
     */
    @Transactional
    public void syncUsage(UUID tenantId, UUID planId, UUID actorId) {
        LocalDate today = LocalDate.now();
        LocalDate periodStart = today.withDayOfMonth(1);
        LocalDate periodEnd = today.withDayOfMonth(today.lengthOfMonth());
        Map<String, PlanFeature> features = planFeatures(planId);

        for (Map.Entry<String, PlanFeature> entry : features.entrySet()) {
            TenantFeatureUsage usage = usageRepository
                    .findByTenantIdAndFeatureCodeAndPeriodStartAndIsDeletedFalse(
                            tenantId, entry.getKey(), periodStart)
                    .orElse(null);
            if (usage == null) {
                usageRepository.save(new TenantFeatureUsage(
                        tenantId,
                        entry.getKey(),
                        0,
                        entry.getValue().limit(),
                        periodStart,
                        periodEnd,
                        actorId));
            } else {
                usage.updateUsage(usage.getCurrentValue(), entry.getValue().limit(), actorId);
                usageRepository.save(usage);
            }
        }
        // GAP-M2-03: remove meters for features no longer on this plan (for
        // example retired features or features dropped by a plan change) so
        // the stored usage matches the plan's advertised entitlements.
        for (TenantFeatureUsage stored : usageRepository
                .findAllByTenantIdAndPeriodStartAndIsDeletedFalseOrderByFeatureCodeAsc(
                        tenantId, periodStart)) {
            if (!features.containsKey(stored.getFeatureCode())) {
                stored.softDelete(actorId);
                usageRepository.save(stored);
            }
        }
        usageRepository.flush();
    }
}
