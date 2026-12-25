package com.vrevium.hris.platform.service;

import com.vrevium.hris.audit.service.AuditService;
import com.vrevium.hris.common.audit.AuditActor;
import com.vrevium.hris.exception.BusinessException;
import com.vrevium.hris.platform.config.OffboardingProperties;
import com.vrevium.hris.platform.dto.OffboardingDtos.OffboardRequest;
import com.vrevium.hris.platform.dto.OffboardingDtos.TenantOffboardingResponse;
import com.vrevium.hris.security.AuthenticatedUser;
import com.vrevium.hris.storage.FileStorageService;
import com.vrevium.hris.tenant.TenantAwareTransactionCallback;
import com.vrevium.hris.tenant.entity.Tenant;
import com.vrevium.hris.tenant.entity.TenantStatusHistory;
import com.vrevium.hris.tenant.repository.TenantRepository;
import com.vrevium.hris.tenant.repository.TenantStatusHistoryRepository;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import tools.jackson.databind.json.JsonMapper;

import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * GAP-M2-04 / owner decision 10: tenant offboarding with a grace period,
 * audited tenant data export/archive, and permanent purge disabled by default.
 */
@Service
public class PlatformOffboardingService {

    public static final int ROW_CAP = 5_000;

    private final TenantRepository tenantRepository;
    private final TenantStatusHistoryRepository statusHistoryRepository;
    private final TenantAwareTransactionCallback transactionCallback;
    private final AuditService auditService;
    private final AuditActor auditActor;
    private final JdbcTemplate jdbcTemplate;
    private final JsonMapper objectMapper;
    private final FileStorageService fileStorageService;
    private final OffboardingProperties properties;

    public PlatformOffboardingService(
            TenantRepository tenantRepository,
            TenantStatusHistoryRepository statusHistoryRepository,
            TenantAwareTransactionCallback transactionCallback,
            AuditService auditService,
            AuditActor auditActor,
            JdbcTemplate jdbcTemplate,
            JsonMapper objectMapper,
            FileStorageService fileStorageService,
            OffboardingProperties properties) {
        this.tenantRepository = tenantRepository;
        this.statusHistoryRepository = statusHistoryRepository;
        this.transactionCallback = transactionCallback;
        this.auditService = auditService;
        this.auditActor = auditActor;
        this.jdbcTemplate = jdbcTemplate;
        this.objectMapper = objectMapper;
        this.fileStorageService = fileStorageService;
        this.properties = properties;
    }

    public TenantOffboardingResponse scheduleOffboard(
            UUID tenantId, OffboardRequest request, UUID actorId) {
        int graceDays = request.graceDays() == null ? 30 : request.graceDays();
        String reason = request.reason().trim();
        if (tenantRepository.findById(tenantId).isEmpty()) {
            throw notFound();
        }
        return transactionCallback.executeInTenant(tenantId, () -> {
            if (findOpen(tenantId) != null) {
                throw new BusinessException(
                        HttpStatus.CONFLICT,
                        "OFFBOARDING_ALREADY_SCHEDULED",
                        "This tenant already has an open offboarding request");
            }
            suspendTenant(tenantId, reason, actorId);
            UUID offboardingId = UUID.randomUUID();
            LocalDate today = LocalDate.now();
            LocalDate closeDate = today.plusDays(graceDays);
            Instant scheduledArchiveAt = closeDate.atStartOfDay(ZoneOffset.UTC).toInstant();
            jdbcTemplate.update("""
                    INSERT INTO vrmhr_tenant.tenant_offboarding_requests
                        (offboarding_id, tenant_id, requested_by, reason, grace_days,
                         close_date, scheduled_archive_at, status)
                    VALUES (?, ?, ?, ?, ?, ?, ?, 'SCHEDULED')
                    """, offboardingId, tenantId, actorId, reason, graceDays, closeDate,
                    Timestamp.from(scheduledArchiveAt));
            Map<String, Object> metadata = new LinkedHashMap<>();
            metadata.put("tenantId", tenantId.toString());
            metadata.put("graceDays", graceDays);
            metadata.put("scheduledArchiveAt", scheduledArchiveAt.toString());
            metadata.put("reason", reason);
            auditService.recordPlatformTenantEvent(tenantId, actorId,
                    "TENANT_OFFBOARD_SCHEDULED", "TENANT", tenantId, metadata);
            auditService.recordPlatformEvent(actorId,
                    "TENANT_OFFBOARD_SCHEDULED", "TENANT", tenantId, metadata);
            notifyAdmins(tenantId, "TENANT_OFFBOARD_SCHEDULED",
                    "Tenant offboarding scheduled",
                    "Your tenant is scheduled for closure on " + closeDate
                            + ". Export your data before then.",
                    "/dashboard/settings/subscription");
            return toResponse(loadOffboarding(tenantId, offboardingId));
        });
    }

