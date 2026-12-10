package com.vrevium.hris.platform.repository;

import com.vrevium.hris.platform.entity.SysMaritalStatus;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface SysMaritalStatusRepository extends JpaRepository<SysMaritalStatus, UUID> {

    List<SysMaritalStatus> findAllByIsDeletedFalseOrderBySortOrderAsc();

    boolean existsByCodeIgnoreCaseAndIsDeletedFalse(String code);
}
