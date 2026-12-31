package com.vrevium.hris.privacy;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Re-verification of privacy coverage: every table created by a migration must
 * be classified as personal data or not, and every personal-data table must
 * declare its coverage decision for export, erasure, retention and tenant
 * offboarding. A coverage claim of YES/RETAINED must be backed by the table
 * name in the matching service source. A new migration table fails this test
 * until it is classified.
 */
class PersonalDataClassificationTest {

    private static final Pattern CREATE_TABLE = Pattern.compile(
            "(?i)CREATE\\s+TABLE\\s+(?:IF\\s+NOT\\s+EXISTS\\s+)?([a-z_]+\\.[a-z_]+)");

    private static final List<String> PERSONAL = List.of(
            "vrmhr_att.att_attendance_history",
            "vrmhr_att.att_missing_punches",
            "vrmhr_att.att_optional_holiday_selections",
            "vrmhr_att.att_overtime_entries",
            "vrmhr_att.att_records",
            "vrmhr_att.att_regularization_requests",
            "vrmhr_audit.audit_events",
            "vrmhr_auth.auth_email_verifications",
            "vrmhr_auth.auth_login_attempts",
            "vrmhr_auth.auth_mfa_credentials",
            "vrmhr_auth.auth_mfa_recovery_codes",
            "vrmhr_auth.auth_password_resets",
            "vrmhr_auth.auth_refresh_tokens",
            "vrmhr_emp.emp_employee_addresses",
            "vrmhr_emp.emp_employee_bank_accounts",
            "vrmhr_emp.emp_employee_change_requests",
            "vrmhr_emp.emp_employee_contacts",
            "vrmhr_emp.emp_employee_custom_values",
            "vrmhr_emp.emp_employee_documents",
            "vrmhr_emp.emp_employee_education",
            "vrmhr_emp.emp_employee_family",
            "vrmhr_emp.emp_employee_history",
            "vrmhr_emp.emp_employee_letters",
            "vrmhr_emp.emp_employee_lifecycle_events",
            "vrmhr_emp.emp_employee_statutory_ids",
            "vrmhr_emp.emp_employees",
            "vrmhr_emp.emp_exit_clearance_items",
            "vrmhr_emp.emp_exit_process",
            "vrmhr_emp.emp_import_jobs",
            "vrmhr_emp.emp_import_row_errors",
            "vrmhr_emp.emp_onboarding_tasks",
            "vrmhr_lev.lev_approval_delegations",
            "vrmhr_lev.lev_leave_approvals",
            "vrmhr_lev.lev_leave_balances",
            "vrmhr_lev.lev_leave_encashment_requests",
            "vrmhr_lev.lev_leave_ledger",
            "vrmhr_lev.lev_leave_requests",
            "vrmhr_notif.notif_notifications",
            "vrmhr_notif.notif_outbox",
            "vrmhr_notif.notif_preferences",
            "vrmhr_org.org_organization_profiles",
            "vrmhr_org.org_team_members",
            "vrmhr_priv.priv_breach_incidents",
            "vrmhr_priv.priv_consent_records",
            "vrmhr_priv.priv_data_exports",
            "vrmhr_priv.priv_erasure_decisions",
            "vrmhr_priv.priv_erasure_requests",
            "vrmhr_sys.platform_support_request_notes",
            "vrmhr_sys.platform_support_requests",
            "vrmhr_sys.platform_tenant_contact_log",
            "vrmhr_shift.shift_assignments",
            "vrmhr_shift.shift_rotation_assignments",
            "vrmhr_shift.shift_swap_consent_history",
            "vrmhr_shift.shift_swap_requests",
            "vrmhr_sys.sys_files",
            "vrmhr_sys.sys_platform_refresh_tokens",
            "vrmhr_sys.sys_platform_users",
            "vrmhr_sys.sys_report_schedules",
            "vrmhr_tenant.tenant_tenants",
            "vrmhr_tenant.tenant_users");

