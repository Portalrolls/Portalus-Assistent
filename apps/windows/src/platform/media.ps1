$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$data = [Console]::In.ReadToEnd() | ConvertFrom-Json
if ($null -eq $data.action -or @('snapshot', 'toggle', 'next', 'prev') -notcontains [string]$data.action) { throw 'Invalid media action.' }

try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime] | Out-Null
  $manager = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync().GetAwaiter().GetResult()
  $session = $manager.GetCurrentSession()
  if ($null -eq $session) { [Console]::WriteLine('{"available":false}'); exit 0 }
  switch ([string]$data.action) {
    'toggle' { $session.TryTogglePlayPauseAsync().GetAwaiter().GetResult() | Out-Null }
    'next'   { $session.TrySkipNextAsync().GetAwaiter().GetResult() | Out-Null }
    'prev'   { $session.TrySkipPreviousAsync().GetAwaiter().GetResult() | Out-Null }
  }
  $properties = $session.TryGetMediaPropertiesAsync().GetAwaiter().GetResult()
  $playback = $session.GetPlaybackInfo()
  $timeline = $session.GetTimelineProperties()
  $position = if ($null -ne $timeline.Position) { [Math]::Max(0, [Math]::Round($timeline.Position.TotalSeconds, 1)) } else { 0 }
  $duration = if ($null -ne $timeline.EndTime) { [Math]::Max(0, [Math]::Round($timeline.EndTime.TotalSeconds, 1)) } else { 0 }
  [pscustomobject]@{
    available = $true
    title = ([string]$properties.Title).Substring(0, [Math]::Min(200, ([string]$properties.Title).Length))
    artist = ([string]$properties.Artist).Substring(0, [Math]::Min(200, ([string]$properties.Artist).Length))
    album = ([string]$properties.AlbumTitle).Substring(0, [Math]::Min(200, ([string]$properties.AlbumTitle).Length))
    playing = ([string]$playback.PlaybackStatus -eq 'Playing')
    positionSeconds = $position
    durationSeconds = $duration
    source = ([string]$session.SourceAppUserModelId).Substring(0, [Math]::Min(200, ([string]$session.SourceAppUserModelId).Length))
  } | ConvertTo-Json -Compress
} catch {
  [Console]::WriteLine('{"available":false}')
}
