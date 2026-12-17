@echo off
setlocal
set "ROOT=%~dp0..\.."
cd /d "%ROOT%"
if not exist "package.json" (
  echo ERROR: No se encontro package.json.
  echo Carpeta actual: %CD%
  pause
  exit /b 1
)

title Contaduria - Iniciar servidor
echo.
echo ============================================
echo   Iniciar Contaduria Municipal
echo ============================================
echo Carpeta: %CD%
echo.

echo [1/4] PostgreSQL (Docker)...
call npm run db:up
if errorlevel 1 (
  echo ERROR: Docker no arranco la base. Abra Docker Desktop y reintente.
  pause
  exit /b 1
)

echo Esperando a la base...
timeout /t 8 /nobreak >nul

echo [2/4] hosts de esta PC -^> 127.0.0.1 (si hay permisos)...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$p=Join-Path $env:SystemRoot 'System32\drivers\etc\hosts'; $line='127.0.0.1    contaduria.local'; try { $raw=Get-Content -LiteralPath $p; $pat='^\s*(\d{1,3}(?:\.\d{1,3}){3}|::1)\s+contaduria\.local\s*$'; $out=@(); $did=$false; foreach($l in $raw){ if($l -match $pat){ if(-not $did){ $out+=$line; $did=$true } } else { $out+=$l } }; if(-not $did){ $out+=$line }; Set-Content -LiteralPath $p -Value $out -Encoding ASCII; Write-Host 'OK hosts 127.0.0.1' } catch { Write-Host 'AVISO: no se pudo editar hosts (ejecute fijar-hosts-servidor.ps1 como administrador).' }"

echo [3/4] API (PM2)...
call npx pm2 resurrect >nul 2>&1
call npx pm2 start ecosystem.config.cjs
if errorlevel 1 (
  echo Reintentando arranque PM2...
  call npx pm2 restart contaduria-api --update-env
)
call npx pm2 save

echo [4/4] Esperando puerto 3000...
powershell -NoProfile -Command "for ($i=0; $i -lt 25; $i++) { $t=Test-NetConnection -ComputerName 127.0.0.1 -Port 3000 -WarningAction SilentlyContinue; if ($t.TcpTestSucceeded) { Write-Host 'OK API en puerto 3000'; exit 0 }; Start-Sleep -Seconds 1 }; Write-Host 'AVISO: el puerto 3000 no respondio a tiempo.'; exit 1"
if errorlevel 1 (
  echo Revise: npx pm2 logs contaduria-api
  echo.
  pause
  exit /b 1
)

echo.
echo Abriendo https://contaduria.local:3000
start "" "https://contaduria.local:3000"

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$startup=[Environment]::GetFolderPath('Startup'); $bat='%~f0'; $lnk=Join-Path $startup 'Iniciar Contaduria.lnk'; $s=(New-Object -ComObject WScript.Shell).CreateShortcut($lnk); $s.TargetPath=$bat; $s.WorkingDirectory='%~dp0..\..'; $s.WindowStyle=7; $s.Save(); Write-Host 'OK arranque automatico al iniciar sesion'"

echo.
echo Listo. Deje Docker Desktop con inicio automatico en Windows.
echo.
exit /b 0
