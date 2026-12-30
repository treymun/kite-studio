using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Security.Cryptography;
using System.Windows.Forms;

[assembly: AssemblyTitle("Kite Studio")]
[assembly: AssemblyProduct("Kite Studio")]
[assembly: AssemblyDescription("Kite Studio portable Windows client")]
[assembly: AssemblyVersion("0.5.0.0")]

// The archive is a managed resource in this executable. Never load a ZIP
// from the working directory, the network or a command-line argument.
internal static class Bundle
{
    private const string Prefix = "Kite Studio/";
    private const string Program = "Kite Studio.exe";
    private static readonly string[] Optional = {
        "web/connection.json"
    };
    private static readonly string[] Required = {
        Program, "Microsoft.Web.WebView2.Core.dll", "Microsoft.Web.WebView2.WinForms.dll",
        "WebView2Loader.dll", "LICENSE.txt", "NOTICE.txt",
        "web/three.min.js", "web/three-license.txt",
        "web/ridge.html", "web/signal.html", "web/ember.html", "web/wreck.html", "web/farm.html",
        "web/ridge.jpg", "web/signal.jpg", "web/sample.jpg", "web/ink.jpg", "web/orbit.jpg", "web/ember.jpg", "web/wreck.jpg", "web/farm.jpg",
        "web/babylon.min.js", "web/rot.min.js", "web/phaser.min.js", "web/matter.min.js", "web/svg.min.js",
        "web/babylon-license.txt", "web/rot-license.txt", "web/phaser-license.txt", "web/matter-license.txt", "web/svg-license.txt",
        "web/app.js", "web/syntax.js", "web/app.webmanifest", "web/index.html",
        "web/kite.svg", "web/starcatcher.html", "web/style.css", "web/covers.svg",
        "web/dusk.png", "web/skies.svg", "web/aurora.png", "web/dawn.png",
        "web/studio.css", "web/studio.js", "web/vault.html", "web/vault.jpg", "web/orbit.html", "web/ink.html",
        "web/editor.js", "web/editor.css", "web/workbench.js", "web/workbench.css",
        "web/photos.js", "web/photos.css", "web/ideas.js", "web/ideas.css"
    };

    private static string Hash(Stream input)
    {
        using (var sha = SHA256.Create())
            return BitConverter.ToString(sha.ComputeHash(input)).Replace("-", "").ToLowerInvariant();
    }

    private static Dictionary<string, ZipArchiveEntry> Validate(ZipArchive archive)
    {
        var items = new Dictionary<string, ZipArchiveEntry>(StringComparer.Ordinal);
        long size = 0;
        foreach (var entry in archive.Entries)
        {
            string name = entry.FullName;
            if (!name.StartsWith(Prefix, StringComparison.Ordinal))
                throw new InvalidDataException("Unexpected client archive folder.");
            name = name.Substring(Prefix.Length);
            // Deliberately narrow. An unknown name, spelling change, backslash,
            // alternate stream, duplicate or traversal must stop the build.
            if ((Array.IndexOf(Optional, name) < 0 && Array.IndexOf(Required, name) < 0) || items.ContainsKey(name))
                throw new InvalidDataException("Unexpected or repeated client asset: " + name);
            if (entry.Length <= 0 || entry.Length > 8388608 || (size += entry.Length) > 16777216)
                throw new InvalidDataException("Unexpected client asset size.");
            items.Add(name, entry);
        }
        foreach (string item in Required)
            if (!items.ContainsKey(item)) throw new InvalidDataException("Missing " + item);
        return items;
    }

    private static void CheckFolder(string path)
    {
        var attr = File.GetAttributes(path);
        if ((attr & (FileAttributes.Directory | FileAttributes.ReparsePoint)) != FileAttributes.Directory)
            throw new IOException("Expected a local client folder.");
    }

    private static string DirectoryUnder(string parent, string child)
    {
        string path = Path.Combine(parent, child);
        Directory.CreateDirectory(path);
        CheckFolder(path);
        return path;
    }