    public List<TenantOffboardingResponse> listOffboarding(UUID tenantId) {
        if (tenantRepository.findById(tenantId).isEmpty()) {
            throw notFound();
        }
        return transactionCallback.executeInTenant(tenantId, () -> jdbcTemplate.query("""
                SELECT offboarding_id, tenant_id, requested_by, reason, grace_days, close_date,
                       scheduled_archive_at, status, archived_at, archive_file_id, purged_at,
                       created_at
                FROM vrmhr_tenant.tenant_offboarding_requests
                WHERE tenant_id = ? AND is_deleted = FALSE
                ORDER BY created_at DESC
                """, (rs, rowNum) -> mapRow(rs), tenantId));
    }

    public TenantOffboardingResponse archive(UUID tenantId, UUID actorId) {
        if (tenantRepository.findById(tenantId).isEmpty()) {
            throw notFound();
        }
        return transactionCallback.executeInTenant(tenantId, () -> {
            Map<String, Object> row = findOpen(tenantId);
            if (row == null) {
                throw new BusinessException(HttpStatus.CONFLICT,
                        "OFFBOARDING_NOT_SCHEDULED",
                        "This tenant has no scheduled offboarding");
            }
            if (!"SCHEDULED".equals(row.get("status"))) {
                throw new BusinessException(HttpStatus.CONFLICT,
                        "OFFBOARDING_ALREADY_ARCHIVED",
                        "This offboarding is already archived");
            }
            Instant scheduled = ((Timestamp) row.get("scheduled_archive_at")).toInstant();
            if (Instant.now().isBefore(scheduled)) {
                throw new BusinessException(HttpStatus.CONFLICT,
                        "OFFBOARDING_GRACE_ACTIVE",
                        "The grace period ends on " + scheduled);
            }
            UUID offboardingId = (UUID) row.get("offboarding_id");
            byte[] archive = buildExportPayload(tenantId).getBytes(StandardCharsets.UTF_8);
            String storageKey = fileStorageService.store(tenantId, archive);
            UUID fileId = UUID.randomUUID();
            UUID system = ActorIds.system();
            jdbcTemplate.update("""
                    INSERT INTO vrmhr_sys.sys_files
                        (file_id, tenant_id, owner_type, owner_id, original_filename,
                         content_type, size_bytes, sha256, storage_key,
                         created_by, created_at, updated_by, updated_at)
                    VALUES (?, ?, 'TENANT_EXPORT', ?, ?, 'application/json', ?, ?, ?,
                            ?, CURRENT_TIMESTAMP, ?, CURRENT_TIMESTAMP)
                    """, fileId, tenantId, offboardingId,
                    "tenant-archive-" + tenantId + ".json", (long) archive.length,
                    FileStorageService.sha256(archive), storageKey, actorId, actorId);
            jdbcTemplate.update("""
                    UPDATE vrmhr_tenant.tenant_offboarding_requests
                    SET status = 'ARCHIVED', archived_at = CURRENT_TIMESTAMP,
                        archived_by = ?, archive_file_id = ?,
                        updated_at = CURRENT_TIMESTAMP, row_version = row_version + 1
                    WHERE offboarding_id = ? AND tenant_id = ?
                    """, actorId, fileId, offboardingId, tenantId);
            Map<String, Object> metadata = new LinkedHashMap<>();
            metadata.put("tenantId", tenantId.toString());
            metadata.put("archiveFileId", fileId.toString());
            metadata.put("archiveBytes", archive.length);
            auditService.recordPlatformTenantEvent(tenantId, actorId,
                    "TENANT_OFFBOARD_ARCHIVED", "TENANT", tenantId, metadata);
            auditService.recordPlatformEvent(actorId,
                    "TENANT_OFFBOARD_ARCHIVED", "TENANT", tenantId, metadata);
            return toResponse(loadOffboarding(tenantId, offboardingId));
        });
    }

