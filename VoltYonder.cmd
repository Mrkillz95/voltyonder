@echo off
rem Starts VoltYonder on this PC and opens it in its own window.
start "VoltYonder" /min powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0desktop\serve.ps1"
