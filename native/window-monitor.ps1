param([Parameter(Mandatory = $true)][long]$WindowHandle)

$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;

public static class InterviewWindowMonitor {
    [StructLayout(LayoutKind.Sequential)]
    private struct Rect { public int Left, Top, Right, Bottom; }

    [StructLayout(LayoutKind.Sequential)]
    private struct MonitorInfo { public int Size; public Rect Monitor, Work; public uint Flags; }

    [DllImport("user32.dll")]
    private static extern bool IsWindow(IntPtr window);
    [DllImport("user32.dll")]
    private static extern IntPtr MonitorFromWindow(IntPtr window, uint flags);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern bool GetMonitorInfo(IntPtr monitor, ref MonitorInfo info);
    [DllImport("user32.dll")]
    private static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);

    public static int[] GetCenter(long handle) {
        var window = new IntPtr(handle);
        if (!IsWindow(window)) return null;
        var previous = SetThreadDpiAwarenessContext(new IntPtr(-4));
        try {
            var monitor = MonitorFromWindow(window, 2);
            var info = new MonitorInfo { Size = Marshal.SizeOf(typeof(MonitorInfo)) };
            if (monitor == IntPtr.Zero || !GetMonitorInfo(monitor, ref info)) return null;
            return new[] {
                (info.Monitor.Left + info.Monitor.Right) / 2,
                (info.Monitor.Top + info.Monitor.Bottom) / 2
            };
        } finally {
            if (previous != IntPtr.Zero) SetThreadDpiAwarenessContext(previous);
        }
    }
}
'@

$center = [InterviewWindowMonitor]::GetCenter($WindowHandle)
if ($null -ne $center) {
    @{ x = $center[0]; y = $center[1] } | ConvertTo-Json -Compress
}
