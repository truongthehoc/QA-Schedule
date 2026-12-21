@echo off
chcp 65001 >nul
title QA Schedule — Dung he thong

echo Dang dung QA Schedule (Backend & Frontend)...

taskkill /FI "WINDOWTITLE eq QA Schedule - Backend API (4000)*" /T /F >nul 2>nul
taskkill /FI "WINDOWTITLE eq QA Schedule - Frontend Web (5173)*" /T /F >nul 2>nul

echo [OK] Da gui lenh dung cac cua so he thong.
timeout /t 2 /nobreak >nul
