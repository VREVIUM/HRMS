package com.vrevium.hris.platform.repository;

import com.vrevium.hris.platform.entity.PlatformUser;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;
import java.util.UUID;

public interface PlatformUserRepository extends JpaRepository<PlatformUser, UUID> {

    boolean existsByPasswordHash(String passwordHash);

    Optional<PlatformUser> findFirstByOrderByCreatedAtAsc();

    Optional<PlatformUser> findByEmailIgnoreCase(String email);
}
