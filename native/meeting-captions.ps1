param(
    [Parameter(Mandatory = $true)][ValidateSet('tencent', 'windows')][string]$Source,
    [ValidatePattern('^[0-9]{1,16}$')][string]$WindowHandle,
    [switch]$Embedded
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes

$elementType = [System.Windows.Automation.AutomationElement]
$scope = [System.Windows.Automation.TreeScope]
$processName = if ($Source -eq 'windows') { 'LiveCaptions' } else { 'WeMeetApp' }
if ($Embedded) {
    Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public static class InterviewCaptionWindow {
    private delegate bool VisitWindow(IntPtr window, IntPtr state);
    [DllImport("user32.dll")] private static extern bool EnumWindows(VisitWindow visit, IntPtr state);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetClassName(IntPtr window, StringBuilder name, int capacity);
    [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr window, int command);
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr window);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr window, out int processId);
    [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr window, uint message, IntPtr wParam, IntPtr lParam);

    public static IntPtr[] Find(int[] captionProcesses) {
        var found = new List<IntPtr>();
        var owners = new HashSet<int>(captionProcesses);
        EnumWindows((window, state) => {
            int owner;
            GetWindowThreadProcessId(window, out owner);
            if (!owners.Contains(owner)) return true;
            var name = new StringBuilder(128);
            GetClassName(window, name, name.Capacity);
            if (name.ToString() == "LiveCaptionsDesktopWindow") found.Add(window);
            return true;
        }, IntPtr.Zero);
        return found.ToArray();
    }
}
'@
}

function Find-CaptionWindows {
    $processIds = @(Get-Process -Name $processName -ErrorAction SilentlyContinue | ForEach-Object Id)
    if ($Embedded -and $Source -eq 'windows') {
        # The desktop accessibility tree omits the caption window when it starts hidden.
        foreach ($match in [InterviewCaptionWindow]::Find([int[]]$processIds)) {
            try { $elementType::FromHandle($match) }
            catch [System.Windows.Automation.ElementNotAvailableException] {}
        }
        return
    }
    foreach ($processId in $processIds) {
        $filter = [System.Windows.Automation.PropertyCondition]::new($elementType::ProcessIdProperty, $processId)
        foreach ($window in $elementType::RootElement.FindAll($scope::Children, $filter)) {
            try {
                $data = $window.Current
                if ($data.NativeWindowHandle -le 0) { continue }
                if ($WindowHandle -and $data.NativeWindowHandle.ToString() -ne $WindowHandle) { continue }
                if ($Source -eq 'tencent' -and $data.AutomationId -notmatch 'wemeet://page/inmeeting(?:[_/-]|$)') { continue }
                $window
            } catch [System.Windows.Automation.ElementNotAvailableException] {}
        }
    }
}

function Read-WindowsCaption($window, [bool]$includeMinimized) {
    $filter = [System.Windows.Automation.PropertyCondition]::new($elementType::AutomationIdProperty, 'CaptionsTextBlock')
    $captionBlock = $window.FindFirst($scope::Descendants, $filter)
    if ($null -ne $captionBlock) {
        $body = if ($includeMinimized -or -not $captionBlock.Current.IsOffscreen) { [string]$captionBlock.Current.Name } else { '' }
        return @{ status = 'ready'; windowHandle = $window.Current.NativeWindowHandle.ToString(); text = $body }
    }
    $filter = [System.Windows.Automation.PropertyCondition]::new($elementType::AutomationIdProperty, 'ReadyToCaptionTextBlock')
    $ready = $window.FindFirst($scope::Descendants, $filter)
    if ($null -ne $ready -and ($includeMinimized -or -not $ready.Current.IsOffscreen)) {
        return @{ status = 'ready'; windowHandle = $window.Current.NativeWindowHandle.ToString(); text = '' }
    }
    return @{ status = 'text-unavailable' }
}

$windows = @(Find-CaptionWindows)
$started = $null
if ($Embedded -and $Source -eq 'windows' -and $windows.Count -eq 0) {
    $path = Join-Path $env:SystemRoot 'System32\LiveCaptions.exe'
    if (Test-Path -LiteralPath $path -PathType Leaf) {
        $started = Start-Process -FilePath $path -WindowStyle Hidden -PassThru
        $deadline = [DateTime]::UtcNow.AddSeconds(6)
        do {
            Start-Sleep -Milliseconds 120
            $windows = @(Find-CaptionWindows)
        } while ($windows.Count -eq 0 -and [DateTime]::UtcNow -lt $deadline)
    }
}

if ($windows.Count -eq 0) {
    @{ status = 'window-missing' } | ConvertTo-Json -Compress
    exit
}
if ($windows.Count -ne 1) {
    @{ status = 'multiple-windows' } | ConvertTo-Json -Compress
    exit
}

