<#
=============================================================================
 DI ĐỘNG 3 TỐT — SAO LƯU DATABASE VỀ Ổ CỨNG
=============================================================================
 File: scripts\backup.ps1
 Chạy tay:      .\scripts\backup.ps1
 Chạy tự động:  Windows Task Scheduler (xem HUONG-DAN.md)

 Việc nó làm:
   1. Đọc DIRECT_URL từ .env  (KHÔNG hardcode mật khẩu vào script)
   2. pg_dump toàn bộ database ra file .sql
   3. KIỂM TRA file có dữ liệu thật (chống backup rỗng 0 byte)
   4. Nén lại .zip cho gọn
   5. Xoá bản cũ hơn 30 ngày
   6. Ghi nhật ký

 ⚠️ Sau khi ĐỔI MẬT KHẨU DATABASE: phải sửa .env, script tự đọc lại.
=============================================================================
#>

# ====================== CHỈNH 2 DÒNG NÀY ======================
$BackupRoot = "D:\3TotBackup"        # nơi lưu backup — NÊN để Ổ KHÁC với ổ chứa dự án
$KeepDays   = 30                      # giữ backup bao nhiêu ngày
# =============================================================

$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $PSScriptRoot
$Stamp = Get-Date -Format "yyyy-MM-dd_HHmm"
$LogFile = Join-Path $BackupRoot "backup.log"

function Log($msg) {
    $line = "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] $msg"
    Write-Host $line
    if (Test-Path $BackupRoot) { Add-Content -Path $LogFile -Value $line -Encoding UTF8 }
}

# ---------- 0. Tạo thư mục lưu ----------
New-Item -ItemType Directory -Force -Path $BackupRoot | Out-Null
Log "=== BAT DAU SAO LUU ==="

# ---------- 1. Tìm pg_dump.exe ----------
$PgDump = $null

# Thử trong PATH trước
$cmd = Get-Command pg_dump.exe -ErrorAction SilentlyContinue
if ($cmd) { $PgDump = $cmd.Source }

# Không có thì dò các thư mục cài mặc định (bản mới nhất trước)
if (-not $PgDump) {
    $candidates = Get-ChildItem "C:\Program Files\PostgreSQL\*\bin\pg_dump.exe" -ErrorAction SilentlyContinue |
                  Sort-Object FullName -Descending
    if ($candidates) { $PgDump = $candidates[0].FullName }
}

if (-not $PgDump) {
    Log "LOI: Khong tim thay pg_dump.exe."
    Log "     Cai bang lenh:  winget install -e --id PostgreSQL.PostgreSQL.17"
    Log "     Roi MO LAI PowerShell va chay lai script nay."
    exit 1
}
Log "pg_dump: $PgDump"

# ---------- 2. Đọc DIRECT_URL từ .env ----------
$envFiles = @(".env.local", ".env") | ForEach-Object { Join-Path $ProjectRoot $_ } | Where-Object { Test-Path $_ }
if (-not $envFiles) { Log "LOI: Khong thay file .env trong $ProjectRoot"; exit 1 }

$dbUrl = $null
foreach ($f in $envFiles) {
    $line = Select-String -Path $f -Pattern '^\s*DIRECT_URL\s*=' | Select-Object -First 1
    if ($line) {
        $dbUrl = ($line.Line -replace '^\s*DIRECT_URL\s*=\s*', '').Trim().Trim('"').Trim("'")
        Log "Doc DIRECT_URL tu: $(Split-Path $f -Leaf)"
        break
    }
}

if (-not $dbUrl) {
    Log "LOI: Khong tim thay DIRECT_URL trong .env"
    Log "     (DUNG dung DATABASE_URL - no di qua pgbouncer cong 6543, pg_dump se loi)"
    exit 1
}

if ($dbUrl -notmatch ':5432/') {
    Log "CANH BAO: DIRECT_URL khong phai cong 5432. pg_dump co the that bai."
}

# ---------- 3. Chạy pg_dump ----------
$SqlFile = Join-Path $BackupRoot "3tot_$Stamp.sql"
Log "Dang dump... (co the mat 10-60 giay)"

# --no-owner / --no-privileges: bo phan phan quyen -> khoi phuc de hon
& $PgDump --dbname="$dbUrl" --schema=public --no-owner --no-privileges --file="$SqlFile" 2>&1 | ForEach-Object { Log "  pg_dump: $_" }

if ($LASTEXITCODE -ne 0) {
    Log "LOI: pg_dump that bai (ma loi $LASTEXITCODE)."
    if (Test-Path $SqlFile) { Remove-Item $SqlFile -Force }
    exit 1
}

# ---------- 4. KIỂM TRA file có dữ liệu THẬT ----------
if (-not (Test-Path $SqlFile)) { Log "LOI: Khong tao duoc file."; exit 1 }

$size = (Get-Item $SqlFile).Length
if ($size -lt 10240) {   # duoi 10KB gan nhu chac chan la rong/hong
    Log "LOI: File chi $size byte -> BACKUP HONG. Da xoa."
    Remove-Item $SqlFile -Force
    exit 1
}

# Phai co bang product_units trong file, neu khong la dump thieu
$hasData = Select-String -Path $SqlFile -Pattern 'product_units' -Quiet
if (-not $hasData) {
    Log "LOI: File khong chua bang product_units -> DUMP THIEU. Da xoa."
    Remove-Item $SqlFile -Force
    exit 1
}

Log "OK: $([math]::Round($size/1MB,2)) MB - da xac minh co du lieu"

# ---------- 5. Nén ----------
$ZipFile = Join-Path $BackupRoot "3tot_$Stamp.zip"
Compress-Archive -Path $SqlFile -DestinationPath $ZipFile -Force
Remove-Item $SqlFile -Force
$zipSize = [math]::Round((Get-Item $ZipFile).Length/1MB, 2)
Log "Da nen: $(Split-Path $ZipFile -Leaf) ($zipSize MB)"

# ---------- 6. Xoá bản cũ ----------
$cutoff = (Get-Date).AddDays(-$KeepDays)
$old = Get-ChildItem "$BackupRoot\3tot_*.zip" | Where-Object { $_.LastWriteTime -lt $cutoff }
foreach ($f in $old) {
    Remove-Item $f.FullName -Force
    Log "Xoa ban cu: $($f.Name)"
}

# ---------- 7. Tổng kết ----------
$all = Get-ChildItem "$BackupRoot\3tot_*.zip" | Sort-Object LastWriteTime -Descending
Log "Hien co $($all.Count) ban sao luu. Moi nhat: $($all[0].Name)"
Log "=== XONG ==="
exit 0
