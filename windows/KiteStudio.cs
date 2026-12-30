using System;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("Kite Studio")]
[assembly: AssemblyProduct("Kite Studio")]
[assembly: AssemblyDescription("Private project workspace for Kite Studio")]
[assembly: AssemblyVersion("0.1.0.0")]

internal sealed class StudioWindow : Form
{
    internal const string HostName = "studio.kite.example";
    internal const string Origin = "https://" + HostName;
    private static readonly Color Paper = Color.FromArgb(22, 23, 27);
    internal readonly WebView2 Browser = new WebView2();

    [DllImport("user32.dll")]
    private static extern uint GetDpiForWindow(IntPtr hWnd);

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref int value, int size);

    internal StudioWindow()
    {
        Text = "Kite Studio";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor = Paper;
        StartPosition = FormStartPosition.CenterScreen;
        AutoScaleMode = AutoScaleMode.None;
        Browser.Dock = DockStyle.Fill;
        Browser.DefaultBackgroundColor = Paper;
        Browser.AllowExternalDrop = false;
        Controls.Add(Browser);
    }

    protected override void OnLoad(EventArgs args)
    {
        base.OnLoad(args);
        int dark = 1;
        DwmSetWindowAttribute(Handle, 20, ref dark, sizeof(int));
        var area = Screen.FromControl(this).WorkingArea;
        double scale = GetDpiForWindow(Handle) / 96.0;
        MinimumSize = new Size(Math.Min(700, area.Width), Math.Min(520, area.Height));
        Size = new Size(Math.Min((int)(1250 * scale), area.Width - 24),
            Math.Min((int)(830 * scale), area.Height - 24));
        Location = new Point(area.Left + (area.Width - Width) / 2, area.Top + (area.Height - Height) / 2);
    }

    private static bool IsStudio(string url)
    {
        Uri uri;
        return Uri.TryCreate(url, UriKind.Absolute, out uri) &&
            uri.Scheme == "https" && uri.Host == HostName && uri.IsDefaultPort &&
            uri.UserInfo.Length == 0;
    }

    internal async Task StartAsync(string assets, string profile)
    {
        if (!File.Exists(Path.Combine(assets, "index.html")))
            throw new FileNotFoundException("Extract the entire Kite Studio folder before opening the app.");
        var env = await CoreWebView2Environment.CreateAsync(null, profile);
        if (IsDisposed) return;
        await Browser.EnsureCoreWebView2Async(env);
        if (IsDisposed) return;
        var web = Browser.CoreWebView2;
        var settings = web.Settings;
        settings.AreHostObjectsAllowed = false;
        settings.IsWebMessageEnabled = false;
        settings.AreDevToolsEnabled = false;
        settings.AreBrowserAcceleratorKeysEnabled = false;
        settings.AreDefaultContextMenusEnabled = false;
        settings.AreDefaultScriptDialogsEnabled = false;
        settings.IsStatusBarEnabled = false;
        settings.IsPasswordAutosaveEnabled = false;
        settings.IsGeneralAutofillEnabled = false;
        settings.IsSwipeNavigationEnabled = false;
        var full = false;
        var priorState = FormWindowState.Normal;
        var priorBounds = Bounds;
        web.ContainsFullScreenElementChanged += (s,e) => {
            if (IsDisposed || !IsStudio(web.Source) || full == web.ContainsFullScreenElement) return;
            full = web.ContainsFullScreenElement;
            if (full) {
                priorState = WindowState;
                priorBounds = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
                var area = Screen.FromControl(this).Bounds;
                WindowState = FormWindowState.Normal;
                FormBorderStyle = FormBorderStyle.None;
                Bounds = area;
            } else {
                FormBorderStyle = FormBorderStyle.Sizable;
                Bounds = priorBounds;
                WindowState = priorState;
            }
        };

        web.NavigationStarting += (s, e) => {
            e.Cancel = !IsStudio(e.Uri) || new Uri(e.Uri).AbsolutePath != "/index.html";
        };
        web.FrameNavigationStarting += (s, e) => {
            e.Cancel = e.Uri != "about:blank" && e.Uri != "about:srcdoc";
        };
        web.NewWindowRequested += (s, e) => e.Handled = true;
        web.LaunchingExternalUriScheme += (s, e) => e.Cancel = true;
        web.ServerCertificateErrorDetected += (s, e) => e.Action = CoreWebView2ServerCertificateErrorAction.Cancel;
        web.DownloadStarting += (s, e) => {
            e.Cancel = !e.DownloadOperation.Uri.StartsWith("blob:" + Origin + "/", StringComparison.Ordinal);
        };
        web.PermissionRequested += (s, e) => {
            // Only the bundled UI needs access to a private or loopback gateway.
            bool gateway = IsStudio(e.Uri) && (e.PermissionKind == CoreWebView2PermissionKind.LocalNetwork ||
                e.PermissionKind == CoreWebView2PermissionKind.LoopbackNetwork);
            e.SavesInProfile = false;
            e.State = gateway ? CoreWebView2PermissionState.Allow : CoreWebView2PermissionState.Deny;
            e.Handled = true;
        };
        web.SetVirtualHostNameToFolderMapping(HostName, assets, CoreWebView2HostResourceAccessKind.Deny);
        web.Navigate(Origin + "/index.html");
    }

    [STAThread]
    private static void Main()
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        using (var window = new StudioWindow())
        {
            window.Shown += async delegate {
                try
                {
                    string assets = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "web");
                    bool personal = File.Exists(Path.Combine(assets, "connection.json"));
                    await window.StartAsync(assets,
                        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                            "Kite Studio", personal ? "WebView2" : "WebView2-Public"));
                }
                catch (Exception ex)
                {
                    if (window.IsDisposed) return;
                    string reason = ex is WebView2RuntimeNotFoundException
                        ? "Install the Microsoft Edge WebView2 Evergreen Runtime for Windows x64 and try again."
                        : ex.Message;
                    MessageBox.Show(window, "Kite Studio couldn't start.\r\n\r\n" + reason,
                        "Kite Studio", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                    window.Close();
                }
            };
            Application.Run(window);
        }
    }
}
