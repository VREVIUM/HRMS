package com.vrevium.hris.lev.service;

import com.vrevium.hris.audit.service.AuditService;
import com.vrevium.hris.common.audit.AuditActor;
import com.vrevium.hris.lev.dto.LeavePolicyRequest;
import com.vrevium.hris.lev.dto.LeavePolicyResponse;
import com.vrevium.hris.lev.entity.LeavePolicy;
import com.vrevium.hris.lev.entity.LeaveType;
import com.vrevium.hris.lev.mapper.LeaveMapper;
import com.vrevium.hris.lev.repository.LeavePolicyRepository;
import com.vrevium.hris.lev.repository.LeaveTypeRepository;
import com.vrevium.hris.lev.validation.LeaveValidation;
import com.vrevium.hris.org.repository.WorkLocationRepository;
import com.vrevium.hris.platform.entity.SysLeaveCategory;
import com.vrevium.hris.platform.repository.SysLeaveCategoryRepository;
import com.vrevium.hris.security.AuthenticatedUser;
import com.vrevium.hris.tenant.TenantAwareTransactionCallback;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
public class LeavePolicyService {

    private static final LocalDate OPEN_ENDED = LocalDate.of(9999, 12, 31);

    private final LeavePolicyRepository policyRepository;
    private final LeaveTypeRepository typeRepository;
    private final WorkLocationRepository workLocationRepository;
    private final SysLeaveCategoryRepository categoryRepository;
    private final LeaveWorkflowService workflowService;
    private final TenantAwareTransactionCallback transactionCallback;
    private final AuditActor auditActor;
    private final AuditService auditService;

    public LeavePolicyService(
            LeavePolicyRepository policyRepository,
            LeaveTypeRepository typeRepository,
            WorkLocationRepository workLocationRepository,
            SysLeaveCategoryRepository categoryRepository,
            LeaveWorkflowService workflowService,
            TenantAwareTransactionCallback transactionCallback,
            AuditActor auditActor,
            AuditService auditService) {
        this.policyRepository = policyRepository;
        this.typeRepository = typeRepository;
        this.workLocationRepository = workLocationRepository;
        this.categoryRepository = categoryRepository;
        this.workflowService = workflowService;
        this.transactionCallback = transactionCallback;
        this.auditActor = auditActor;
        this.auditService = auditService;
    }

    public List<LeavePolicyResponse> list(
            UUID leaveTypeId, UUID workLocationId, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        return transactionCallback.executeInTenant(tenantId, () -> {
            List<LeavePolicy> policies = policyRepository.search(leaveTypeId, workLocationId);
            Map<UUID, LeaveType> types = typeMap(
                    policies.stream().map(LeavePolicy::getLeaveTypeId).toList());
            Map<UUID, SysLeaveCategory> categories = categoryMap(
                    policies.stream().map(LeavePolicy::getLeaveCategoryId).toList());
            return policies.stream()
                    .map(policy -> {
                        SysLeaveCategory category = policy.getLeaveCategoryId() == null
                                ? null : categories.get(policy.getLeaveCategoryId());
                        return LeaveMapper.toResponse(
                                policy,
                                types.get(policy.getLeaveTypeId()),
                                category == null ? null : category.getCode(),
                                category == null ? null : category.getName());
                    })
                    .toList();
        });
    }

    public LeavePolicyResponse create(
            LeavePolicyRequest request, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        UUID actorId = auditActor.requireActorId();
        ValidatedPolicy values = validate(request);

        return transactionCallback.executeInTenant(tenantId, () -> {
            LeaveType type = requireType(values.leaveTypeId());
            ensureNoOverlap(values, null);
            LeavePolicy policy = new LeavePolicy(
                    tenantId,
                    values.leaveTypeId(),
                    values.leaveCategoryId(),
                    values.annualEntitlementDays(),
                    values.accrualFrequency(),
                    values.carryForwardEnabled(),
                    values.maxCarryForwardDays(),
                    values.maxConsecutiveDays(),
                    values.halfDayAllowed(),
                    values.allowsNegativeBalance(),
                    values.requiresManagerApproval(),
                    values.requiresHrFinalApproval(),
                    values.applicableWorkLocationId(),
                    values.effectiveFrom(),
                    values.effectiveTo(),
                    actorId);
            if (request.active() != null && !request.active()) {
                policy.changeActive(false, actorId);
            }
            try {
                LeavePolicy saved = policyRepository.saveAndFlush(policy);
                workflowService.ensureDefaultWorkflow(tenantId, saved, actorId);
                auditService.record("LEAVE_POLICY_CREATED", "LEAVE_POLICY",
                        saved.getLeavePolicyId(),
                        Map.of("leaveTypeId", saved.getLeaveTypeId()));
                return LeaveMapper.toResponse(saved, type);
            } catch (DataIntegrityViolationException exception) {
                if (LeaveValidation.isUniqueViolation(exception)) {
                    throw LeaveValidation.leavePolicyOverlap();
                }
                throw exception;
            }
        });
    }