    private static final List<String> NON_PERSONAL = List.of(
            "vrmhr_att.att_holidays",
            "vrmhr_att.att_overtime_policies",
            "vrmhr_att.att_period_locks",
            "vrmhr_att.att_policies",
            "vrmhr_emp.emp_letter_templates",
            "vrmhr_emp.emp_onboarding_template_items",
            "vrmhr_emp.emp_tenant_data_keys",
            "vrmhr_iam.iam_permissions",
            "vrmhr_iam.iam_role_permissions",
            "vrmhr_iam.iam_roles",
            "vrmhr_iam.iam_user_role_assignments",
            "vrmhr_lev.lev_leave_approval_stages",
            "vrmhr_lev.lev_leave_approval_workflows",
            "vrmhr_lev.lev_leave_encashment_policies",
            "vrmhr_lev.lev_leave_policies",
            "vrmhr_lev.lev_leave_types",
            "vrmhr_lev.lev_maternity_paternity_policies",
            "vrmhr_org.org_branches",
            "vrmhr_org.org_cost_centers",
            "vrmhr_org.org_custom_field_definitions",
            "vrmhr_org.org_departments",
            "vrmhr_org.org_designations",
            "vrmhr_org.org_divisions",
            "vrmhr_org.org_employee_categories",
            "vrmhr_billing.billing_autopay_debits",
            "vrmhr_billing.billing_mandates",
            "vrmhr_billing.billing_credit_notes",
            "vrmhr_billing.billing_invoices",
            "vrmhr_billing.billing_orders",
            "vrmhr_billing.billing_payments",
            "vrmhr_billing.billing_invoice_pdfs",
            "vrmhr_billing.billing_payment_attempts",
            "vrmhr_billing.billing_profiles",
            "vrmhr_billing.billing_settlement_items",
            "vrmhr_billing.billing_settlements",
            "vrmhr_billing.billing_write_offs",
            "vrmhr_gl.gl_accounts",
            "vrmhr_gl.gl_journal_lines",
            "vrmhr_gl.gl_journals",
            "vrmhr_gl.gl_period_closes",
            "vrmhr_sys.billing_alerts",
            "vrmhr_sys.billing_document_sequences",
            "vrmhr_sys.billing_events",
            "vrmhr_sys.billing_webhook_events",
            "vrmhr_sys.compliance_review_signoffs",
            "vrmhr_org.org_employment_types",
            "vrmhr_org.org_establishment_types",
            "vrmhr_org.org_job_grades",
            "vrmhr_org.org_positions",
            "vrmhr_org.org_teams",
            "vrmhr_org.org_work_locations",
            "vrmhr_priv.priv_breach_incident_affected_tenants",
            "vrmhr_priv.priv_privacy_notices",
            "vrmhr_priv.priv_retention_policies",
            "vrmhr_shift.shift_rotation_patterns",
            "vrmhr_shift.shift_shifts",
            "vrmhr_shift.shift_working_days",
            "vrmhr_sys.sys_app_settings",
            "vrmhr_sys.sys_attendance_statuses",
            "vrmhr_sys.sys_cities",
            "vrmhr_sys.sys_code_sets",
            "vrmhr_sys.sys_codes",
            "vrmhr_sys.sys_countries",
            "vrmhr_sys.sys_currencies",
            "vrmhr_sys.sys_date_formats",
            "vrmhr_sys.sys_document_categories",
            "vrmhr_sys.sys_employment_types",
            "vrmhr_sys.sys_features",
            "vrmhr_sys.sys_genders",
            "vrmhr_sys.sys_gst_states",
            "vrmhr_sys.sys_job_runs",
            "vrmhr_sys.sys_languages",
            "vrmhr_sys.sys_leave_categories",
            "vrmhr_sys.sys_marital_statuses",
            "vrmhr_sys.sys_notification_channels",
            "vrmhr_sys.sys_notification_templates",
            "vrmhr_sys.sys_number_formats",
            "vrmhr_sys.sys_plan_features",
            "vrmhr_sys.sys_plan_price_versions",
            "vrmhr_sys.sys_punch_types",
            "vrmhr_sys.sys_states",
            "vrmhr_sys.sys_subscription_plans",
            "vrmhr_sys.sys_timezones",
            "vrmhr_sys.sys_workflow_steps",
            "vrmhr_sys.sys_workflow_templates",
            "vrmhr_sys.platform_announcement_deliveries",
            "vrmhr_sys.platform_announcements",
            "vrmhr_sys.tenant_notification_templates",
            "vrmhr_tenant.tenant_feature_usage",
            "vrmhr_tenant.tenant_offboarding_requests",
            "vrmhr_tenant.tenant_status_history",
            "vrmhr_tenant.tenant_subscription_history",
            "vrmhr_tenant.tenant_subscriptions",
            "vrmhr_tenant.tenant_subscription_requests");

