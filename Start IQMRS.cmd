@echo off
setlocal
cd /d "%~dp0"
if not exist iqmrs.exe (
  echo This launcher needs the extracted IQMRS Windows package.
  echo For a source checkout, follow the build steps in README.md.
  pause
  exit /b 1
)
if not exist dist\index.html (
  echo Extract the entire ZIP into a writable private folder first.
  pause
  exit /b 1
)
echo IQMRS - keep the server window open. Press Ctrl+C there to stop.
echo Open http://127.0.0.1:3100 if the browser does not launch.
echo First local launch normally creates var\admin.txt and var\operator.txt.
echo For daily sign-in, use Admin then People to create your own administrator profile.
set "IQMRS_BIND=127.0.0.1:3100"
start "IQMRS server" /D "%CD%" "%CD%\iqmrs.exe"
timeout /t 3 >nul
start "" "http://127.0.0.1:3100/"
endlocal
