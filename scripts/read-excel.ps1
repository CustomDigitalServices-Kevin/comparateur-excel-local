# Open a workbook in the installed Excel, read-only, and print its cells as JSON:
# value, fill color, formula flag and quote prefix. Refuses to run next to an open Excel.
param([Parameter(Mandatory)][string]$Path)
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if (Get-Process EXCEL -ErrorAction SilentlyContinue) { throw "Close Excel first" }
$excel = New-Object -ComObject Excel.Application
$own = Get-CimInstance Win32_Process -Filter "Name='EXCEL.EXE'" |
  Where-Object { $_.CommandLine -match "/automation" }
try {
  $excel.DisplayAlerts = $false
  # A file that needs a repair fails here: the last argument is xlNormalLoad (0).
  $book = $excel.Workbooks.Open($Path, 0, $true, 5, "", "", $true, 2, "", $false, $false, 0, $false, $false, 0)
  $cells = foreach ($sheet in $book.Worksheets) {
    foreach ($cell in $sheet.UsedRange.Cells) {
      if ($null -eq $cell.Value2 -and $cell.Interior.ColorIndex -eq -4142) { continue }
      $bgr = [int]$cell.Interior.Color
      $rgb = "{0:X2}{1:X2}{2:X2}" -f ($bgr -band 255), (($bgr -shr 8) -band 255), (($bgr -shr 16) -band 255)
      [pscustomobject]@{
        sheet = $sheet.Name; ref = $cell.Address($false, $false); value = $cell.Value2
        type = if ($null -eq $cell.Value2) { "" } else { $cell.Value2.GetType().Name }
        text = $cell.Text; formula = $cell.HasFormula; prefix = $cell.PrefixCharacter
        fill = if ($cell.Interior.ColorIndex -eq -4142) { "" } else { $rgb }
      }
    }
  }
  ConvertTo-Json -Compress -InputObject @($cells)
  $book.Close($false)
} finally {
  $excel.Quit()
  $cell = $null; $sheet = $null; $book = $null
  [void][Runtime.InteropServices.Marshal]::ReleaseComObject($excel)
  $excel = $null
  [GC]::Collect(); [GC]::WaitForPendingFinalizers()
  # Only the process started above is waited for, then stopped if it hangs.
  foreach ($process in $own) {
    $left = Get-Process -Id $process.ProcessId -ErrorAction SilentlyContinue
    if ($left -and -not $left.WaitForExit(15000)) { $left.Kill() }
  }
}
