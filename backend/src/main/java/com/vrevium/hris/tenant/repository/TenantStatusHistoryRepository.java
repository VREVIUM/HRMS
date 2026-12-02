package com.vrevium.hris.tenant.repository;

import com.vrevium.hris.tenant.entity.TenantStatusHistory;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface TenantStatusHistoryRepository extends JpaRepository<TenantStatusHistory, UUID> {

    List<TenantStatusHistory> findByTenantIdOrderByCreatedAtAsc(UUID tenantId);
}
