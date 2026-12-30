package studio.kite.client;

import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Base64;

/** Plain Java fixtures exercise the actual parser, with no WebView or file I/O. */
public final class ExportFileTest {
    private static final String HEADER = "kite-save-v1\n";
    private static final int LIMIT = 10 * 1024 * 1024;
    private static int checks;

    private static void require(boolean result, String description) {
        if (!result) throw new AssertionError(description);
        checks++;
    }

    private static String message(String name, byte[] bytes) {
        return HEADER + name + "\n" + Base64.getEncoder().encodeToString(bytes);
    }

    private static void accept(String name, String type, byte[] bytes) {
        ExportFile result = ExportFile.parse(message(name, bytes));
        require(result != null && name.equals(result.name) && type.equals(result.type)
                && Arrays.equals(bytes, result.bytes), "Invalid round trip for " + name);
    }

    private static void refuse(String packet, String reason) {
        require(ExportFile.parse(packet) == null, "Unexpectedly accepted " + reason);
    }

    private static String nameOfLength(int n) {
        char[] stem = new char[n - 4];
        Arrays.fill(stem, 'x');
        return new String(stem) + ".cpp";
    }

    private static void names() {
        byte[] source = "<html>Fox & sky 🪁</html>\n".getBytes(StandardCharsets.UTF_8);
        accept("狐の空 🪁.draft.HTML", "text/html", source);
        accept("My game.v3.CpP", "text/x-c++src", "int main() {}\n".getBytes(StandardCharsets.UTF_8));
        accept(nameOfLength(128), "text/x-c++src", source);
        String[] bad = {"", ".", "..", ".html", ".hidden.html", "./test.cpp", "../test.html",
                "nested/file.png", "nested\\source.cpp", "D:\\work.cpp", " stream.html", "draft.cpp ",
                "draft", "draft.", "draft.svg", "draft.html.exe", "draft.txt", "draft\u202E.cpp",
                "draft\u200B.cpp", "line\u2028.cpp", "line\u2029.cpp", "orphan\uD800.cpp",
                "orphan\uDC00.cpp", nameOfLength(129)};
        for (int i = 0; i < bad.length; i++) refuse(message(bad[i], source), "filename #" + i);
        for (char c : "/\\:*?\"<>|\u0000\u0001\r\n\t\u007f\u0085".toCharArray()) {
            refuse(message("bad" + c + "name.html", source), "forbidden character " + (int)c);
        }
    }

    private static void envelope() {
        String header = HEADER + "file.cpp\n";
        String[] bad = {null, "", HEADER, "kite-save-v2\nfile.cpp\nYQ==", "kite-save-v1\r\nfile.cpp\nYQ==",
                HEADER + "file.cpp", HEADER + "file.cpp\r\nYQ==", HEADER + "\nYQ==", header,
                header + "YQ", header + "YQ=", header + "====", header + "=AAA", header + "YQ==YQ==",
                header + "AA-A", header + "AA_A", header + "AA#A", header + "YQ==\r\n\r\n",
                header + "YQ==    ", header + "data:text/plain;base64,YQ==", header + "\nYQ=="};
        for (int i = 0; i < bad.length; i++) refuse(bad[i], "malformed message #" + i);
        for (int n = 1; n <= 3; n++) accept("pad.cpp", "text/x-c++src", new byte[n]);
    }

    private static void image(String name, String type, byte[] sample, int... required) {
        accept(name, type, sample);
        for (int i : required) {
            byte[] wrong = sample.clone();
            wrong[i] ^= 1;
            refuse(message(name, wrong), name + " signature mismatch at " + i);
        }
        refuse(message(name, Arrays.copyOf(sample, required[required.length - 1])), name + " short signature");
    }

    private static void signatures() {
        // These intentionally synthetic headers test identification, not image decoding.
        byte[] png = {(byte)137,80,78,71,13,10,26,10,0,0,0,13};
        byte[] jpeg = {(byte)255,(byte)216,(byte)255,(byte)224,0,16,74,70,73,70,0};
        byte[] webp = {'R','I','F','F',8,0,0,0,'W','E','B','P','V','P','8',' '};
        image("frame.png", "image/png", png, 0,1,2,3,4,5,6,7);
        image("sunset.jpg", "image/jpeg", jpeg, 0,1,2);
        image("sunset.JPEG", "image/jpeg", jpeg, 0,1,2);
        image("portrait.WeBp", "image/webp", webp, 0,1,2,3,8,9,10,11);
        refuse(message("picture.png", jpeg), "JPEG with PNG extension");
        refuse(message("picture.jpg", webp), "WebP with JPEG extension");
        refuse(message("picture.webp", png), "PNG with WebP extension");
    }

    private static void bounds() {
        String name = nameOfLength(128);
        byte[] bytes = new byte[LIMIT];
        Arrays.fill(bytes, (byte)'x');
        String exact = message(name, bytes);
        require(exact.length() == ExportFile.MAX_MESSAGE, "Envelope bound disagrees with 10 MiB and 128 characters");
        ExportFile result = ExportFile.parse(exact);
        require(result != null && Arrays.equals(result.bytes, bytes), "Failed at exact limit");
        // One or two bytes over the raw limit have the same base64 length.
        // The decoded size must be checked independently of the envelope.
        require(exact.endsWith("=="), "Expected two padding characters at 10 MiB");
        String prefix = exact.substring(0, exact.length() - 2);
        refuse(prefix + "A=", "10 MiB plus one byte");
        refuse(prefix + "AA", "10 MiB plus two bytes");
        refuse(message("x.cpp", new byte[LIMIT + 3]), "oversized base64 in a shorter envelope");
        refuse(exact + "AAAA", "oversized envelope");
    }

    public static void main(String[] args) {
        names();
        envelope();
        signatures();
        bounds();
        System.out.println("ExportFile passed " + checks + " checks.");
    }
}