    private static string Asset(string root, string name)
    {
        string full = Path.GetFullPath(Path.Combine(root, name));
        if (!full.StartsWith(root + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
            throw new InvalidDataException("Invalid client asset path.");
        return full;
    }

    private static void CheckFiles(string path, Dictionary<string, ZipArchiveEntry> items)
    {
        CheckFolder(path);
        string web = Path.Combine(path, "web");
        CheckFolder(web);
        if (Directory.GetFileSystemEntries(path).Length + Directory.GetFileSystemEntries(web).Length != items.Count + 1)
            throw new InvalidDataException("Unexpected extra files in the installed client.");
        foreach (var pair in items)
        {
            string target = Asset(path, pair.Key);
            if ((File.GetAttributes(target) & (FileAttributes.Directory | FileAttributes.ReparsePoint)) != 0)
                throw new IOException("Unexpected link or folder in the installed client.");
            using (var local = File.OpenRead(target))
            using (var original = pair.Value.Open())
                if (local.Length != pair.Value.Length || Hash(local) != Hash(original))
                    throw new InvalidDataException("Installed client file changed: " + pair.Key);
        }
    }

    // Only remove known, newly staged files. Never recursively delete a folder.
    private static void CleanStage(string path)
    {
        if (!Directory.Exists(path)) return;
        CheckFolder(path);
        var web = Path.Combine(path, "web");
        if (Directory.Exists(web)) CheckFolder(web);
        var files = new List<string>(Required);
        files.AddRange(Optional);
        foreach (string name in files)
        {
            string file = Asset(path, name);
            if (File.Exists(file)) File.Delete(file);
        }
        if (Directory.Exists(web)) Directory.Delete(web);
        Directory.Delete(path);
    }

    private static string Prepare(string parent, string version, Dictionary<string, ZipArchiveEntry> items)
    {
        string final = Path.Combine(parent, version);
        if (!Directory.Exists(final))
        {
            string staging = DirectoryUnder(parent, "staging-" + Guid.NewGuid().ToString("N"));
            try
            {
                DirectoryUnder(staging, "web");
                foreach (var pair in items)
                {
                    using (var src = pair.Value.Open())
                    using (var dst = new FileStream(Asset(staging, pair.Key), FileMode.CreateNew, FileAccess.Write, FileShare.None))
                        src.CopyTo(dst);
                }
                CheckFiles(staging, items);
                try { Directory.Move(staging, final); }
                catch (IOException)
                {
                    // Another launch could have published this version first.
                    if (!Directory.Exists(final)) throw;
                }
            }
            finally { CleanStage(staging); }
        }
        CheckFiles(final, items);
        return final;
    }

    [STAThread]
    public static int Main(string[] args)
    {
        bool verify = args.Length == 1 && args[0] == "--verify";
        if (args.Length != 0 && !verify) return 2;
        try
        {
            using (Stream data = Assembly.GetExecutingAssembly().GetManifestResourceStream("Kite.Client.zip"))
            {
                if (data == null) throw new InvalidDataException("The embedded Windows client is missing.");
                string version = "v1-" + Hash(data).Substring(0, 24);
                data.Position = 0;
                using (var archive = new ZipArchive(data, ZipArchiveMode.Read))
                {
                    var items = Validate(archive);
                    if (verify)
                    {
                        // Test mode exercises first-run extraction and cache reuse.
                        // No GUI, AppData writes, client execution, or network access.
                        string temp = DirectoryUnder(Path.GetTempPath(), "KiteVerify-" + Guid.NewGuid().ToString("N"));
                        try
                        {
                            Prepare(temp, version, items);
                            Prepare(temp, version, items);
                            Console.WriteLine("Verified " + items.Count + " client files, first extraction and reuse (" + version + ").");
                        }
                        finally
                        {
                            CleanStage(Path.Combine(temp, version));
                            Directory.Delete(temp);
                        }
                        return 0;
                    }

                    string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
                    if (String.IsNullOrEmpty(local)) throw new IOException("Windows local app data is unavailable.");
                    string parent = DirectoryUnder(DirectoryUnder(local, "Kite Studio"), "Client");
                    string dir = Prepare(parent, version, items);
                    var start = new ProcessStartInfo(Path.Combine(dir, Program)) {
                        WorkingDirectory = dir, UseShellExecute = false
                    };
                    using (var client = Process.Start(start))
                        if (client == null) throw new IOException("Windows could not start the app.");
                }
            }
            return 0;
        }
        catch (Exception e)
        {
            if (verify) Console.Error.WriteLine(e.Message);
            else MessageBox.Show("Kite Studio could not open.\r\n\r\n" + e.Message,
                "Kite Studio", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }
}
