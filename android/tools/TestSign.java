import com.android.apksig.ApkSigner;
import com.android.apksig.ApkVerifier;
import java.io.File;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.cert.X509Certificate;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

/** Local test tooling. Never include the signer, framework or keystore in the app. */
public final class TestSign {
    private static void require(boolean condition, String message) {
        if (!condition) throw new IllegalStateException(message);
    }

    public static void main(String[] args) throws Exception {
        Path work = Path.of(args[0]);
        require(args.length==4 && ("public".equals(args[3]) || "home".equals(args[3])), "Choose an explicit package mode");
        boolean home = "home".equals(args[3]);
        require(Files.isRegularFile(work.resolve("assets/web/connection.json")) == home, "Incorrect connection preset");
        char[] password = Files.readString(Path.of(args[2])).strip().toCharArray();
        KeyStore store = KeyStore.getInstance("PKCS12");
        try (InputStream stream = Files.newInputStream(Path.of(args[1]))) {
            store.load(stream, password);
        }
        PrivateKey key = (PrivateKey) store.getKey("kite", password);
        X509Certificate cert = (X509Certificate) store.getCertificate("kite");
        cert.checkValidity();
        require(cert.getSubjectX500Principal().getName().equals("CN=Kite Studio Local Evaluation"),
            "Expected an evaluation certificate");
        var config = new ApkSigner.SignerConfig.Builder("kite", key, List.of(cert)).build();
        File apk = work.resolve("signed.apk").toFile();
        new ApkSigner.Builder(List.of(config))
            .setInputApk(work.resolve("unsigned.apk").toFile()).setOutputApk(apk)
            .setMinSdkVersion(29).setDebuggableApkPermitted(false)
            .setV1SigningEnabled(false).setV2SigningEnabled(true).setV3SigningEnabled(true)
            .setV4SigningEnabled(false).setAlignmentPreserved(false).build().sign();

        // Check both signature schemes, including v2 on older verifiers.
        var result = new ApkVerifier.Builder(apk).setMinCheckedPlatformVersion(24).build().verify();
        require(result.isVerified() && result.isVerifiedUsingV2Scheme() && result.isVerifiedUsingV3Scheme()
                && result.getSignerCertificates().equals(List.of(cert)),
            "APK signing verification failed: " + result.getErrors());
        checkEntries(work, apk, home);
    }

    // Android 11+ requires the resource table to be uncompressed and 4-byte aligned.
    private static void checkAlignment(File apk) throws Exception {
        byte[] data = Files.readAllBytes(apk.toPath());
        byte[] name = "resources.arsc".getBytes(StandardCharsets.US_ASCII);
        ByteBuffer zip = ByteBuffer.wrap(data).order(ByteOrder.LITTLE_ENDIAN);
        for (int offset = 0; offset + 30 + name.length <= data.length; offset++) {
            int start = offset + 30;
            if (zip.getInt(offset) == 0x04034b50 && zip.getShort(offset + 26) == name.length &&
                    Arrays.equals(data, start, start + name.length, name, 0, name.length)) {
                int extra = Short.toUnsignedInt(zip.getShort(offset + 28));
                require((start + name.length + extra) % 4 == 0, "Misaligned resource table");
                return;
            }
        }
        throw new IllegalStateException("Missing resource table");
    }

    private static void checkEntries(Path work, File apk, boolean home) throws Exception {
        Path assets = work.resolve("assets/web");
        Set<String> expected = new HashSet<>();
        try (var paths = Files.list(assets)) {
            paths.forEach(p -> expected.add("assets/web/" + p.getFileName()));
        }
        int count = expected.size();
        Set<String> entries = new HashSet<>();
        try (ZipFile zip = new ZipFile(apk)) {
            for (ZipEntry entry : zip.stream().toList()) {
                String name = entry.getName();
                require(entries.add(name) && !name.contains("..") && !name.contains("\\")
                        && (!name.endsWith("connection.json") || (home && name.equals("assets/web/connection.json"))),
                    "Duplicate or private entry: " + name);
                if (expected.remove(name)) {
                    byte[] local = Files.readAllBytes(work.resolve(name));
                    require(Arrays.equals(local, zip.getInputStream(entry).readAllBytes()), "Changed asset: " + name);
                } else {
                    require(name.equals("AndroidManifest.xml") || name.equals("classes.dex")
                        || name.equals("resources.arsc") || name.startsWith("res/"), "Unexpected entry: " + name);
                }
            }
            require(expected.isEmpty(), "Missing web assets: " + expected);
            require(zip.getEntry("resources.arsc").getMethod() == ZipEntry.STORED, "Compressed resources.arsc");
            checkAlignment(apk);
            byte[] bytes = zip.getInputStream(zip.getEntry("classes.dex")).readAllBytes();
            ByteBuffer dex = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN);
            String text = new String(bytes, StandardCharsets.ISO_8859_1);
            require(text.startsWith("dex\n") && bytes[7] == 0 && dex.getInt(32) == bytes.length
                && dex.getInt(96) > 0 && text.contains("Lstudio/kite/client/MainActivity;")
                && Arrays.equals(bytes, Files.readAllBytes(work.resolve("dex/classes.dex"))), "Invalid app DEX");
        }
        System.out.printf("Verified APK v2/v3 signature, resource alignment, DEX and %d web assets.%n", count);
    }
}
