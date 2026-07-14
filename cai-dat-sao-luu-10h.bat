@echo off
chcp 65001 >nul
title Di Dong 3 Tot - Cai dat lich sao luu 10h sang

:: ===========================================================================
::  DI DONG 3 TOT — CAI DAT LICH SAO LUU TU DONG 10:00 SANG
::  Cach dung: BAM DUP vao file nay. (Tu xin quyen Administrator)
::  Dat file nay o THU MUC GOC du an, canh package.json
:: ===========================================================================

:: ---------- Tu nang quyen Administrator ----------
net session >nul 2>&1
if %errorLevel% neq 0 (
    echo Dang xin quyen Administrator...
    powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
    exit /b
)

cls
echo.
echo  ==========================================================
echo   DI DONG 3 TOT - CAI DAT LICH SAO LUU TU DONG
echo   Chay moi ngay luc 10:00 SANG
echo  ==========================================================
echo.

:: ---------- Xac dinh duong dan ----------
set "PROJECT=%~dp0"
if "%PROJECT:~-1%"=="\" set "PROJECT=%PROJECT:~0,-1%"
set "SCRIPT=%PROJECT%\scripts\backup.ps1"

echo  Du an  : %PROJECT%
echo  Script : %SCRIPT%
echo.

:: ---------- Kiem tra script co ton tai ----------
if not exist "%SCRIPT%" (
    echo  [LOI] Khong tim thay: %SCRIPT%
    echo.
    echo  Hay dat file .bat nay o THU MUC GOC du an,
    echo  va bao dam da co file scripts\backup.ps1
    echo.
    pause
    exit /b 1
)
echo  [OK] Tim thay backup.ps1
echo.

:: ---------- Tao lich chay ----------
echo  Dang tao lich chay...
echo.

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
 "$a = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument ('-NoProfile -ExecutionPolicy Bypass -File \"%SCRIPT%\"'); ^
  $t = New-ScheduledTaskTrigger -Daily -At 10:00; ^
  $s = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 30); ^
  Register-ScheduledTask -TaskName 'HABATO - Sao luu database' -Description 'Sao luu database Di Dong 3 Tot ve o cung' -Action $a -Trigger $t -Settings $s -RunLevel Highest -Force | Out-Null; ^
  Write-Host '  [OK] Da tao lich: 10:00 moi ngay' -ForegroundColor Green"

if %errorLevel% neq 0 (
    echo.
    echo  [LOI] Khong tao duoc lich chay.
    pause
    exit /b 1
)

:: ---------- Chay thu ngay de kiem chung ----------
echo.
echo  Dang chay thu de kiem chung (khong can cho toi 10h)...
echo.
schtasks /Run /TN "HABATO - Sao luu database" >nul 2>&1
timeout /t 25 /nobreak >nul

:: ---------- Bao cao ket qua ----------
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
 "$root = (Select-String -Path '%SCRIPT%' -Pattern '^\s*\$BackupRoot\s*=' | Select-Object -First 1).Line -replace '.*=\s*\"?([^\"]+)\"?.*','$1'; ^
  $root = $root.Trim().Trim('\"'); ^
  Write-Host ''; ^
  Write-Host ('  Noi luu backup: ' + $root) -ForegroundColor Cyan; ^
  $z = Get-ChildItem \"$root\*.zip\" -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending; ^
  if ($z) { ^
    Write-Host ('  Hien co ' + $z.Count + ' ban sao luu:') -ForegroundColor Green; ^
    $z | Select-Object -First 3 | ForEach-Object { Write-Host ('    - ' + $_.Name + '  (' + [math]::Round($_.Length/1KB,1) + ' KB)  ' + $_.LastWriteTime) } ^
  } else { ^
    Write-Host '  [CANH BAO] Chua thay ban sao luu nao!' -ForegroundColor Red; ^
    Write-Host '  Mo file nhat ky de xem loi:' -ForegroundColor Yellow; ^
    Write-Host ('    Get-Content \"' + $root + '\backup.log\" -Tail 20') ^
  }"

echo.
echo  ==========================================================
echo   HOAN TAT
echo.
echo   Tu nay may TU DONG sao luu luc 10:00 SANG moi ngay.
echo   Giu 30 ban gan nhat, tu xoa ban cu.
echo.
echo   May tat luc 10h? Khong sao — da bat "StartWhenAvailable",
echo   Windows se chay bu NGAY KHI BAT MAY len.
echo.
echo   Xem lich:      schtasks /Query /TN "HABATO - Sao luu database"
echo   Chay tay:      schtasks /Run   /TN "HABATO - Sao luu database"
echo   Xoa lich:      schtasks /Delete /TN "HABATO - Sao luu database" /F
echo  ==========================================================
echo.
pause