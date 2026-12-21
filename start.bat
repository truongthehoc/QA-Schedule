@echo off
chcp 65001 >nul
title QA Schedule — Khoi dong he thong

set "ROOT_DIR=%~dp0"
if "%ROOT_DIR:~-1%"=="\" set "ROOT_DIR=%ROOT_DIR:~0,-1%"

echo ============================================
echo   THUAN MY - HE THONG XEP LICH LAM VIEC
echo ============================================
echo.

where node >nul 2>nul
if errorlevel 1 (
    echo [LOI] Khong tim thay Node.js. Vui long cai dat Node.js truoc.
    pause
    exit /b 1
)

if not exist "%ROOT_DIR%\server\node_modules" (
    echo [1/3] Dang cai dat thu vien cho Backend...
    pushd "%ROOT_DIR%\server"
    call npm install
    popd
)

if not exist "%ROOT_DIR%\client\node_modules" (
    echo [2/3] Dang cai dat thu vien cho Frontend...
    pushd "%ROOT_DIR%\client"
    call npm install
    popd
)

echo [Backend]  Khoi dong API tai http://localhost:4000 ...
start "QA Schedule - Backend API (4000)" cmd /k "cd /d "%ROOT_DIR%\server" && npm run start"

echo [Frontend] Khoi dong Web tai http://localhost:5173 ...
start "QA Schedule - Frontend Web (5173)" cmd /k "cd /d "%ROOT_DIR%\client" && npm run dev"

echo.
echo Dang cho he thong san sang...
timeout /t 3 /nobreak >nul
start "" "http://localhost:5173"

echo.
echo [OK] Da mo http://localhost:5173
echo De dung he thong, hay chay file stop.bat hoac dong 2 cua so console.
echo.
pause
