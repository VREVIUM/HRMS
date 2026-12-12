package com.vrevium.hris.platform.repository;

import com.vrevium.hris.platform.entity.SysDocumentCategory;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface SysDocumentCategoryRepository extends JpaRepository<SysDocumentCategory, UUID> {

    List<SysDocumentCategory> findAllByIsDeletedFalseOrderBySortOrderAsc();

    boolean existsByCodeIgnoreCaseAndIsDeletedFalse(String code);
}
