package com.vrevium.hris.security;

import java.net.InetAddress;
import java.net.UnknownHostException;
import java.util.ArrayList;
import java.util.List;

/**
 * GAP-M5-01: parses and evaluates comma-separated IP/CIDR allow-list entries.
 * No DNS lookup is performed; only numeric IPv4/IPv6 literals are accepted.
 */
public final class IpAllowlist {

    private IpAllowlist() {
    }

    /** Returns a normalized list or null when blank. Throws IllegalArgumentException on bad input. */
    public static String normalize(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        List<String> entries = new ArrayList<>();
        for (String part : raw.split(",")) {
            String entry = part.trim();
            if (entry.isEmpty()) {
                continue;
            }
            parse(entry);
            entries.add(entry);
        }
        return entries.isEmpty() ? null : String.join(",", entries);
    }

    public static boolean matches(String allowlist, String clientIp) {
        if (allowlist == null || allowlist.isBlank()) {
            return true;
        }
        if (clientIp == null || clientIp.isBlank()) {
            return false;
        }
        InetAddress client;
        try {
            client = InetAddress.getByName(clientIp.trim());
        } catch (UnknownHostException exception) {
            return false;
        }
        for (String part : allowlist.split(",")) {
            String entry = part.trim();
            if (entry.isEmpty()) {
                continue;
            }
            Cidr range = parse(entry);
            byte[] clientBytes = client.getAddress();
            if (clientBytes.length != range.address().length) {
                continue;
            }
            int prefix = range.prefix();
            int fullBytes = prefix / 8;
            int remainingBits = prefix % 8;
            boolean same = true;
            for (int index = 0; index < fullBytes; index++) {
                if (clientBytes[index] != range.address()[index]) {
                    same = false;
                    break;
                }
            }
            if (same && remainingBits > 0) {
                int mask = (0xFF << (8 - remainingBits)) & 0xFF;
                same = (clientBytes[fullBytes] & mask)
                        == (range.address()[fullBytes] & mask);
            }
            if (same) {
                return true;
            }
        }
        return false;
    }

    private static Cidr parse(String entry) {
        String addressPart = entry;
        Integer prefix = null;
        int slash = entry.indexOf('/');
        if (slash >= 0) {
            addressPart = entry.substring(0, slash);
            try {
                prefix = Integer.parseInt(entry.substring(slash + 1));
            } catch (NumberFormatException exception) {
                throw new IllegalArgumentException("Invalid CIDR prefix: " + entry);
            }
        }
        if (!addressPart.matches("[0-9a-fA-F:.]+")) {
            throw new IllegalArgumentException("Invalid IP address: " + entry);
        }
        InetAddress address;
        try {
            address = InetAddress.getByName(addressPart);
        } catch (UnknownHostException exception) {
            throw new IllegalArgumentException("Invalid IP address: " + entry);
        }
        int maxBits = address.getAddress().length * 8;
        if (prefix == null) {
            prefix = maxBits;
        }
        if (prefix < 0 || prefix > maxBits) {
            throw new IllegalArgumentException("Invalid CIDR prefix: " + entry);
        }
        return new Cidr(address.getAddress(), prefix);
    }

    private record Cidr(byte[] address, int prefix) {
    }
}