    public LeavePolicyResponse update(
            UUID leavePolicyId, LeavePolicyRequest request, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        UUID actorId = auditActor.requireActorId();
        ValidatedPolicy values = validate(request);

        return transactionCallback.executeInTenant(tenantId, () -> {
            LeavePolicy policy = policyRepository.findActiveById(leavePolicyId)
                    .orElseThrow(() -> LeaveValidation.notFound("Leave policy"));
            LeaveType type = requireType(values.leaveTypeId());
            if (!policy.getLeaveTypeId().equals(values.leaveTypeId())) {
                throw LeaveValidation.validationError(
                        "A policy cannot be moved to a different leave type");
            }
            ensureNoOverlap(values, leavePolicyId);
            boolean active = request.active() == null ? policy.isActive() : request.active();
            // PUT from the edit form does not always include the category link;
            // treat an omitted value as "keep the existing link" rather than
            // silently clearing it.
            policy.update(
                    values.leaveCategoryId() == null
                            ? policy.getLeaveCategoryId()
                            : values.leaveCategoryId(),
                    values.annualEntitlementDays(),
                    values.accrualFrequency(),
                    values.carryForwardEnabled(),
                    values.maxCarryForwardDays(),
                    values.maxConsecutiveDays(),
                    values.halfDayAllowed(),
                    values.allowsNegativeBalance(),
                    values.requiresManagerApproval(),
                    values.requiresHrFinalApproval(),
                    values.applicableWorkLocationId(),
                    values.effectiveFrom(),
                    values.effectiveTo(),
                    active,
                    actorId);
            try {
                LeavePolicy saved = policyRepository.saveAndFlush(policy);
                auditService.record("LEAVE_POLICY_UPDATED", "LEAVE_POLICY",
                        saved.getLeavePolicyId(),
                        Map.of("leaveTypeId", saved.getLeaveTypeId()));
                return LeaveMapper.toResponse(saved, type);
            } catch (DataIntegrityViolationException exception) {
                if (LeaveValidation.isUniqueViolation(exception)) {
                    throw LeaveValidation.leavePolicyOverlap();
                }
                throw exception;
            }
        });
    }

    public void delete(UUID leavePolicyId, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        UUID actorId = auditActor.requireActorId();
        transactionCallback.executeInTenant(tenantId, () -> {
            LeavePolicy policy = policyRepository.findActiveById(leavePolicyId)
                    .orElseThrow(() -> LeaveValidation.notFound("Leave policy"));
            policy.softDelete(actorId);
            policyRepository.saveAndFlush(policy);
            auditService.record("LEAVE_POLICY_DELETED", "LEAVE_POLICY",
                    policy.getLeavePolicyId(), Map.of("leaveTypeId", policy.getLeaveTypeId()));
            return null;
        });
    }

    /**
     * Most specific active policy for the leave type, employee location and
     * date. Must be called inside a tenant transaction.
     */
    public LeavePolicy applicablePolicy(
            UUID leaveTypeId, UUID workLocationId, LocalDate onDate) {
        return policyRepository.findApplicable(leaveTypeId, workLocationId, onDate)
                .stream()
                .findFirst()
                .orElseThrow(LeaveValidation::leavePolicyMissing);
    }

    public LeavePolicy applicablePolicyForYear(
            UUID leaveTypeId, UUID workLocationId, int year) {
        LocalDate yearStart = LocalDate.of(year, 1, 1);
        LocalDate yearEnd = LocalDate.of(year, 12, 31);
        return policyRepository.findActiveForYear(yearStart, yearEnd).stream()
                .filter(policy -> policy.getLeaveTypeId().equals(leaveTypeId))
                .filter(policy -> policy.getApplicableWorkLocationId() == null
                        || policy.getApplicableWorkLocationId().equals(workLocationId))
                .sorted((left, right) -> {
                    boolean leftSpecific = left.getApplicableWorkLocationId() != null;
                    boolean rightSpecific = right.getApplicableWorkLocationId() != null;
                    if (leftSpecific != rightSpecific) {
                        return leftSpecific ? -1 : 1;
                    }
                    return right.getEffectiveFrom().compareTo(left.getEffectiveFrom());
                })
                .findFirst()
                .orElse(null);
    }

    public LeaveType requireType(UUID leaveTypeId) {
        return typeRepository.findActiveById(leaveTypeId)
                .orElseThrow(() -> LeaveValidation.notFound("Leave type"));
    }

    private void ensureNoOverlap(ValidatedPolicy values, UUID excludedId) {
        LocalDate upperBound = values.effectiveTo() == null
                ? OPEN_ENDED : values.effectiveTo();
        if (policyRepository.existsOverlapping(
                values.leaveTypeId(),
                values.applicableWorkLocationId(),
                values.effectiveFrom(),
                upperBound,
                excludedId)) {
            throw LeaveValidation.leavePolicyOverlap();
        }
    }

