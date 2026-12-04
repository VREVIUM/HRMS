package com.vrevium.hris.emp.service;

import com.vrevium.hris.common.audit.AuditActor;
import com.vrevium.hris.emp.dto.EmployeeHistoryResponse;
import com.vrevium.hris.emp.entity.Employee;
import com.vrevium.hris.emp.mapper.EmpMapper;
import com.vrevium.hris.emp.repository.EmployeeHistoryRepository;
import com.vrevium.hris.emp.repository.EmployeeRepository;
import com.vrevium.hris.org.validation.OrgValidation;
import com.vrevium.hris.security.AuthenticatedUser;
import com.vrevium.hris.tenant.TenantAwareTransactionCallback;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.UUID;

@Service
public class EmployeeHistoryService {

    private final EmployeeRepository employeeRepository;
    private final EmployeeHistoryRepository historyRepository;
    private final EmployeeAccessGuard accessGuard;
    private final TenantAwareTransactionCallback transactionCallback;
    private final AuditActor auditActor;

    public EmployeeHistoryService(
            EmployeeRepository employeeRepository,
            EmployeeHistoryRepository historyRepository,
            EmployeeAccessGuard accessGuard,
            TenantAwareTransactionCallback transactionCallback,
            AuditActor auditActor) {
        this.employeeRepository = employeeRepository;
        this.historyRepository = historyRepository;
        this.accessGuard = accessGuard;
        this.transactionCallback = transactionCallback;
        this.auditActor = auditActor;
    }

    public List<EmployeeHistoryResponse> list(UUID employeeId, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        return transactionCallback.executeInTenant(tenantId, () -> {
            Employee employee = employeeRepository.findActiveById(employeeId)
                    .orElseThrow(() -> OrgValidation.notFound("Employee"));
            accessGuard.requireReadable(employee, principal);
            return historyRepository.findForEmployee(employeeId).stream()
                    .map(EmpMapper::toResponse)
                    .toList();
        });
    }
}
