$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
Add-Type -AssemblyName System.Speech
$recognizers = [System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers()
if ($recognizers.Count -eq 0) { throw 'No Windows speech recognizer installed. Use text input or install a Windows speech language.' }
$preferred = @($recognizers | Where-Object { $_.Culture.Name -eq [System.Globalization.CultureInfo]::CurrentUICulture.Name })
$recognizer = $recognizers[0]
if ($preferred.Count -gt 0) { $recognizer = $preferred[0] }
$engine = New-Object System.Speech.Recognition.SpeechRecognitionEngine($recognizer)
try {
  $engine.LoadGrammar((New-Object System.Speech.Recognition.DictationGrammar))
  $engine.SetInputToDefaultAudioDevice()
  $result = $engine.Recognize([TimeSpan]::FromSeconds(12))
  $text = ''
  if ($null -ne $result) { $text = $result.Text }
  [PSCustomObject]@{ text = $text; culture = $recognizer.Culture.Name } | ConvertTo-Json -Compress
} finally { $engine.Dispose() }
