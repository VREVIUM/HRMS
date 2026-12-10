package com.vrevium.hris.platform.repository;

import com.vrevium.hris.platform.entity.SysFeature;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface SysFeatureRepository extends JpaRepository<SysFeature, UUID> {

    List<SysFeature> findAllByIsDeletedFalseOrderBySortOrderAsc();

    Optional<SysFeature> findByFeatureCodeAndIsDeletedFalse(String featureCode);

    boolean existsByFeatureCodeIgnoreCaseAndIsDeletedFalse(String featureCode);
}
