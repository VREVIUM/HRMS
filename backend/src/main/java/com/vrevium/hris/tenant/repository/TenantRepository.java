package com.vrevium.hris.tenant.repository;

import com.vrevium.hris.tenant.entity.Tenant;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.UUID;

public interface TenantRepository extends JpaRepository<Tenant, UUID> {

    boolean existsBySlugIgnoreCase(String slug);

    @Query("""
            select t.status, count(t) from Tenant t
            where t.isDeleted = false
            group by t.status
            """)
    List<Object[]> countByStatus();

    @Query("""
            select t from Tenant t
            where t.isDeleted = false
            order by t.createdAt desc
            """)
    List<Tenant> findRecent(Pageable pageable);

    @Query("""
            select t from Tenant t
            where t.isDeleted = false
              and t.isActive = true
              and t.status = :status
            order by t.tenantId asc
            """)
    List<Tenant> findActiveByStatus(@org.springframework.data.repository.query.Param("status") short status);
}
