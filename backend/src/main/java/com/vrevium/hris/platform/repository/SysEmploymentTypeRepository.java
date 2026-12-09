package com.vrevium.hris.platform.repository;

import com.vrevium.hris.platform.entity.SysEmploymentType;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface SysEmploymentTypeRepository extends JpaRepository<SysEmploymentType, UUID> {

    List<SysEmploymentType> findAllByIsDeletedFalseOrderBySortOrderAsc();

    boolean existsByCodeIgnoreCaseAndIsDeletedFalse(String code);
}
