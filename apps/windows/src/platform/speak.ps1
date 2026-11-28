$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
Add-Type -AssemblyName System.Speech
$data = [Console]::In.ReadToEnd() | ConvertFrom-Json
if ($null -eq $data.text -or $data.text.Length -gt 8000) { throw 'Invalid speech input.' }
$speaker = New-Object System.Speech.Synthesis.SpeechSynthesizer
try {
  $speaker.Speak([string]$data.text)
  [Console]::WriteLine('{"ok":true}')
} finally { $speaker.Dispose() }
