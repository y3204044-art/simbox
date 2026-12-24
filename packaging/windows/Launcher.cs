using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Threading;
using System.Windows.Forms;

class NetstickHubLauncher
{
    [STAThread]
    static void Main()
    {
        string baseDir = AppDomain.CurrentDomain.BaseDirectory;
        string serverJs = Path.Combine(baseDir, "server", "index.js");
        string bundledNode = Path.Combine(baseDir, "runtime", "node.exe");
        string nodeExe = File.Exists(bundledNode) ? bundledNode : "node.exe";
        string url = "http://127.0.0.1:4177";

        if (!File.Exists(serverJs))
        {
            MessageBox.Show("קובץ השרת server\\index.js לא נמצא בתיקיית התוכנה.", "נטסטיק האב", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return;
        }

        Process serverProc = null;
        bool startedByUs = false;

        // Check if already running
        if (!IsServerUp(url))
        {
            try
            {
                var psi = new ProcessStartInfo
                {
                    FileName = nodeExe,
                    Arguments = "\"" + serverJs + "\"",
                    WorkingDirectory = baseDir,
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    WindowStyle = ProcessWindowStyle.Hidden
                };
                psi.EnvironmentVariables["PORT"] = "4177";
                serverProc = Process.Start(psi);
                startedByUs = true;
            }
            catch (Exception ex)
            {
                MessageBox.Show("לא ניתן להפעיל את שרת נטסטיק האב:\n" + ex.Message, "נטסטיק האב", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return;
            }

            // Wait up to 8 seconds for local API server
            for (int i = 0; i < 40; i++)
            {
                if (IsServerUp(url)) break;
                Thread.Sleep(200);
            }
        }

        // Launch clean standalone app window via Edge or Chrome (using dedicated user-data-dir so process waits until closed)
        string browser = FindBrowser();
        if (browser != null)
        {
            string profileDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "NetstickHub", "WebProfile"
            );
            Directory.CreateDirectory(profileDir);

            var uiPsi = new ProcessStartInfo
            {
                FileName = browser,
                Arguments = string.Format("--app=\"{0}\" --window-size=1240,820 --user-data-dir=\"{1}\"", url, profileDir),
                UseShellExecute = false
            };
            try
            {
                using (var uiProc = Process.Start(uiPsi))
                {
                    if (uiProc != null) uiProc.WaitForExit();
                }
            }
            catch
            {
                Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
            }
        }
        else
        {
            Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
            return;
        }

        // Cleanly shut down bundled server when app window closes
        if (startedByUs && serverProc != null && !serverProc.HasExited)
        {
            try { serverProc.Kill(); } catch { }
        }
    }

    static bool IsServerUp(string baseUrl)
    {
        try
        {
            var req = (HttpWebRequest)WebRequest.Create(baseUrl + "/api/bootstrap");
            req.Timeout = 500;
            using (var res = (HttpWebResponse)req.GetResponse())
            {
                return res.StatusCode == HttpStatusCode.OK;
            }
        }
        catch { return false; }
    }

    static string FindBrowser()
    {
        string[] paths = new[]
        {
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), @"Microsoft\Edge\Application\msedge.exe"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"Microsoft\Edge\Application\msedge.exe"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"Google\Chrome\Application\chrome.exe"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), @"Google\Chrome\Application\chrome.exe"),
        };
        foreach (string p in paths)
        {
            if (File.Exists(p)) return p;
        }
        return null;
    }
}
