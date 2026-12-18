@echo off
rem Starts SpokeHalo on this PC and opens it in its own window.
start "SpokeHalo" /min powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0desktop\serve.ps1"
