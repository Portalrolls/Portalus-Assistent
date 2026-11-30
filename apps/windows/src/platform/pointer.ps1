$ErrorActionPreference = 'Stop'
$raw = [Console]::In.ReadToEnd()
if ([string]::IsNullOrWhiteSpace($raw)) { throw 'Pointer payload is required.' }
$data = ConvertFrom-Json -InputObject $raw
$action = [string]$data.action
$x = [int]$data.x
$y = [int]$data.y
if ($action -notin @('move', 'click')) { throw 'Unsupported pointer action.' }
if ($x -lt 0 -or $y -lt 0 -or $x -gt 32767 -or $y -gt 32767) { throw 'Pointer coordinates are out of range.' }
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class PortalusPointerNative {
  [DllImport("user32.dll", SetLastError=true)]
  public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll", SetLastError=true)]
  public static extern void mouse_event(uint flags, uint dx, uint dy, uint data, UIntPtr extraInfo);
}
'@
if (-not [PortalusPointerNative]::SetCursorPos($x, $y)) { throw 'Windows rejected cursor movement.' }
if ($action -eq 'click') {
  [PortalusPointerNative]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 35
  [PortalusPointerNative]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
}
[pscustomobject]@{ ok = $true; action = $action; x = $x; y = $y } | ConvertTo-Json -Compress
