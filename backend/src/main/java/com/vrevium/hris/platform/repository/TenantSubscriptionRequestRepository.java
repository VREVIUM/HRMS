package com.vrevium.hris.platform.repository;

import com.vrevium.hris.platform.entity.TenantSubscriptionRequest;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface TenantSubscriptionRequestRepository
        extends JpaRepository<TenantSubscriptionRequest, UUID> {

    List<TenantSubscriptionRequest> findAllByTenantIdAndIsDeletedFalseOrderByCreatedAtDesc(
            UUID tenantId);

    Optional<TenantSubscriptionRequest> findByRequestIdAndTenantIdAndIsDeletedFalse(
            UUID requestId, UUID tenantId);

    Optional<TenantSubscriptionRequest> findFirstByTenantIdAndRequestStatusAndIsDeletedFalse(
            UUID tenantId, String requestStatus);
}