    public TenantOffboardingResponse purge(UUID tenantId, UUID actorId) {
        if (!properties.isPurgeEnabled()) {
            throw new BusinessException(HttpStatus.CONFLICT,
                    "PURGE_DISABLED",
                    "Permanent tenant purge is disabled by configuration");
        }
        if (tenantRepository.findById(tenantId).isEmpty()) {
            throw notFound();
        }
        return transactionCallback.executeInTenant(tenantId, () -> {
            Map<String, Object> row = findOpen(tenantId);
            if (row == null || !"ARCHIVED".equals(row.get("status"))) {
                throw new BusinessException(HttpStatus.CONFLICT,
                        "OFFBOARDING_NOT_ARCHIVED",
                        "The tenant must be archived before purge");
            }
            UUID offboardingId = (UUID) row.get("offboarding_id");
            jdbcTemplate.update("""
                    UPDATE vrmhr_tenant.tenant_offboarding_requests
                    SET status = 'PURGED', purged_at = CURRENT_TIMESTAMP, purged_by = ?,
                        updated_at = CURRENT_TIMESTAMP, row_version = row_version + 1
                    WHERE offboarding_id = ? AND tenant_id = ?
                    """, actorId, offboardingId, tenantId);
            jdbcTemplate.update("""
                    UPDATE vrmhr_tenant.tenant_users
                    SET is_active = FALSE, status = 0, updated_by = ?,
                        updated_at = CURRENT_TIMESTAMP, row_version = row_version + 1
                    WHERE tenant_id = ? AND is_deleted = FALSE
                    """, actorId, tenantId);
            jdbcTemplate.update("""
                    UPDATE vrmhr_auth.auth_refresh_tokens
                    SET revoked_at = CURRENT_TIMESTAMP
                    WHERE tenant_id = ? AND revoked_at IS NULL
                    """, tenantId);
            jdbcTemplate.update("""
                    UPDATE vrmhr_tenant.tenant_tenants
                    SET is_deleted = TRUE, is_active = FALSE, status = 0,
                        deleted_by = ?, deleted_at = CURRENT_TIMESTAMP,
                        updated_by = ?, updated_at = CURRENT_TIMESTAMP,
                        row_version = row_version + 1
                    WHERE tenant_id = ?
                    """, actorId, actorId, tenantId);
            Map<String, Object> metadata = new LinkedHashMap<>();
            metadata.put("tenantId", tenantId.toString());
            metadata.put("offboardingId", offboardingId.toString());
            auditService.recordPlatformEvent(actorId,
                    "TENANT_OFFBOARD_PURGED", "TENANT", tenantId, metadata);
            return toResponse(loadOffboarding(tenantId, offboardingId));
        });
    }

    /** Platform admin export of one tenant's core data (own tenant only, row-capped). */
    public byte[] exportTenant(UUID tenantId, UUID actorId) {
        if (tenantRepository.findById(tenantId).isEmpty()) {
            throw notFound();
        }
        return transactionCallback.executeInTenant(tenantId, () -> {
            auditService.recordPlatformTenantEvent(tenantId, actorId,
                    "TENANT_EXPORT_REQUESTED", "TENANT", tenantId,
                    Map.of("tenantId", tenantId.toString(), "scope", "PLATFORM"));
            byte[] payload = buildExportPayload(tenantId).getBytes(StandardCharsets.UTF_8);
            auditService.recordPlatformTenantEvent(tenantId, actorId,
                    "TENANT_EXPORT_COMPLETED", "TENANT", tenantId,
                    Map.of("tenantId", tenantId.toString(), "bytes",
                            String.valueOf(payload.length)));
            return payload;
        });
    }

