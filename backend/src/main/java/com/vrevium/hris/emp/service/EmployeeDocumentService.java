package com.vrevium.hris.emp.service;

import com.vrevium.hris.common.audit.AuditActor;
import com.vrevium.hris.emp.dto.EmployeeDocumentRequest;
import com.vrevium.hris.emp.dto.EmployeeDocumentResponse;
import com.vrevium.hris.emp.entity.Employee;
import com.vrevium.hris.emp.entity.EmployeeDocument;
import com.vrevium.hris.emp.mapper.EmpMapper;
import com.vrevium.hris.emp.repository.EmployeeDocumentRepository;
import com.vrevium.hris.emp.repository.EmployeeRepository;
import com.vrevium.hris.emp.validation.EmpValidation;
import com.vrevium.hris.org.validation.OrgValidation;
import com.vrevium.hris.security.AuthenticatedUser;
import com.vrevium.hris.tenant.TenantAwareTransactionCallback;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

@Service
public class EmployeeDocumentService {

    private final EmployeeRepository employeeRepository;
    private final EmployeeDocumentRepository documentRepository;
    private final EmployeeAccessGuard accessGuard;
    private final TenantAwareTransactionCallback transactionCallback;
    private final AuditActor auditActor;

    public EmployeeDocumentService(
            EmployeeRepository employeeRepository,
            EmployeeDocumentRepository documentRepository,
            EmployeeAccessGuard accessGuard,
            TenantAwareTransactionCallback transactionCallback,
            AuditActor auditActor) {
        this.employeeRepository = employeeRepository;
        this.documentRepository = documentRepository;
        this.accessGuard = accessGuard;
        this.transactionCallback = transactionCallback;
        this.auditActor = auditActor;
    }

    public List<EmployeeDocumentResponse> list(UUID employeeId, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        return transactionCallback.executeInTenant(tenantId, () -> {
            Employee employee = loadEmployee(employeeId);
            accessGuard.requireReadable(employee, principal);
            return documentRepository.findActiveByEmployeeId(employeeId).stream()
                    .map(EmpMapper::toResponse)
                    .toList();
        });
    }

    public EmployeeDocumentResponse create(
            UUID employeeId, EmployeeDocumentRequest request, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        UUID actorId = auditActor.requireActorId();
        validateDates(request.issuedDate(), request.expiryDate());

        return transactionCallback.executeInTenant(tenantId, () -> {
            loadEmployee(employeeId);
            EmployeeDocument document = new EmployeeDocument(
                    tenantId,
                    employeeId,
                    EmpValidation.normalizeName(request.documentType()),
                    EmpValidation.normalizeName(request.documentName()),
                    EmpValidation.normalizeName(request.documentUrl()),
                    request.issuedDate(),
                    request.expiryDate(),
                    actorId);
            documentRepository.saveAndFlush(document);
            return EmpMapper.toResponse(document);
        });
    }

    public EmployeeDocumentResponse update(
            UUID employeeId,
            UUID documentId,
            EmployeeDocumentRequest request,
            AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        UUID actorId = auditActor.requireActorId();
        validateDates(request.issuedDate(), request.expiryDate());

        return transactionCallback.executeInTenant(tenantId, () -> {
            loadEmployee(employeeId);
            EmployeeDocument document = loadDocument(employeeId, documentId);
            document.update(
                    EmpValidation.normalizeName(request.documentType()),
                    EmpValidation.normalizeName(request.documentName()),
                    EmpValidation.normalizeName(request.documentUrl()),
                    request.issuedDate(),
                    request.expiryDate(),
                    actorId);
            documentRepository.saveAndFlush(document);
            return EmpMapper.toResponse(document);
        });
    }

    public void delete(UUID employeeId, UUID documentId, AuthenticatedUser principal) {
        UUID tenantId = auditActor.requireTenantId(principal);
        UUID actorId = auditActor.requireActorId();

        transactionCallback.executeInTenant(tenantId, () -> {
            loadEmployee(employeeId);
            EmployeeDocument document = loadDocument(employeeId, documentId);
            document.softDelete(actorId);
            documentRepository.saveAndFlush(document);
            return null;
        });
    }

    private void validateDates(LocalDate issuedDate, LocalDate expiryDate) {
        if (issuedDate != null && expiryDate != null && expiryDate.isBefore(issuedDate)) {
            throw OrgValidation.validationError(
                    "Document expiry date cannot be before the issued date");
        }
    }

    private Employee loadEmployee(UUID employeeId) {
        return employeeRepository.findActiveById(employeeId)
                .orElseThrow(() -> OrgValidation.notFound("Employee"));
    }

    private EmployeeDocument loadDocument(UUID employeeId, UUID documentId) {
        EmployeeDocument document = documentRepository.findActiveById(documentId)
                .orElseThrow(() -> OrgValidation.notFound("Employee document"));
        if (!document.getEmployeeId().equals(employeeId)) {
            throw OrgValidation.notFound("Employee document");
        }
        return document;
    }
}
