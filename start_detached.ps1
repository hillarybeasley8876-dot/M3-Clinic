# 独立启动 M3-Clinic 后台,detach
$ErrorActionPreference = 'Stop'
$exe = "C:\Users\nieyi\AppData\Local\Programs\Python\Python310\python.exe"
$outlog = "E:\AE-CC托管\M3-Clinic\server.out"
$errlog = "E:\AE-CC托管\M3-Clinic\server.err"
# 杀掉旧进程
Get-NetTCPConnection -LocalPort 8000 -ErrorAction SilentlyContinue | ForEach-Object { try { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue } catch {} }
Start-Sleep -Seconds 1
# 切到 backend 目录,直接调 python main.py(隐含 cwd=这里)
Push-Location "E:\AE-CC托管\M3-Clinic\backend"
try {
    $proc = Start-Process -FilePath $exe -ArgumentList "main.py" `
      -RedirectStandardOutput $outlog -RedirectStandardError $errlog `
      -WindowStyle Hidden -PassThru
    Write-Host "started PID=$($proc.Id) at $(Get-Date -Format o)"
} finally {
    Pop-Location
}