    /** Tenant administrator export of the caller's own tenant. */
    public byte[] exportOwnTenant(AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        UUID actorId = auditActor.requireActorId();
        return transactionCallback.executeInTenant(tenantId, () -> {
            auditService.record("TENANT_EXPORT_REQUESTED", "TENANT", tenantId,
                    Map.of("tenantId", tenantId.toString(), "scope", "TENANT"));
            byte[] payload = buildExportPayload(tenantId).getBytes(StandardCharsets.UTF_8);
            auditService.record("TENANT_EXPORT_COMPLETED", "TENANT", tenantId,
                    Map.of("tenantId", tenantId.toString(), "bytes",
                            String.valueOf(payload.length)));
            return payload;
        });
    }

    private void suspendTenant(UUID tenantId, String reason, UUID actorId) {
        Tenant tenant = tenantRepository.findById(tenantId)
                .orElseThrow(this::notFound);
        short previousStatus = tenant.getStatus();
        if (previousStatus != Tenant.STATUS_SUSPENDED) {
            tenant.changeStatus(Tenant.STATUS_SUSPENDED, actorId);
            tenantRepository.saveAndFlush(tenant);
            statusHistoryRepository.saveAndFlush(new TenantStatusHistory(
                    tenantId, previousStatus, Tenant.STATUS_SUSPENDED,
                    "Offboarding scheduled: " + reason, actorId));
            jdbcTemplate.update("""
                    UPDATE vrmhr_auth.auth_refresh_tokens
                    SET revoked_at = CURRENT_TIMESTAMP
                    WHERE tenant_id = ? AND revoked_at IS NULL
                    """, tenantId);
        }
    }

