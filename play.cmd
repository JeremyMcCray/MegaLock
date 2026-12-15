@echo off
rem Opens the game in its own browser app window instead of a tab.
rem A tab keeps Ctrl+W for itself and closes. An app window offers every key to the page first,
rem and the game swallows Ctrl+W, so sliding (Ctrl) while running (W) is safe.
rem Saves are shared with the tab version as long as it is the same browser and profile.
setlocal
set "PAGE=%~dp0index.html"
set "URL=file:///%PAGE:\=/%"
set "BROWSER="
for %%B in (
  "%ProgramFiles%\Google\Chrome\Application\chrome.exe"
  "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
  "%LocalAppData%\Google\Chrome\Application\chrome.exe"
  "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
  "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
) do if not defined BROWSER if exist %%B set "BROWSER=%%~B"
if not defined BROWSER (
  echo Chrome or Edge was not found, so the game is opening in the default browser.
  echo In a tab Ctrl+W still closes the game unless you press its Fullscreen button first.
  start "" "%PAGE%"
  pause
  exit /b 1
)
start "" "%BROWSER%" --app="%URL%" %*
