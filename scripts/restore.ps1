<#
=============================================================================
 DI ĐỘNG 3 TỐT — KHÔI PHỤC DATABASE TỪ BẢN SAO LƯU
=============================================================================
 File: scripts\restore.ps1

 ⚠️⚠️ NGUY HIỂM — script này GHI ĐÈ dữ liệu hiện tại.
      Chỉ chạy khi ĐÃ MẤT dữ liệu và cần lấy lại.

 Cách chạy:
   .\scripts\restore.ps1 -BackupZip "D:\3TotBackup\3tot_2026-07-13_2200.zip"

 KHUYÊN: hãy tập khôi phục thử vào MỘT PROJECT SUPABASE KHÁC (trống) trước.
         Backup chưa từng khôi phục thử = backup chưa chắc dùng được.
=============================================================================
#>

param(
    [Parameter(Mandatory=$true)]
    [string]$BackupZip,

    # Để trống = khôi phục vào chính DB trong .env (NGUY HIỂM)
    # Điền vào = khôi phục sang DB khác (AN TOÀN, dùng để tập)
    [string]$TargetDbUrl = ""
)

$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $PSScriptRoot

if (-not (Test-Path $BackupZip)) { Write-Host "Khong thay file: $BackupZip" -Fg Red; exit 1 }

# ---------- Tìm psql ----------
$Psql = (Get-Command psql.exe -ErrorAction SilentlyContinue)?.Source
if (-not $Psql) {
    $c = Get-ChildItem "C:\Program Files\PostgreSQL\*\bin\psql.exe" -ErrorAction SilentlyContinue | Sort-Object FullName -Descending
    if ($c) { $Psql = $c[0].FullName }
}
if (-not $Psql) { Write-Host "Khong tim thay psql.exe. Cai PostgreSQL truoc." -Fg Red; exit 1 }

# ---------- Lấy chuỗi kết nối ----------
if (-not $TargetDbUrl) {
    Write-Host ""
    Write-Host "  !!! CANH BAO !!!" -Fg Red
    Write-Host "  Ban sap GHI DE database DANG CHAY THAT cua shop." -Fg Red
    Write-Host "  Du lieu hien tai se bi thay the bang du lieu trong ban sao luu." -Fg Red
    Write-Host ""
    $ok = Read-Host "  Go dung chu  KHOI PHUC  de xac nhan"
    if ($ok -ne "KHOI PHUC") { Write-Host "Da huy."; exit 0 }

    $f = @(".env.local",".env") | ForEach-Object { Join-Path $ProjectRoot $_ } | Where-Object { Test-Path $_ } | Select-Object -First 1
    $line = Select-String -Path $f -Pattern '^\s*DIRECT_URL\s*=' | Select-Object -First 1
    $TargetDbUrl = ($line.Line -replace '^\s*DIRECT_URL\s*=\s*','').Trim().Trim('"').Trim("'")
}

# ---------- Giải nén ----------
$tmp = Join-Path $env:TEMP "3tot_restore_$(Get-Random)"
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
Expand-Archive -Path $BackupZip -DestinationPath $tmp -Force
$sql = (Get-ChildItem "$tmp\*.sql" | Select-Object -First 1).FullName
if (-not $sql) { Write-Host "Trong file zip khong co .sql" -Fg Red; exit 1 }

Write-Host "Dang khoi phuc tu: $(Split-Path $sql -Leaf)" -Fg Cyan
& $Psql --dbname="$TargetDbUrl" --file="$sql"

if ($LASTEXITCODE -eq 0) {
    Write-Host "XONG. Da khoi phuc." -Fg Green
} else {
    Write-Host "CO LOI trong qua trinh khoi phuc (ma $LASTEXITCODE). Doc ky log ben tren." -Fg Red
}

Remove-Item $tmp -Recurse -Force
