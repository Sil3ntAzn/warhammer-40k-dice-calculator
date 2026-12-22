using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Threading;
using System.Windows.Forms;

namespace W40KDiceCalculatorLauncher
{
    static class Program
    {
        [STAThread]
        static void Main()
        {
            string appDir = AppDomain.CurrentDomain.BaseDirectory;
            string indexPath = Path.Combine(appDir, "index.html");
            if (!File.Exists(indexPath))
            {
                MessageBox.Show(
                    "Could not find index.html next to 40K Dice Calculator.exe.\n\nExpected: " + indexPath,
                    "40K Visual Dice Calculator",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error
                );
                return;
            }

            int port = GetFreePort();
            string url = "http://127.0.0.1:" + port + "/";
            HttpListener listener = new HttpListener();
            listener.Prefixes.Add(url);

            try
            {
                listener.Start();
            }
            catch
            {
                // Fallback: open index.html directly in default browser
                Process.Start(new ProcessStartInfo(indexPath) { UseShellExecute = true });
                return;
            }

            bool running = true;
            Thread serverThread = new Thread(() => ServeLoop(listener, appDir, () => running));
            serverThread.IsBackground = true;
            serverThread.Start();

            try
            {
                string browserExe = FindAppModeBrowser();
                if (browserExe != null)
                {
                    string profileDir = Path.Combine(
                        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                        "W40KDiceCalculatorProfile"
                    );
                    Directory.CreateDirectory(profileDir);

                    var psi = new ProcessStartInfo
                    {
                        FileName = browserExe,
                        Arguments = string.Format(
                            "--app=\"{0}\" --window-size=1440,920 --user-data-dir=\"{1}\" --no-first-run --disable-default-apps",
                            url,
                            profileDir
                        ),
                        UseShellExecute = false
                    };
                    using (Process proc = Process.Start(psi))
                    {
                        if (proc != null)
                        {
                            proc.WaitForExit();
                        }
                    }
                }
                else
                {
                    // Fallback to system default browser (serve index.html directly via file:// so no dangling process)
                    running = false;
                    listener.Stop();
                    Process.Start(new ProcessStartInfo(indexPath) { UseShellExecute = true });
                    return;
                }
            }
            finally
            {
                running = false;
                try { listener.Stop(); listener.Close(); } catch { }
            }
        }

        static int GetFreePort()
        {
            TcpListener l = new TcpListener(IPAddress.Loopback, 0);
            l.Start();
            int port = ((IPEndPoint)l.LocalEndpoint).Port;
            l.Stop();
            return port;
        }

        static string FindAppModeBrowser()
        {
            string[] candidates = new[]
            {
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), @"Microsoft\Edge\Application\msedge.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"Microsoft\Edge\Application\msedge.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"Google\Chrome\Application\chrome.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), @"Google\Chrome\Application\chrome.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"Google\Chrome\Application\chrome.exe")
            };
            foreach (string path in candidates)
            {
                if (!string.IsNullOrEmpty(path) && File.Exists(path)) return path;
            }
            return null;
        }

        static void ServeLoop(HttpListener listener, string rootDir, Func<bool> isRunning)
        {
            string fullRoot = Path.GetFullPath(rootDir);
            while (isRunning())
            {
                HttpListenerContext ctx;
                try
                {
                    ctx = listener.GetContext();
                }
                catch
                {
                    break;
                }

                ThreadPool.QueueUserWorkItem(_ =>
                {
                    try
                    {
                        string rel = Uri.UnescapeDataString(ctx.Request.Url.AbsolutePath.TrimStart('/'));
                        if (string.IsNullOrEmpty(rel)) rel = "index.html";
                        string candidate = Path.GetFullPath(Path.Combine(fullRoot, rel.Replace('/', Path.DirectorySeparatorChar)));

                        if (!candidate.StartsWith(fullRoot, StringComparison.OrdinalIgnoreCase) || !File.Exists(candidate))
                        {
                            ctx.Response.StatusCode = 404;
                            ctx.Response.Close();
                            return;
                        }

                        byte[] bytes = File.ReadAllBytes(candidate);
                        ctx.Response.ContentType = GetMimeType(Path.GetExtension(candidate));
                        ctx.Response.ContentLength64 = bytes.Length;
                        ctx.Response.OutputStream.Write(bytes, 0, bytes.Length);
                        ctx.Response.Close();
                    }
                    catch
                    {
                        try { ctx.Response.Abort(); } catch { }
                    }
                });
            }
        }

        static string GetMimeType(string ext)
        {
            switch ((ext ?? "").ToLowerInvariant())
            {
                case ".html": return "text/html; charset=utf-8";
                case ".css": return "text/css; charset=utf-8";
                case ".js": return "application/javascript; charset=utf-8";
                case ".json": return "application/json; charset=utf-8";
                case ".webmanifest": return "application/manifest+json; charset=utf-8";
                case ".svg": return "image/svg+xml";
                case ".png": return "image/png";
                case ".jpg":
                case ".jpeg": return "image/jpeg";
                case ".webp": return "image/webp";
                case ".ico": return "image/x-icon";
                default: return "application/octet-stream";
            }
        }
    }
}
