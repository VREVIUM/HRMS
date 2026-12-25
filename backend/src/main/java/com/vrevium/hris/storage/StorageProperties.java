package com.vrevium.hris.storage;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.nio.file.Path;
import java.nio.file.Paths;

/**
 * Local file storage settings (GAP-M4-02). Files are stored under a
 * tenant-scoped key outside the web root and served only by authenticated
 * controllers after permission and object-scope checks.
 */
@ConfigurationProperties(prefix = "app.storage")
public class StorageProperties {

    /** Root directory. Empty means a folder under the system temp directory. */
    private String root = "";

    /** Maximum upload size in bytes (default 5 MB). */
    private long maxBytes = 5L * 1024 * 1024;

    public String getRoot() {
        return root;
    }

    public void setRoot(String root) {
        this.root = root;
    }

    public long getMaxBytes() {
        return maxBytes;
    }

    public void setMaxBytes(long maxBytes) {
        this.maxBytes = maxBytes;
    }

    public Path rootPath() {
        String configured = root == null || root.isBlank()
                ? System.getProperty("java.io.tmpdir") + "/vrevium-hris-storage"
                : root;
        return Paths.get(configured).toAbsolutePath().normalize();
    }
}