$window = $windows[0]
try {
    $handle = $window.Current.NativeWindowHandle.ToString()
    if ($Source -eq 'windows') {
        if (-not $Embedded) {
            Read-WindowsCaption $window $false | ConvertTo-Json -Compress
            exit
        }

        $hwnd = [IntPtr]([long]$handle)
        $owner = $window.Current.ProcessId
        $ownsWindow = $null -ne $started -and $started.Id -eq $owner
        $wasVisible = [InterviewCaptionWindow]::IsWindowVisible($hwnd)
        $wasMinimized = [InterviewCaptionWindow]::IsIconic($hwnd)
        $showSetup = $false
        try {
            if (-not $wasVisible) { $null = [InterviewCaptionWindow]::ShowWindowAsync($hwnd, 7) }
            $initial = Read-WindowsCaption $window $true
            if ((-not $wasVisible -or $ownsWindow) -and $initial.status -ne 'ready') {
                $deadline = [DateTime]::UtcNow.AddSeconds(2)
                do {
                    Start-Sleep -Milliseconds 150
                    $initial = Read-WindowsCaption $window $true
                } while ($initial.status -ne 'ready' -and [DateTime]::UtcNow -lt $deadline)
            }
            if ($initial.status -ne 'ready') {
                if (-not $wasVisible -or $ownsWindow) {
                    $showSetup = $true
                    $null = [InterviewCaptionWindow]::ShowWindowAsync($hwnd, 4)
                }
                $initial | ConvertTo-Json -Compress
                exit
            }
            if (-not [InterviewCaptionWindow]::IsIconic($hwnd)) {
                $null = [InterviewCaptionWindow]::ShowWindowAsync($hwnd, 7)
            }
            $deadline = [DateTime]::UtcNow.AddMilliseconds(900)
            while (-not [InterviewCaptionWindow]::IsIconic($hwnd) -and [DateTime]::UtcNow -lt $deadline) {
                Start-Sleep -Milliseconds 30
            }
            if (-not [InterviewCaptionWindow]::IsIconic($hwnd)) {
                @{ status = 'cannot-hide' } | ConvertTo-Json -Compress
                exit
            }
            $baseline = ([string]$initial.text).Replace("`r`n", "`n")
            @{ status = 'ready'; windowHandle = $handle; text = '' } | ConvertTo-Json -Compress
            while ($null -ne ($command = [Console]::In.ReadLine())) {
                if ($command -ne 'read') { continue }
                $result = Read-WindowsCaption $window $true
                if ($result.status -eq 'text-unavailable') {
                    $result = @{ status = 'ready'; windowHandle = $handle; text = '' }
                }
                if ($result.status -eq 'ready' -and $baseline) {
                    $body = ([string]$result.text).Replace("`r`n", "`n")
                    if ($body.StartsWith($baseline, [StringComparison]::Ordinal)) {
                        $tail = $body.Substring($baseline.Length)
                        $nextLine = $tail.IndexOf("`n")
                        $result.text = if ($nextLine -lt 0) { '' } else { $tail.Substring($nextLine + 1) }
                    } else {
                        $baseline = ''
                    }
                }
                $result | ConvertTo-Json -Compress
            }
        } finally {
            $currentOwner = 0
            $null = [InterviewCaptionWindow]::GetWindowThreadProcessId($hwnd, [ref]$currentOwner)
            if ($currentOwner -eq $owner -and -not $showSetup) {
                if ($ownsWindow) {
                    $null = [InterviewCaptionWindow]::PostMessage($hwnd, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero)
                } elseif (-not $wasVisible) {
                    $null = [InterviewCaptionWindow]::ShowWindowAsync($hwnd, 0)
                } elseif (-not $wasMinimized) {
                    $null = [InterviewCaptionWindow]::ShowWindowAsync($hwnd, 4)
                }
            }
        }
        exit
    } else {
        $controlType = [System.Windows.Automation.ControlType]
        $text = [System.Windows.Automation.PropertyCondition]::new($elementType::ControlTypeProperty, $controlType::Text)
        $document = [System.Windows.Automation.PropertyCondition]::new($elementType::ControlTypeProperty, $controlType::Document)
        $filter = [System.Windows.Automation.OrCondition]::new($text, $document)
        foreach ($node in $window.FindAll($scope::Descendants, $filter)) {
            $data = $node.Current
            if ($data.IsOffscreen) { continue }
            $id = ($data.AutomationId -split '\.')[-1]
            if ($id -notmatch '^(?:captions?|subtitles?|livecaptions?)[_-]?(?:text|textblock|content|line)(?::\d+)?$') { continue }
            $body = [string]$data.Name
            $pattern = $null
            if ($data.ControlType -eq $controlType::Document -and $node.TryGetCurrentPattern([System.Windows.Automation.TextPattern]::Pattern, [ref]$pattern)) {
                $body = $pattern.DocumentRange.GetText(1600)
            }
            @{ status = 'ready'; windowHandle = $handle; text = $body } | ConvertTo-Json -Compress
            exit
        }
    }
} catch [System.Windows.Automation.ElementNotAvailableException] {
    @{ status = 'window-missing' } | ConvertTo-Json -Compress
    exit
}

@{ status = 'text-unavailable' } | ConvertTo-Json -Compress
