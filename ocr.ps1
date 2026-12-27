param([string]$ImagePath, [string]$OutputPath)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Storage.Streams, ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapTransform, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.SoftwareBitmap, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
$null = [Windows.Globalization.Language, Windows.Globalization, ContentType=WindowsRuntime]
$null = [Windows.Media.Ocr.OcrResult, Windows.Media.Ocr, ContentType=WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine, Windows.Media.Ocr, ContentType=WindowsRuntime]
$script:asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
} | Select-Object -First 1

function Wait-WindowsOperation($Operation, [type]$ResultType) {
    $task = $script:asTask.MakeGenericMethod($ResultType).Invoke($null, @($Operation))
    try {
        $task.Wait()
    } catch {
        throw "$($ResultType.Name): $($_.Exception.GetBaseException().Message)"
    }
    return $task.Result
}

$stream = [Windows.Storage.Streams.InMemoryRandomAccessStream]::new()
try {
    $png = [System.IO.File]::ReadAllBytes((Resolve-Path -LiteralPath $ImagePath).Path)
    $writer = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForWrite($stream)
    $writer.Write($png, 0, $png.Length)
    $writer.Flush()
    $stream.Seek(0)
    $decoder = Wait-WindowsOperation ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $transform = [Windows.Graphics.Imaging.BitmapTransform]::new()
    $transform.ScaledWidth = $decoder.PixelWidth * 2
    $transform.ScaledHeight = $decoder.PixelHeight * 2
    $bitmap = Wait-WindowsOperation ($decoder.GetSoftwareBitmapAsync(
        [Windows.Graphics.Imaging.BitmapPixelFormat]::Bgra8,
        [Windows.Graphics.Imaging.BitmapAlphaMode]::Premultiplied,
        $transform,
        [Windows.Graphics.Imaging.ExifOrientationMode]::IgnoreExifOrientation,
        [Windows.Graphics.Imaging.ColorManagementMode]::DoNotColorManage)) ([Windows.Graphics.Imaging.SoftwareBitmap])
    try {
        $language = [Windows.Globalization.Language]::new('zh-Hant-TW')
        $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($language)
        $result = Wait-WindowsOperation ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
        $result.Lines.Text | Set-Content -LiteralPath $OutputPath -Encoding UTF8
    } finally {
        $bitmap.Dispose()
    }
} finally {
    $stream.Dispose()
}
