package com.vrevium.hris.platform.repository;

import com.vrevium.hris.platform.entity.TenantFeatureUsage;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface TenantFeatureUsageRepository extends JpaRepository<TenantFeatureUsage, UUID> {

    List<TenantFeatureUsage> findAllByTenantIdAndIsDeletedFalseOrderByFeatureCodeAsc(UUID tenantId);

    Optional<TenantFeatureUsage> findByTenantIdAndFeatureCodeAndPeriodStartAndIsDeletedFalse(
            UUID tenantId, String featureCode, LocalDate periodStart);

    java.util.List<TenantFeatureUsage> findAllByTenantIdAndPeriodStartAndIsDeletedFalseOrderByFeatureCodeAsc(
            UUID tenantId, LocalDate periodStart);
}
