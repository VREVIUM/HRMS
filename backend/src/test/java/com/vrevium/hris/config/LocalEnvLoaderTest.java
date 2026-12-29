package com.vrevium.hris.config;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class LocalEnvLoaderTest {

    @Test
    void readsRootAndBackendEnvWithBackendTakingPrecedence(@TempDir Path root) throws IOException {
        Files.writeString(root.resolve(".env"),
                "RAZORPAY_KEY_ID=rzp_test_root\nRAZORPAY_WEBHOOK_SECRET=root_webhook\n");
        Files.createDirectories(root.resolve("backend"));
        Files.writeString(root.resolve("backend").resolve(".env"),
                "RAZORPAY_KEY_ID=rzp_test_backend\nRAZORPAY_KEY_SECRET=backend_secret\n");

        Map<String, String> values = LocalEnvLoader.read(root);

        assertThat(values)
                .containsEntry("RAZORPAY_KEY_ID", "rzp_test_backend")
                .containsEntry("RAZORPAY_KEY_SECRET", "backend_secret")
                .containsEntry("RAZORPAY_WEBHOOK_SECRET", "root_webhook");
    }

    @Test
    void missingEnvFilesAreIgnored(@TempDir Path root) {
        assertThat(LocalEnvLoader.read(root)).isEmpty();
    }

    @Test
    void blankValuesAreIgnoredSoSpringDefaultsStillApply(@TempDir Path root) throws IOException {
        Files.createDirectories(root.resolve("backend"));
        Files.writeString(root.resolve("backend").resolve(".env"),
                "APP_ENCRYPTION_MASTER_KEY=\n"
                        + "APP_STORAGE_ROOT=   \n"
                        + "JWT_SECRET=non-blank-value\n");

        Map<String, String> values = LocalEnvLoader.read(root);

        assertThat(values)
                .doesNotContainKey("APP_ENCRYPTION_MASTER_KEY")
                .doesNotContainKey("APP_STORAGE_ROOT")
                .containsEntry("JWT_SECRET", "non-blank-value");
    }
}