    /**
     * Personal-data coverage decisions: table -> export, erasure, retention,
     * offboarding. Values: YES (implemented), RETAINED (kept under a documented
     * exception), NO (not handled by that mechanism).
     */
    private static final Map<String, String> COVERAGE = coverage();

    private static Map<String, String> coverage() {
        Map<String, String> map = new LinkedHashMap<>();
        add(map, "vrmhr_att.att_attendance_history", "NO", "NO", "NO", "NO");
        add(map, "vrmhr_att.att_missing_punches", "NO", "NO", "NO", "NO");
        add(map, "vrmhr_att.att_optional_holiday_selections", "YES", "YES", "YES", "NO");
        add(map, "vrmhr_att.att_overtime_entries", "NO", "NO", "NO", "NO");
        add(map, "vrmhr_att.att_records", "YES", "YES", "YES", "YES");
        add(map, "vrmhr_att.att_regularization_requests", "NO", "NO", "NO", "NO");
        add(map, "vrmhr_audit.audit_events", "YES", "RETAINED", "NO", "NO");
        add(map, "vrmhr_auth.auth_email_verifications", "NO", "NO", "NO", "NO");
        add(map, "vrmhr_auth.auth_login_attempts", "NO", "NO", "NO", "NO");
        add(map, "vrmhr_auth.auth_mfa_credentials", "NO", "NO", "NO", "NO");
        add(map, "vrmhr_auth.auth_mfa_recovery_codes", "NO", "NO", "NO", "NO");
        add(map, "vrmhr_auth.auth_password_resets", "NO", "NO", "NO", "NO");
        add(map, "vrmhr_auth.auth_refresh_tokens", "YES", "YES", "NO", "NO");
        add(map, "vrmhr_emp.emp_employee_addresses", "YES", "YES", "NO", "NO");
        add(map, "vrmhr_emp.emp_employee_bank_accounts", "YES", "RETAINED", "NO", "NO");
        add(map, "vrmhr_emp.emp_employee_change_requests", "YES", "YES", "NO", "NO");
        add(map, "vrmhr_emp.emp_employee_contacts", "YES", "YES", "NO", "NO");
        add(map, "vrmhr_emp.emp_employee_custom_values", "YES", "YES", "NO", "NO");
        add(map, "vrmhr_emp.emp_employee_documents", "YES", "YES", "YES", "YES");
        add(map, "vrmhr_emp.emp_employee_education", "YES", "YES", "NO", "NO");
        add(map, "vrmhr_emp.emp_employee_family", "YES", "YES", "NO", "NO");
        add(map, "vrmhr_emp.emp_employee_history", "NO", "NO", "NO", "NO");
        add(map, "vrmhr_emp.emp_employee_letters", "YES", "YES", "NO", "NO");
        add(map, "vrmhr_emp.emp_employee_lifecycle_events", "NO", "NO", "NO", "NO");
        add(map, "vrmhr_emp.emp_employee_statutory_ids", "YES", "RETAINED", "NO", "NO");
        add(map, "vrmhr_emp.emp_employees", "YES", "YES", "YES", "YES");
        add(map, "vrmhr_emp.emp_exit_clearance_items", "NO", "NO", "NO", "NO");
        add(map, "vrmhr_emp.emp_exit_process", "NO", "NO", "NO", "NO");
        add(map, "vrmhr_emp.emp_import_jobs", "NO", "NO", "NO", "NO");
        add(map, "vrmhr_emp.emp_import_row_errors", "NO", "NO", "NO", "NO");
        add(map, "vrmhr_emp.emp_onboarding_tasks", "YES", "YES", "NO", "NO");
        add(map, "vrmhr_lev.lev_approval_delegations", "NO", "NO", "NO", "NO");
        add(map, "vrmhr_lev.lev_leave_approvals", "NO", "NO", "NO", "NO");
        add(map, "vrmhr_lev.lev_leave_balances", "NO", "NO", "NO", "NO");
        add(map, "vrmhr_lev.lev_leave_encashment_requests", "NO", "NO", "NO", "NO");
        add(map, "vrmhr_lev.lev_leave_ledger", "YES", "YES", "NO", "NO");
        add(map, "vrmhr_lev.lev_leave_requests", "YES", "YES", "YES", "YES");
        add(map, "vrmhr_notif.notif_notifications", "NO", "NO", "YES", "NO");
        add(map, "vrmhr_notif.notif_outbox", "NO", "NO", "NO", "NO");
        add(map, "vrmhr_notif.notif_preferences", "YES", "YES", "NO", "NO");
        add(map, "vrmhr_org.org_organization_profiles", "NO", "NO", "NO", "YES");
        add(map, "vrmhr_org.org_team_members", "NO", "NO", "NO", "NO");
        add(map, "vrmhr_priv.priv_breach_incidents", "NO", "NO", "NO", "NO");
        add(map, "vrmhr_priv.priv_consent_records", "YES", "RETAINED", "NO", "NO");
        add(map, "vrmhr_priv.priv_data_exports", "NO", "YES", "YES", "NO");
        add(map, "vrmhr_priv.priv_erasure_decisions", "NO", "NO", "NO", "NO");
        add(map, "vrmhr_priv.priv_erasure_requests", "NO", "NO", "NO", "NO");
        add(map, "vrmhr_sys.platform_support_request_notes", "NO", "NO", "NO", "NO");
        add(map, "vrmhr_sys.platform_support_requests", "NO", "NO", "NO", "NO");
        add(map, "vrmhr_sys.platform_tenant_contact_log", "NO", "NO", "NO", "NO");
        add(map, "vrmhr_shift.shift_assignments", "YES", "YES", "NO", "NO");
        add(map, "vrmhr_shift.shift_rotation_assignments", "NO", "NO", "NO", "NO");
        add(map, "vrmhr_shift.shift_swap_consent_history", "NO", "NO", "NO", "NO");
        add(map, "vrmhr_shift.shift_swap_requests", "NO", "NO", "NO", "NO");
        add(map, "vrmhr_sys.sys_files", "YES", "YES", "YES", "YES");
        add(map, "vrmhr_sys.sys_platform_refresh_tokens", "NO", "NO", "NO", "NO");
        add(map, "vrmhr_sys.sys_platform_users", "NO", "NO", "NO", "NO");
        add(map, "vrmhr_sys.sys_report_schedules", "YES", "YES", "NO", "YES");
        add(map, "vrmhr_tenant.tenant_tenants", "NO", "NO", "NO", "NO");
        add(map, "vrmhr_tenant.tenant_users", "NO", "NO", "NO", "NO");
        return map;
    }

