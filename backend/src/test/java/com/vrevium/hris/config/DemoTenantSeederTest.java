package com.vrevium.hris.config;

import com.vrevium.hris.emp.repository.EmployeeRepository;
import com.vrevium.hris.platform.service.TenantSubscriptionService;
import com.vrevium.hris.tenant.TenantAwareTransactionCallback;
import com.vrevium.hris.tenant.repository.TenantRepository;
import com.vrevium.hris.tenant.repository.TenantUserRepository;
import com.vrevium.hris.tenant.service.TenantService;
import org.junit.jupiter.api.Test;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;

class DemoTenantSeederTest {

    @Test
    void skipsProvisioningWhenDemoPasswordIsMissing() {
        TenantRepository tenantRepository = mock(TenantRepository.class);
        TenantUserRepository tenantUserRepository = mock(TenantUserRepository.class);
        TenantService tenantService = mock(TenantService.class);
        TenantAwareTransactionCallback transactionCallback =
                mock(TenantAwareTransactionCallback.class);
        EmployeeRepository employeeRepository = mock(EmployeeRepository.class);
        DemoTenantBaselineProvisioner baselineProvisioner =
                mock(DemoTenantBaselineProvisioner.class);
        TenantSubscriptionService tenantSubscriptionService =
                mock(TenantSubscriptionService.class);

        DemoTenantSeeder seeder = new DemoTenantSeeder(
                tenantRepository,
                tenantUserRepository,
                tenantService,
                transactionCallback,
                employeeRepository,
                baselineProvisioner,
                tenantSubscriptionService,
                "");

        seeder.run(null);

        verifyNoInteractions(tenantRepository, tenantUserRepository, tenantService,
                transactionCallback, employeeRepository, baselineProvisioner,
                tenantSubscriptionService);
    }
}