    private String buildExportPayload(UUID tenantId) {
        Map<String, Object> packageData = new LinkedHashMap<>();
        Map<String, Object> metadata = new LinkedHashMap<>();
        metadata.put("generatedAt", Instant.now().toString());
        metadata.put("tenantId", tenantId.toString());
        metadata.put("rowCap", ROW_CAP);
        metadata.put("sources", List.of(
                Map.of("section", "organizationProfile", "source", "vrmhr_org.org_organization_profiles"),
                Map.of("section", "employees", "source", "vrmhr_emp.emp_employees"),
                Map.of("section", "branches", "source", "vrmhr_org.org_branches"),
                Map.of("section", "departments", "source", "vrmhr_org.org_departments"),
                Map.of("section", "attendance", "source", "vrmhr_att.att_records"),
                Map.of("section", "leaveRequests", "source", "vrmhr_lev.lev_leave_requests"),
                Map.of("section", "documents", "source", "vrmhr_emp.emp_employee_documents"),
                Map.of("section", "documentFiles", "source", "vrmhr_sys.sys_files",
                        "content", "base64"),
                Map.of("section", "reportSchedules", "source", "vrmhr_sys.sys_report_schedules"),
                Map.of("section", "subscriptions", "source", "vrmhr_tenant.tenant_subscriptions")));

        Map<String, Object> sections = new LinkedHashMap<>();
        Map<String, Integer> counts = new LinkedHashMap<>();
        List<String> truncatedSections = new ArrayList<>();
        sections.put("organizationProfile", cappedRows("organizationProfile", truncatedSections, """
                SELECT legal_name AS "legalName", business_email AS "businessEmail",
                       contact_number AS "contactNumber", city, state, country,
                       currency, timezone
                FROM vrmhr_org.org_organization_profiles
                WHERE tenant_id = ? AND is_deleted = FALSE LIMIT %d
                """.formatted(ROW_CAP + 1), tenantId));
        sections.put("employees", cappedRows("employees", truncatedSections, """
                SELECT employee_id AS "employeeId", employee_code AS "employeeCode",
                       first_name AS "firstName", middle_name AS "middleName",
                       last_name AS "lastName", official_email AS "officialEmail",
                       personal_email AS "personalEmail", contact_number AS "contactNumber",
                       date_of_joining AS "dateOfJoining", employment_status AS "employmentStatus",
                       department_id AS "departmentId", designation_id AS "designationId",
                       work_location_id AS "workLocationId", is_deleted AS "deleted"
                FROM vrmhr_emp.emp_employees
                WHERE tenant_id = ? ORDER BY employee_code LIMIT %d
                """.formatted(ROW_CAP + 1), tenantId));
        sections.put("branches", cappedRows("branches", truncatedSections, """
                SELECT branch_id AS "branchId", branch_code AS "branchCode",
                       branch_name AS "branchName", city, state
                FROM vrmhr_org.org_branches
                WHERE tenant_id = ? AND is_deleted = FALSE LIMIT %d
                """.formatted(ROW_CAP + 1), tenantId));
        sections.put("departments", cappedRows("departments", truncatedSections, """
                SELECT department_id AS "departmentId", department_code AS "departmentCode",
                       department_name AS "departmentName"
                FROM vrmhr_org.org_departments
                WHERE tenant_id = ? AND is_deleted = FALSE LIMIT %d
                """.formatted(ROW_CAP + 1), tenantId));
        sections.put("attendance", cappedRows("attendance", truncatedSections, """
                SELECT attendance_id AS "attendanceId", employee_id AS "employeeId",
                       attendance_date AS "attendanceDate", attendance_status AS "attendanceStatus",
                       check_in_at AS "checkInAt", check_out_at AS "checkOutAt",
                       worked_minutes AS "workedMinutes"
                FROM vrmhr_att.att_records
                WHERE tenant_id = ? ORDER BY attendance_date DESC LIMIT %d
                """.formatted(ROW_CAP + 1), tenantId));
        sections.put("leaveRequests", cappedRows("leaveRequests", truncatedSections, """
                SELECT leave_request_id AS "leaveRequestId", employee_id AS "employeeId",
                       leave_type_id AS "leaveTypeId", start_date AS "startDate",
                       end_date AS "endDate", total_days AS "totalDays", reason,
                       request_status AS "requestStatus"
                FROM vrmhr_lev.lev_leave_requests
                WHERE tenant_id = ? ORDER BY applied_at DESC LIMIT %d
                """.formatted(ROW_CAP + 1), tenantId));
        sections.put("documents", cappedRows("documents", truncatedSections, """
                SELECT employee_document_id AS "documentId", employee_id AS "employeeId",
                       document_type AS "documentType", document_name AS "documentName",
                       document_url AS "documentUrl", issued_date AS "issuedDate",
                       expiry_date AS "expiryDate"
                FROM vrmhr_emp.emp_employee_documents
                WHERE tenant_id = ? AND is_deleted = FALSE
                ORDER BY created_at DESC LIMIT %d
                """.formatted(ROW_CAP + 1), tenantId));

        List<Map<String, Object>> documentFileRows = queryRows("""
                SELECT file_id AS "fileId", owner_type AS "ownerType", owner_id AS "ownerId",
                       original_filename AS "fileName", content_type AS "contentType",
                       size_bytes AS "sizeBytes", sha256, created_at AS "uploadedAt",
                       storage_key AS "storageKey"
                FROM vrmhr_sys.sys_files
                WHERE tenant_id = ? AND owner_type = 'EMPLOYEE_DOCUMENT' AND is_deleted = FALSE
                ORDER BY created_at DESC LIMIT %d
                """.formatted(ROW_CAP + 1), tenantId);
        boolean documentsCapped = documentFileRows.size() > ROW_CAP;
        if (documentsCapped) {
            documentFileRows = new ArrayList<>(documentFileRows.subList(0, ROW_CAP));
        }
        boolean contentMissing = false;
        List<Map<String, Object>> documentFiles = new ArrayList<>();
        for (Map<String, Object> row : documentFileRows) {
            Map<String, Object> copy = new LinkedHashMap<>(row);
            Object key = copy.remove("storageKey");
            String contentBase64 = null;
            boolean missing = true;
            if (key != null) {
                try {
                    byte[] bytes = fileStorageService.read(key.toString());
                    contentBase64 = Base64.getEncoder().encodeToString(bytes);
                    missing = false;
                } catch (BusinessException exception) {
                    contentMissing = true;
                }
            } else {
                contentMissing = true;
            }
            copy.put("contentBase64", contentBase64);
            copy.put("contentMissing", missing);
            documentFiles.add(copy);
        }
        if (documentsCapped || contentMissing) {
            truncatedSections.add("documentFiles");
        }
        sections.put("documentFiles", documentFiles);
        sections.put("reportSchedules", cappedRows("reportSchedules", truncatedSections, """
                SELECT schedule_id AS "scheduleId", report_code AS "reportCode",
                       format, frequency, recipients, active,
                       next_run_at AS "nextRunAt", created_at AS "createdAt"
                FROM vrmhr_sys.sys_report_schedules
                WHERE tenant_id = ? ORDER BY created_at DESC LIMIT %d
                """.formatted(ROW_CAP + 1), tenantId));
        sections.put("subscriptions", cappedRows("subscriptions", truncatedSections, """
                SELECT subscription_id AS "subscriptionId", plan_id AS "planId",
                       subscription_status AS "status",
                       current_period_start AS "periodStart",
                       current_period_end AS "periodEnd"
                FROM vrmhr_tenant.tenant_subscriptions
                WHERE tenant_id = ? AND is_deleted = FALSE LIMIT %d
                """.formatted(ROW_CAP + 1), tenantId));

        for (Map.Entry<String, Object> entry : sections.entrySet()) {
            Object value = entry.getValue();
            counts.put(entry.getKey(), value instanceof List<?> list ? list.size() : 0);
        }
        metadata.put("sectionCounts", counts);
        metadata.put("truncated", !truncatedSections.isEmpty());
        metadata.put("complete", truncatedSections.isEmpty());
        metadata.put("truncatedSections", truncatedSections);
        metadata.put("missingFileContent", contentMissing);
        packageData.put("metadata", metadata);
        packageData.put("sections", sections);
        try {
            return objectMapper.writeValueAsString(packageData);
        } catch (RuntimeException exception) {
            throw new BusinessException(HttpStatus.INTERNAL_SERVER_ERROR,
                    "TENANT_EXPORT_FAILED", "Unable to build the tenant export");
        }
    }

