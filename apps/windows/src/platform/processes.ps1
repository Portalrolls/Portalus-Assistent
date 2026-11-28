$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$rows = @(Get-Process | ForEach-Object {
  $started = $null
  $cpu = $null
  try { $started = $_.StartTime.ToUniversalTime().Ticks.ToString() } catch {}
  try { $cpu = [Math]::Round($_.CPU, 1) } catch {}
  [PSCustomObject]@{
    pid = $_.Id
    name = $_.ProcessName
    started = $started
    memoryMB = [Math]::Round($_.WorkingSet64 / 1MB, 1)
    cpuSeconds = $cpu
  }
})
ConvertTo-Json -InputObject $rows -Depth 3 -Compress
