package com.vrevium.hris.auth.repository;

import com.vrevium.hris.auth.entity.LoginAttempt;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

public interface LoginAttemptRepository extends JpaRepository<LoginAttempt, UUID> {

    @Query("""
            select max(a.attemptedAt)
              from LoginAttempt a
             where a.email = :email
               and a.success = true
            """)
    Optional<Instant> findLastSuccessAt(@Param("email") String email);

    @Query("""
            select max(a.attemptedAt)
              from LoginAttempt a
             where a.email = :email
               and a.success = false
               and a.attemptedAt > :after
            """)
    Optional<Instant> findLastFailureAt(
            @Param("email") String email,
            @Param("after") Instant after);

    @Query("""
            select count(a)
              from LoginAttempt a
             where a.email = :email
               and a.success = false
               and a.attemptedAt >= :from
               and a.attemptedAt <= :to
            """)
    long countFailuresBetween(
            @Param("email") String email,
            @Param("from") Instant from,
            @Param("to") Instant to);
}
