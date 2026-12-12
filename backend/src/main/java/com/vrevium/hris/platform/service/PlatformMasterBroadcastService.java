package com.vrevium.hris.platform.service;

import com.vrevium.hris.audit.service.AuditService;
import com.vrevium.hris.exception.BusinessException;
import com.vrevium.hris.tenant.TenantAwareTransactionCallback;
import com.vrevium.hris.tenant.entity.Tenant;
import com.vrevium.hris.tenant.repository.TenantRepository;
import com.vrevium.hris.tenant.service.TenantMasterSeedService;
import com.vrevium.hris.tenant.service.TenantMasterSeedService.MasterKind;
import com.vrevium.hris.tenant.service.TenantMasterSeedService.SeedResult;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/**
 * Explicit, additive platform broadcast for the Pattern A masters.
 *
 * <p>The broadcast only inserts rows a tenant does not have. It never updates,
 * deactivates or deletes tenant-owned rows, so a tenant that renamed
 * PERMANENT keeps its rename. Tenants are processed page by page, one tenant
 * transaction at a time.</p>
 */
@Service
public class PlatformMasterBroadcastService {

    private static final int TENANT_PAGE_SIZE = 100;

    private final TenantRepository tenantRepository;
    private final TenantAwareTransactionCallback transactionCallback;
    private final TenantMasterSeedService masterSeedService;
    private final AuditService auditService;

    public PlatformMasterBroadcastService(
            TenantRepository tenantRepository,
            TenantAwareTransactionCallback transactionCallback,
            TenantMasterSeedService masterSeedService,
            AuditService auditService) {
        this.tenantRepository = tenantRepository;
        this.transactionCallback = transactionCallback;
        this.masterSeedService = masterSeedService;
        this.auditService = auditService;
    }

    public Map<String, Object> broadcast(String master, UUID platformAdminUserId) {
        MasterKind kind = parseMaster(master);
        int tenantsScanned = 0;
        int tenantsUpdated = 0;
        int rowsInserted = 0;
        List<Map<String, Object>> failures = new ArrayList<>();

        int pageNumber = 0;
        Page<Tenant> page;
        do {
            page = tenantRepository.findAll(PageRequest.of(
                    pageNumber++, TENANT_PAGE_SIZE, Sort.by(Sort.Direction.ASC, "tenantId")));
            for (Tenant tenant : page.getContent()) {
                if (tenant.isDeleted()) {
                    continue;
                }
                tenantsScanned++;
                try {
                    SeedResult result = transactionCallback.executeInTenant(tenant.getTenantId(), () -> {
                        SeedResult seeded = masterSeedService.seedMissing(
                                tenant.getTenantId(), platformAdminUserId, java.util.EnumSet.of(kind));
                        int inserted = seeded.employmentTypesInserted()
                                + seeded.leaveTypesInserted();
                        if (inserted > 0) {
                            auditService.recordPlatformTenantEvent(
                                    tenant.getTenantId(), platformAdminUserId,
                                    "TENANT_MASTERS_SEEDED", "TENANT", tenant.getTenantId(),
                                    Map.of(
                                            "master", kind.name(),
                                            "employmentTypes", seeded.employmentTypesInserted(),
                                            "leaveTypes", seeded.leaveTypesInserted(),
                                            "leavePolicies", seeded.leavePoliciesInserted()));
                        }
                        return seeded;
                    });
                    int inserted = result.employmentTypesInserted() + result.leaveTypesInserted();
                    if (inserted > 0) {
                        tenantsUpdated++;
                        rowsInserted += inserted;
                    }
                } catch (RuntimeException exception) {
                    Map<String, Object> failure = new LinkedHashMap<>();
                    failure.put("tenantId", tenant.getTenantId().toString());
                    failure.put("error", exception.getMessage() == null
                            ? exception.getClass().getSimpleName()
                            : exception.getMessage());
                    failures.add(failure);
                }
            }
        } while (page.hasNext());

        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("master", kind.name());
        summary.put("tenantsScanned", tenantsScanned);
        summary.put("tenantsUpdated", tenantsUpdated);
        summary.put("rowsInserted", rowsInserted);
        summary.put("failures", failures);
        auditService.record("PLATFORM_MASTER_BROADCAST", "PLATFORM_MASTER", null,
                Map.of(
                        "master", kind.name(),
                        "tenantsScanned", tenantsScanned,
                        "tenantsUpdated", tenantsUpdated,
                        "rowsInserted", rowsInserted,
                        "failureCount", failures.size()));
        return summary;
    }

    private MasterKind parseMaster(String master) {
        String normalized = master == null ? "" : master.trim().toUpperCase(Locale.ROOT);
        try {
            return MasterKind.valueOf(normalized);
        } catch (IllegalArgumentException exception) {
            throw new BusinessException(
                    HttpStatus.BAD_REQUEST,
                    "VALIDATION_ERROR",
                    "Unsupported master. Use EMPLOYMENT_TYPES or LEAVE_TYPES");
        }
    }
}
