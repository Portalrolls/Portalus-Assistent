$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class PortalusKeys {
  [DllImport("user32.dll")]
  public static extern short GetAsyncKeyState(int key);
}
'@
while ($true) {
  $f8 = ([PortalusKeys]::GetAsyncKeyState(0x77) -band 0x8000) -ne 0
  $g = ([PortalusKeys]::GetAsyncKeyState(0x47) -band 0x8000) -ne 0
  [Console]::WriteLine(('{0},{1}' -f [int]$f8, [int]$g))
  Start-Sleep -Milliseconds 25
}
