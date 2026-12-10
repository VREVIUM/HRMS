package com.vrevium.hris.platform.repository;

import com.vrevium.hris.platform.entity.SysLeaveCategory;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface SysLeaveCategoryRepository extends JpaRepository<SysLeaveCategory, UUID> {

    List<SysLeaveCategory> findAllByIsDeletedFalseOrderBySortOrderAsc();

    boolean existsByCodeIgnoreCaseAndIsDeletedFalse(String code);
}
