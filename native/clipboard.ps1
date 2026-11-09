$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
try {
  Add-Type -AssemblyName System.Windows.Forms
  $payload = [Console]::In.ReadToEnd().Trim()
  $value = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($payload))
  $verified = $false
  for ($attempt = 0; $attempt -lt 3; $attempt++) {
    try {
      if ($value.Length -eq 0) { [System.Windows.Forms.Clipboard]::Clear() }
      else { [System.Windows.Forms.Clipboard]::SetText($value, [System.Windows.Forms.TextDataFormat]::UnicodeText) }
      if ([System.Windows.Forms.Clipboard]::GetText([System.Windows.Forms.TextDataFormat]::UnicodeText) -ceq $value) { $verified = $true; break }
    } catch { if ($attempt -eq 2) { throw } }
    Start-Sleep -Milliseconds 80
  }
  if (-not $verified) { throw 'Windows clipboard verification failed' }
  [Console]::Out.Write('{"verified":true}')
} catch { [Console]::Error.Write('Windows clipboard is unavailable or locked'); exit 1 }
