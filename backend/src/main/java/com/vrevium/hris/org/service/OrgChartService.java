package com.vrevium.hris.org.service;

import com.vrevium.hris.common.audit.AuditActor;
import com.vrevium.hris.org.dto.OrgDepthDtos.OrgChartNode;
import com.vrevium.hris.org.validation.OrgValidation;
import com.vrevium.hris.security.AuthenticatedUser;
import com.vrevium.hris.tenant.TenantAwareTransactionCallback;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
public class OrgChartService {

    private final TenantAwareTransactionCallback transactionCallback;
    private final AuditActor auditActor;

    @PersistenceContext
    private EntityManager entityManager;

    public OrgChartService(TenantAwareTransactionCallback transactionCallback,
                           AuditActor auditActor) {
        this.transactionCallback = transactionCallback;
        this.auditActor = auditActor;
    }

    public List<OrgChartNode> chart(UUID rootEmployeeId, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        return transactionCallback.executeInTenant(tenantId, () -> {
            List<Row> rows = rows(tenantId);
            Map<UUID, MutableNode> nodes = new LinkedHashMap<>();
            for (Row row : rows) {
                nodes.put(row.employeeId(), new MutableNode(row));
            }
            List<MutableNode> roots = new ArrayList<>();
            for (Row row : rows) {
                MutableNode node = nodes.get(row.employeeId());
                UUID managerId = row.reportingManagerId();
                MutableNode manager = managerId == null ? null : nodes.get(managerId);
                if (manager == null) {
                    roots.add(node);
                } else if (!manager.children.contains(node)) {
                    manager.children.add(node);
                }
            }
            if (rootEmployeeId != null) {
                MutableNode root = nodes.get(rootEmployeeId);
                if (root == null) {
                    throw OrgValidation.notFound("Employee in the organization chart");
                }
                return List.of(toNode(root));
            }
            return roots.stream().map(this::toNode).toList();
        });
    }

    private List<Row> rows(UUID tenantId) {
        @SuppressWarnings("unchecked")
        List<Object[]> results = entityManager.createNativeQuery("""
                SELECT employee_id, employee_code, full_name, designation_name,
                       department_name, reporting_manager_id, employment_status,
                       level, child_count
                FROM vrmhr_org.org_org_chart_mv
                WHERE tenant_id = ?1
                ORDER BY level ASC, full_name ASC
                """).setParameter(1, tenantId).getResultList();
        List<Row> rows = new ArrayList<>(results.size());
        for (Object[] result : results) {
            rows.add(new Row(
                    (UUID) result[0],
                    (String) result[1],
                    (String) result[2],
                    (String) result[3],
                    (String) result[4],
                    (UUID) result[5],
                    (String) result[6],
                    ((Number) result[7]).intValue(),
                    ((Number) result[8]).longValue()));
        }
        return rows;
    }

    private OrgChartNode toNode(MutableNode node) {
        return new OrgChartNode(
                node.row.employeeId(),
                node.row.employeeCode(),
                node.row.fullName(),
                node.row.designationName(),
                node.row.departmentName(),
                node.row.reportingManagerId(),
                node.row.employmentStatus(),
                node.row.level(),
                node.row.childCount(),
                node.children.stream().map(this::toNode).toList());
    }

    private record Row(
            UUID employeeId,
            String employeeCode,
            String fullName,
            String designationName,
            String departmentName,
            UUID reportingManagerId,
            String employmentStatus,
            int level,
            long childCount) {
    }

    private static final class MutableNode {
        private final Row row;
        private final List<MutableNode> children = new ArrayList<>();

        private MutableNode(Row row) {
            this.row = row;
        }
    }
}
