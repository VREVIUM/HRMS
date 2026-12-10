package com.vrevium.hris.org.service;

import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.springframework.stereotype.Component;

/**
 * Rebuilds the organization-chart materialized view inside the caller's
 * transaction. The view has no RLS of its own, so the refresh function is
 * SECURITY DEFINER and the application only ever reads it with an explicit
 * tenant predicate.
 */
@Component
public class OrgChartRefresher {

    @PersistenceContext
    private EntityManager entityManager;

    public void refresh() {
        entityManager.createNativeQuery("SELECT vrmhr_org.refresh_org_chart()")
                .getSingleResult();
    }
}
