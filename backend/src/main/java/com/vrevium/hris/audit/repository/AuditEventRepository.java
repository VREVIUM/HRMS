package com.vrevium.hris.audit.repository;

import com.vrevium.hris.audit.entity.AuditEvent;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

import java.util.UUID;

/**
 * Insert and read only. There is deliberately no delete or update path: the
 * database trigger rejects both regardless.
 */
public interface AuditEventRepository
        extends JpaRepository<AuditEvent, UUID>, JpaSpecificationExecutor<AuditEvent> {

    Page<AuditEvent> findByTenantId(UUID tenantId, Pageable pageable);
}
