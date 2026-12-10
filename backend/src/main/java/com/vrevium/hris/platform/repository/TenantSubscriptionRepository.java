package com.vrevium.hris.platform.repository;

import com.vrevium.hris.platform.entity.TenantSubscription;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface TenantSubscriptionRepository extends JpaRepository<TenantSubscription, UUID> {

    Optional<TenantSubscription> findFirstByTenantIdAndSubscriptionStatusInAndIsDeletedFalseOrderByCreatedAtDesc(
            UUID tenantId, Collection<String> statuses);

    List<TenantSubscription> findAllByTenantIdAndIsDeletedFalseOrderByCreatedAtDesc(UUID tenantId);
}