    private static void add(Map<String, String> map, String table,
                            String export, String erasure, String retention,
                            String offboarding) {
        map.put(table, String.join("|", export, erasure, retention, offboarding));
    }

    @Test
    void everyMigrationTableIsClassifiedAsPersonalOrNot() throws IOException {
        Set<String> tables = migrationTables();
        Set<String> classified = new LinkedHashSet<>(PERSONAL);
        classified.addAll(NON_PERSONAL);

        List<String> unclassified = tables.stream()
                .filter(table -> !classified.contains(table))
                .sorted()
                .toList();
        assertThat(unclassified)
                .as("new tables must be classified as personal data or not in "
                        + "PersonalDataClassificationTest")
                .isEmpty();

        List<String> stale = classified.stream()
                .filter(table -> !tables.contains(table))
                .sorted()
                .toList();
        assertThat(stale).as("classified tables absent from migrations").isEmpty();

        assertThat(PERSONAL).doesNotContainAnyElementsOf(NON_PERSONAL);
    }

    @Test
    void everyPersonalDataTableHasExplicitCoverageBackedByCode() throws IOException {
        Set<String> missing = new LinkedHashSet<>(PERSONAL);
        missing.removeAll(COVERAGE.keySet());
        assertThat(missing).as("personal tables without a coverage decision").isEmpty();
        assertThat(COVERAGE.keySet())
                .as("coverage decisions must refer to personal tables")
                .containsExactlyInAnyOrderElementsOf(PERSONAL);

        Path root = repoRoot();
        String exportSource = read(root.resolve(
                "backend/src/main/java/com/vrevium/hris/privacy/service/PersonalDataExportService.java"));
        String erasureSource = read(root.resolve(
                "backend/src/main/java/com/vrevium/hris/privacy/service/PersonalDataErasureService.java"));
        String retentionSource = read(root.resolve(
                "backend/src/main/java/com/vrevium/hris/privacy/service/DataRetentionService.java"));
        String offboardingSource = read(root.resolve(
                "backend/src/main/java/com/vrevium/hris/platform/service/PlatformOffboardingService.java"));

        List<String> failures = new ArrayList<>();
        for (Map.Entry<String, String> entry : COVERAGE.entrySet()) {
            String table = entry.getKey();
            String[] flags = entry.getValue().split("\\|");
            check(failures, table, "export", flags[0], exportSource);
            check(failures, table, "erasure", flags[1], erasureSource);
            check(failures, table, "retention", flags[2], retentionSource);
            check(failures, table, "offboarding", flags[3], offboardingSource);
        }
        assertThat(failures).as("coverage claim not found in service source").isEmpty();
    }

