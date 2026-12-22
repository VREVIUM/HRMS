package com.vrevium.hris.shift.repository;

import com.vrevium.hris.shift.entity.ShiftSwapConsentHistory;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface ShiftSwapConsentHistoryRepository
        extends JpaRepository<ShiftSwapConsentHistory, UUID> {

    List<ShiftSwapConsentHistory> findBySwapRequestIdOrderByRecordedAtAsc(UUID swapRequestId);
}
