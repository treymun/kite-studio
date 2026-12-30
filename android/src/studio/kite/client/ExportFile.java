package studio.kite.client;

import java.util.Base64;
import java.util.Locale;

/** A single save request. The suggested name is never used as a filesystem path. */
final class ExportFile {
    private static final String PREFIX = "kite-save-v1\n";
    private static final int MAX_NAME = 128;
    private static final int MAX_BYTES = 10 * 1024 * 1024;
    private static final int MAX_BASE64 = 4 * ((MAX_BYTES + 2) / 3);
    static final int MAX_MESSAGE = PREFIX.length() + MAX_NAME + 1 + MAX_BASE64;

    final String name;
    final String type;
    final byte[] bytes;

    private ExportFile(String name, String type, byte[] bytes) {
        this.name = name;
        this.type = type;
        this.bytes = bytes;
    }

    static ExportFile parse(String message) {
        if (message == null || message.length() > MAX_MESSAGE || !message.startsWith(PREFIX)) return null;
        int split = message.indexOf('\n', PREFIX.length());
        if (split <= PREFIX.length() || split > PREFIX.length() + MAX_NAME) return null;
        String name = message.substring(PREFIX.length(), split);
        if (!name.equals(name.trim()) || name.startsWith(".")) return null;
        for (int i = 0; i < name.length();) {
            int cp = name.codePointAt(i);
            int kind = Character.getType(cp);
            if (Character.isISOControl(cp) || kind == Character.FORMAT || kind == Character.SURROGATE
                    || kind == Character.LINE_SEPARATOR || kind == Character.PARAGRAPH_SEPARATOR
                    || "/\\:*?\"<>|".indexOf(cp) >= 0) return null;
            i += Character.charCount(cp);
        }
        int dot = name.lastIndexOf('.');
        if (dot <= 0) return null;
        String type;
        switch (name.substring(dot + 1).toLowerCase(Locale.ROOT)) {
            case "html": type = "text/html"; break;
            case "cpp": type = "text/x-c++src"; break;
            case "png": type = "image/png"; break;
            case "jpg":
            case "jpeg": type = "image/jpeg"; break;
            case "webp": type = "image/webp"; break;
            default: return null;
        }
        // The basic decoder rejects whitespace and anything outside the alphabet.
        int size = message.length() - split - 1;
        if (size < 4 || size > MAX_BASE64 || size % 4 != 0) return null;
        byte[] bytes;
        try {
            bytes = Base64.getDecoder().decode(message.substring(split + 1));
        } catch (IllegalArgumentException invalid) {
            return null;
        }
        if (bytes.length == 0 || bytes.length > MAX_BYTES) return null;
        if (type.equals("image/png") && !matches(bytes, 0, 137, 80, 78, 71, 13, 10, 26, 10)) return null;
        if (type.equals("image/jpeg") && !matches(bytes, 0, 255, 216, 255)) return null;
        if (type.equals("image/webp") && (!matches(bytes, 0, 82, 73, 70, 70)
                || !matches(bytes, 8, 87, 69, 66, 80))) return null;
        return new ExportFile(name, type, bytes);
    }

    private static boolean matches(byte[] data, int start, int... signature) {
        if (data.length < start + signature.length) return false;
        for (int i = 0; i < signature.length; i++) {
            if ((data[start + i] & 255) != signature[i]) return false;
        }
        return true;
    }
}
