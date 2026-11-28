param(
  [Parameter(Mandatory=$true)][ValidateRange(5,2147483647)][int]$TargetPid,
  [Parameter(Mandatory=$true)][ValidatePattern('^\d{10,22}$')][string]$Started
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$process = Get-Process -Id $TargetPid -ErrorAction Stop
$protected = @('System','Registry','smss','csrss','wininit','services','lsass','winlogon','svchost','dwm','Memory Compression','Secure System')
if ($protected -contains $process.ProcessName) { throw 'Protected system process.' }
if ($process.StartTime.ToUniversalTime().Ticks.ToString() -ne $Started) { throw 'Process identity changed. Refresh the process list.' }
# Stop the same Process object, never a new PID lookup after identity verification.
Stop-Process -InputObject $process -Force -ErrorAction Stop
[Console]::WriteLine('{"ok":true}')
