@echo off
title SP System - Restart Local
rem Restart local mode: stop backend 8000 / frontend 3000, then start them again.
rem Server mode (8080 / 5173) is not touched - use server\RESTART-Server.bat for that.
call "%~dp0STOP-Local.bat"
call "%~dp0START-Local.bat"
