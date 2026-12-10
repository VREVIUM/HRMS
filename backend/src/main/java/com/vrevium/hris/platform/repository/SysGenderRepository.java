package com.vrevium.hris.platform.repository;

import com.vrevium.hris.platform.entity.SysGender;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface SysGenderRepository extends JpaRepository<SysGender, UUID> {

    List<SysGender> findAllByIsDeletedFalseOrderBySortOrderAsc();

    boolean existsByCodeIgnoreCaseAndIsDeletedFalse(String code);
}
