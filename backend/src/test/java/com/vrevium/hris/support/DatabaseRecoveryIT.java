package com.vrevium.hris.support;

import org.junit.jupiter.api.Test;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.utility.MountableFile;

import java.io.ByteArrayOutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.Statement;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Proves the backup/restore procedure: dump a live PostgreSQL 17 container,
 * restore it into a second fresh container, and compare a smoke row count.
 */
class DatabaseRecoveryIT {

    @Test
    void dumpRestoresToFreshContainerWithMatchingRows() throws Exception {
        try (PostgreSQLContainer<?> source = new PostgreSQLContainer<>("postgres:17");
             PostgreSQLContainer<?> target = new PostgreSQLContainer<>("postgres:17")) {
            source.start();
            target.start();

            source.execInContainer(
                    "psql", "-U", source.getUsername(), "-d", source.getDatabaseName(),
                    "-v", "ON_ERROR_STOP=1", "-c", """
                            CREATE SCHEMA vrmhr_tenant;
                            CREATE TABLE vrmhr_tenant.tenant_users (
                                tenant_user_id UUID PRIMARY KEY,
                                tenant_id UUID NOT NULL,
                                email VARCHAR(255) NOT NULL
                            );
                            INSERT INTO vrmhr_tenant.tenant_users
                                (tenant_user_id, tenant_id, email)
                            VALUES (gen_random_uuid(), gen_random_uuid(), 'recovery@vrevium.test');
                            """);

            source.execInContainer(
                    "pg_dump", "-U", source.getUsername(), "-d", source.getDatabaseName(),
                    "--format=custom", "--compress=9", "--file=/tmp/recovery.dump");

            Path local = Files.createTempFile("vrevium-recovery", ".dump");
            try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                source.copyFileFromContainer("/tmp/recovery.dump", input -> {
                    input.transferTo(out);
                    return null;
                });
                Files.write(local, out.toByteArray());
            }

            target.copyFileToContainer(
                    MountableFile.forHostPath(local), "/tmp/recovery.dump");
            target.execInContainer(
                    "pg_restore", "-U", target.getUsername(), "-d", target.getDatabaseName(),
                    "--no-owner", "--exit-on-error", "/tmp/recovery.dump");

            long restored = countTenantUsers(target.getJdbcUrl(),
                    target.getUsername(), target.getPassword());
            assertThat(restored).isEqualTo(1L);
            Files.deleteIfExists(local);
        }
    }

    private long countTenantUsers(String url, String user, String password) throws Exception {
        try (Connection connection = DriverManager.getConnection(url, user, password);
             Statement statement = connection.createStatement();
             ResultSet result = statement.executeQuery(
                     "SELECT COUNT(*) FROM vrmhr_tenant.tenant_users")) {
            result.next();
            return result.getLong(1);
        }
    }
}