    private List<Map<String, Object>> cappedRows(
            String section, List<String> truncatedSections, String sql, Object... args) {
        List<Map<String, Object>> rows = queryRows(sql, args);
        if (rows.size() > ROW_CAP) {
            if (!truncatedSections.contains(section)) {
                truncatedSections.add(section);
            }
            return new ArrayList<>(rows.subList(0, ROW_CAP));
        }
        return rows;
    }

    private List<Map<String, Object>> queryRows(String sql, Object... args) {
        List<Map<String, Object>> rows = jdbcTemplate.queryForList(sql, args);
        List<Map<String, Object>> normalized = new ArrayList<>();
        for (Map<String, Object> row : rows) {
            Map<String, Object> copy = new LinkedHashMap<>();
            for (Map.Entry<String, Object> entry : row.entrySet()) {
                Object value = entry.getValue();
                if (value instanceof Timestamp timestamp) {
                    value = timestamp.toInstant().toString();
                } else if (value instanceof java.sql.Date date) {
                    value = date.toLocalDate().toString();
                } else if (value instanceof LocalDate date) {
                    value = date.toString();
                } else if (value instanceof UUID uuid) {
                    value = uuid.toString();
                }
                copy.put(entry.getKey(), value);
            }
            normalized.add(copy);
        }
        return normalized;
    }