    private static void check(List<String> failures, String table, String channel,
                              String flag, String source) {
        boolean expected = "YES".equals(flag) || "RETAINED".equals(flag);
        if (!Set.of("YES", "NO", "RETAINED").contains(flag)) {
            failures.add(table + " " + channel + " has invalid flag " + flag);
            return;
        }
        boolean referenced = source.contains(table);
        if (expected && !referenced) {
            failures.add(table + " claims " + channel + "=" + flag
                    + " but the table is not referenced by that service");
        }
    }

    private static Set<String> migrationTables() throws IOException {
        Path dir = repoRoot().resolve("backend/src/main/resources/db/migration");
        Set<String> tables = new java.util.TreeSet<>();
        try (var paths = Files.list(dir)) {
            for (Path path : paths.toList()) {
                if (!path.getFileName().toString().endsWith(".sql")) {
                    continue;
                }
                Matcher matcher = CREATE_TABLE.matcher(
                        Files.readString(path, StandardCharsets.UTF_8));
                while (matcher.find()) {
                    tables.add(matcher.group(1).toLowerCase());
                }
            }
        }
        return tables;
    }

    private static Path repoRoot() {
        Path current = Path.of("").toAbsolutePath();
        while (current != null) {
            if (Files.isDirectory(current.resolve("backend/src/main/resources/db/migration"))) {
                return current;
            }
            current = current.getParent();
        }
        throw new IllegalStateException("Cannot locate repository root");
    }

    private static String read(Path path) throws IOException {
        return Files.readString(path, StandardCharsets.UTF_8);
    }
}
