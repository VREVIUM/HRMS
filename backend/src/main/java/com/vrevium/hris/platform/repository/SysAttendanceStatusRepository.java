package com.vrevium.hris.platform.repository;

import com.vrevium.hris.platform.entity.SysAttendanceStatus;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface SysAttendanceStatusRepository extends JpaRepository<SysAttendanceStatus, UUID> {

    List<SysAttendanceStatus> findAllByIsDeletedFalseOrderBySortOrderAsc();

    boolean existsByCodeIgnoreCaseAndIsDeletedFalse(String code);
}
