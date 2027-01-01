param([int]$X,[int]$Y,[int]$Width,[int]$Height,[string]$Output)
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class CaptureWindow {
 [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();

}
"@
[CaptureWindow]::SetProcessDPIAware() | Out-Null
$bitmap=New-Object System.Drawing.Bitmap($Width,$Height)
$graphics=[System.Drawing.Graphics]::FromImage($bitmap)
$graphics.CopyFromScreen($X,$Y,0,0,$bitmap.Size)
$bitmap.Save($Output)
$points=@(@(0,0),@(3,3),@(7,2),@(($bitmap.Width-1),0),@(($bitmap.Width-4),3),@(0,($bitmap.Height-1)),@(3,($bitmap.Height-4)),@(($bitmap.Width-1),($bitmap.Height-1)),@(($bitmap.Width-4),($bitmap.Height-4)))
$colors=@(foreach($p in $points){$c=$bitmap.GetPixel($p[0],$p[1]);@($c.R,$c.G,$c.B) -join ','})
$graphics.Dispose();$bitmap.Dispose()
ConvertTo-Json -Compress -InputObject $colors
