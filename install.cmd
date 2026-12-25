@rem One line, with the exits on it: cmd reads this file as it goes, and an update replaces it while it runs. A bare exit /b
@rem gives 0 to whatever started this from outside cmd, so the code is named; install.ps1 ends with 0 or 1 and nothing else.
@powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1" %* && exit /b 0 || exit /b 1
