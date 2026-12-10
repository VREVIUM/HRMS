package com.vrevium.hris.platform.repository;

import com.vrevium.hris.platform.entity.SysWorkflowStep;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface SysWorkflowStepRepository extends JpaRepository<SysWorkflowStep, UUID> {

    List<SysWorkflowStep> findByTemplateIdAndIsDeletedFalseOrderByStepOrderAsc(UUID templateId);
}
