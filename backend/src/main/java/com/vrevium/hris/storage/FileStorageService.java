package com.vrevium.hris.storage;

import com.vrevium.hris.exception.BusinessException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.UUID;

/**
 * Local disk adapter for tenant-scoped file storage (GAP-M4-02).
 *
 * <p>Keys are generated as {@code tenantId/randomUuid}; no client-supplied
 * name is ever used in a path. Resolution rejects any path that escapes the
 * configured root.</p>
 */
@Service
public class FileStorageService {

    private static final Logger log = LoggerFactory.getLogger(FileStorageService.class);

    private final StorageProperties properties;

    public FileStorageService(StorageProperties properties) {
        this.properties = properties;
    }

    public String store(UUID tenantId, byte[] bytes) {
        String key = tenantId + "/" + UUID.randomUUID();
        Path target = resolve(key);
        try {
            Files.createDirectories(target.getParent());
            Files.write(target, bytes);
        } catch (IOException exception) {
            throw new BusinessException(HttpStatus.INTERNAL_SERVER_ERROR,
                    "FILE_STORAGE_FAILED", "Unable to store the file");
        }
        return key;
    }

    public byte[] read(String key) {
        Path path = resolve(key);
        if (!Files.isRegularFile(path)) {
            throw new BusinessException(HttpStatus.NOT_FOUND,
                    "FILE_NOT_FOUND", "The stored file is missing");
        }
        try {
            return Files.readAllBytes(path);
        } catch (IOException exception) {
            throw new BusinessException(HttpStatus.INTERNAL_SERVER_ERROR,
                    "FILE_READ_FAILED", "Unable to read the stored file");
        }
    }

    public void deleteQuietly(String key) {
        if (key == null || key.isBlank()) {
            return;
        }
        try {
            Files.deleteIfExists(resolve(key));
        } catch (IOException | RuntimeException exception) {
            log.warn("Could not delete stored file {}", key);
        }
    }

    public static String sha256(byte[] bytes) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(digest.digest(bytes));
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException("SHA-256 is not available", exception);
        }
    }

    private Path resolve(String key) {
        if (key == null || key.isBlank() || key.contains("..") || key.startsWith("/")
                || key.contains("\\")) {
            throw new BusinessException(HttpStatus.BAD_REQUEST,
                    "INVALID_FILE_KEY", "Invalid file reference");
        }
        Path root = properties.rootPath();
        Path resolved = root.resolve(key).normalize();
        if (!resolved.startsWith(root)) {
            throw new BusinessException(HttpStatus.BAD_REQUEST,
                    "INVALID_FILE_KEY", "Invalid file reference");
        }
        return resolved;
    }
}
