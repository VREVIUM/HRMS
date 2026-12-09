package com.vrevium.hris.platform.repository;

import com.vrevium.hris.platform.entity.SysSubscriptionPlan;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface SysSubscriptionPlanRepository extends JpaRepository<SysSubscriptionPlan, UUID> {

    List<SysSubscriptionPlan> findAllByIsDeletedFalseOrderBySortOrderAsc();

    Optional<SysSubscriptionPlan> findByCodeAndIsDeletedFalse(String code);

    Optional<SysSubscriptionPlan> findByPlanIdAndIsDeletedFalse(UUID planId);

    boolean existsByCodeIgnoreCaseAndIsDeletedFalse(String code);
}