    private ValidatedPolicy validate(LeavePolicyRequest request) {
        if (request.leaveTypeId() == null) {
            throw LeaveValidation.validationError("Leave type is required");
        }
        BigDecimal entitlement = request.annualEntitlementDays();
        if (entitlement == null) {
            throw LeaveValidation.validationError("Annual entitlement is required");
        }
        if (entitlement.stripTrailingZeros().scale() > 2) {
            throw LeaveValidation.validationError(
                    "Annual entitlement supports at most two decimal places");
        }
        entitlement = entitlement.setScale(2, RoundingMode.UNNECESSARY);
        if (entitlement.compareTo(BigDecimal.ZERO) <= 0
                || entitlement.compareTo(new BigDecimal("365")) > 0) {
            throw LeaveValidation.validationError(
                    "Annual entitlement must be greater than 0 and at most 365 days");
        }
        String accrual = LeaveValidation.normalizeAccrualFrequency(
                request.accrualFrequency());
        boolean carryForward = Boolean.TRUE.equals(request.carryForwardEnabled());
        BigDecimal maxCarry = request.maxCarryForwardDays();
        if (maxCarry != null) {
            if (maxCarry.stripTrailingZeros().scale() > 2) {
                throw LeaveValidation.validationError(
                        "Maximum carry-forward supports at most two decimal places");
            }
            maxCarry = maxCarry.setScale(2, RoundingMode.UNNECESSARY);
            if (maxCarry.compareTo(BigDecimal.ZERO) < 0) {
                throw LeaveValidation.validationError(
                        "Maximum carry-forward cannot be negative");
            }
        }
        if (carryForward && maxCarry == null) {
            throw LeaveValidation.validationError(
                    "Maximum carry-forward is required when carry-forward is enabled");
        }
        if (!carryForward) {
            maxCarry = null;
        }
        Integer maxConsecutive = request.maxConsecutiveDays();
        if (maxConsecutive != null && maxConsecutive <= 0) {
            throw LeaveValidation.validationError(
                    "Maximum consecutive days must be greater than zero");
        }
        if (request.effectiveFrom() == null) {
            throw LeaveValidation.validationError("Effective-from date is required");
        }
        if (request.effectiveTo() != null
                && request.effectiveTo().isBefore(request.effectiveFrom())) {
            throw LeaveValidation.validationError(
                    "Effective-to date must be on or after effective-from");
        }
        if (request.applicableWorkLocationId() != null
                && workLocationRepository.findActiveById(
                        request.applicableWorkLocationId()).isEmpty()) {
            throw LeaveValidation.notFound("Work location");
        }
        if (request.leaveCategoryId() != null
                && categoryRepository.findById(request.leaveCategoryId()).isEmpty()) {
            throw LeaveValidation.notFound("Leave category");
        }
        return new ValidatedPolicy(
                request.leaveTypeId(),
                request.leaveCategoryId(),
                entitlement,
                accrual,
                carryForward,
                maxCarry,
                maxConsecutive,
                request.halfDayAllowed() == null || request.halfDayAllowed(),
                Boolean.TRUE.equals(request.allowsNegativeBalance()),
                request.requiresManagerApproval() == null || request.requiresManagerApproval(),
                Boolean.TRUE.equals(request.requiresHrFinalApproval()),
                request.applicableWorkLocationId(),
                request.effectiveFrom(),
                request.effectiveTo());
    }

    private Map<UUID, SysLeaveCategory> categoryMap(List<UUID> categoryIds) {
        List<UUID> distinct = categoryIds.stream()
                .filter(java.util.Objects::nonNull)
                .distinct()
                .toList();
        if (distinct.isEmpty()) {
            return Map.of();
        }
        return categoryRepository.findAllById(distinct).stream()
                .collect(Collectors.toMap(SysLeaveCategory::getLeaveCategoryId, Function.identity()));
    }

    private Map<UUID, LeaveType> typeMap(List<UUID> typeIds) {
        List<UUID> distinct = typeIds.stream().distinct().toList();
        if (distinct.isEmpty()) {
            return Map.of();
        }
        return typeRepository.findAllById(distinct).stream()
                .collect(Collectors.toMap(LeaveType::getLeaveTypeId, Function.identity()));
    }

    private record ValidatedPolicy(
            UUID leaveTypeId,
            UUID leaveCategoryId,
            BigDecimal annualEntitlementDays,
            String accrualFrequency,
            boolean carryForwardEnabled,
            BigDecimal maxCarryForwardDays,
            Integer maxConsecutiveDays,
            boolean halfDayAllowed,
            boolean allowsNegativeBalance,
            boolean requiresManagerApproval,
            boolean requiresHrFinalApproval,
            UUID applicableWorkLocationId,
            LocalDate effectiveFrom,
            LocalDate effectiveTo) {
    }
}