    private void notifyAdmins(UUID tenantId, String templateCode, String title, String body,
                              String actionUrl) {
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
                    VALUES (gen_random_uuid(), ?, ?, ?, ?, ?, 'TENANT', ?, ?, FALSE,
                            CURRENT_TIMESTAMP)
                    ON CONFLICT DO NOTHING
                    """, tenantId, adminId, templateCode, title, body, tenantId, actionUrl);
        }
    }

    private Map<String, Object> findOpen(UUID tenantId) {
        List<Map<String, Object>> rows = jdbcTemplate.queryForList("""
                SELECT offboarding_id, status, scheduled_archive_at
                FROM vrmhr_tenant.tenant_offboarding_requests
                WHERE tenant_id = ? AND is_deleted = FALSE
                  AND status IN ('SCHEDULED', 'ARCHIVED')
                ORDER BY created_at DESC LIMIT 1
                """, tenantId);
        return rows.isEmpty() ? null : rows.get(0);
    }

    private Map<String, Object> loadOffboarding(UUID tenantId, UUID offboardingId) {
        return jdbcTemplate.queryForMap("""
                SELECT offboarding_id, tenant_id, requested_by, reason, grace_days, close_date,
                       scheduled_archive_at, status, archived_at, archive_file_id, purged_at,
                       created_at
                FROM vrmhr_tenant.tenant_offboarding_requests
                WHERE tenant_id = ? AND offboarding_id = ? AND is_deleted = FALSE
                """, tenantId, offboardingId);
    }

    private TenantOffboardingResponse mapRow(java.sql.ResultSet rs) throws java.sql.SQLException {
        Timestamp created = rs.getTimestamp("created_at");
        Timestamp scheduled = rs.getTimestamp("scheduled_archive_at");
        Timestamp archived = rs.getTimestamp("archived_at");
        Timestamp purged = rs.getTimestamp("purged_at");
        return new TenantOffboardingResponse(
                rs.getObject("offboarding_id", UUID.class),
                rs.getObject("tenant_id", UUID.class),
                rs.getString("status"),
                rs.getString("reason"),
                rs.getInt("grace_days"),
                rs.getDate("close_date").toLocalDate(),
                scheduled == null ? null : scheduled.toInstant(),
                archived == null ? null : archived.toInstant(),
                rs.getObject("archive_file_id", UUID.class),
                purged == null ? null : purged.toInstant(),
                rs.getObject("requested_by", UUID.class),
                created == null ? null : created.toInstant());
    }

    private TenantOffboardingResponse toResponse(Map<String, Object> row) {
        Timestamp created = (Timestamp) row.get("created_at");
        Timestamp scheduled = (Timestamp) row.get("scheduled_archive_at");
        Timestamp archived = (Timestamp) row.get("archived_at");
        Timestamp purged = (Timestamp) row.get("purged_at");
        return new TenantOffboardingResponse(
                (UUID) row.get("offboarding_id"),
                (UUID) row.get("tenant_id"),
                row.get("status").toString(),
                row.get("reason").toString(),
                ((Number) row.get("grace_days")).intValue(),
                ((java.sql.Date) row.get("close_date")).toLocalDate(),
                scheduled == null ? null : scheduled.toInstant(),
                archived == null ? null : archived.toInstant(),
                (UUID) row.get("archive_file_id"),
                purged == null ? null : purged.toInstant(),
                (UUID) row.get("requested_by"),
                created == null ? null : created.toInstant());
    }

    private BusinessException notFound() {
        return new BusinessException(HttpStatus.NOT_FOUND,
                "TENANT_NOT_FOUND", "Tenant was not found");
    }

    /** Small holder so the service does not need a system actor constant elsewhere. */
    private static final class ActorIds {
        private static UUID system() {
            return UUID.fromString("00000000-0000-0000-0000-000000000000");
        }
    }
}
