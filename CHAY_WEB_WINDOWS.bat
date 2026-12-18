@echo off
rem Bấm đúp file này để chạy AI Coach trên máy Windows (không cần cài đặt).
chcp 65001 >nul
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\chay_web.ps1"
