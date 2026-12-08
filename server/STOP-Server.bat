@echo off
title SP System - Stop
rem Close every SP System window at once (Backend, Frontend, Auto Update) and the hidden server if it runs.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0core\stop-all.ps1"
ping -n 3 127.0.0.1 >nul
