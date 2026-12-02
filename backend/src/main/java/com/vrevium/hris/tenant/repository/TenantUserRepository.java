package com.vrevium.hris.tenant.repository;

import com.vrevium.hris.tenant.entity.TenantUser;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;
import java.util.UUID;

public interface TenantUserRepository extends JpaRepository<TenantUser, UUID> {

    boolean existsByTenantIdAndEmailIgnoreCase(UUID tenantId, String email);

    Optional<TenantUser> findByTenantIdAndEmailIgnoreCase(UUID tenantId, String email);
}
