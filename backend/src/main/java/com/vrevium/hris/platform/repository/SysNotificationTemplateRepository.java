package com.vrevium.hris.platform.repository;

import com.vrevium.hris.platform.entity.SysNotificationTemplate;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface SysNotificationTemplateRepository extends JpaRepository<SysNotificationTemplate, UUID> {

    List<SysNotificationTemplate> findAllByIsDeletedFalseOrderByTemplateCodeAsc();

    Optional<SysNotificationTemplate> findFirstByTemplateCodeAndChannelAndLocaleAndIsDeletedFalseAndIsActiveTrue(
            String templateCode, String channel, String locale);
}
