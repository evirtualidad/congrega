@echo off
setlocal
cd /d "%~dp0"
title Congrega - preparar entorno Android
set "LOG=%~dp0setup-log.txt"
echo Congrega setup %date% %time% > "%LOG%"
echo.
echo ============================================
echo   Congrega - preparar entorno y abrir la app
echo ============================================
echo Carpeta: %CD%
echo.

if not exist "package.json" goto :nopkg

echo [1/5] Permitiendo scripts en PowerShell para tu usuario...
powershell -NoProfile -Command "Set-ExecutionPolicy -Scope CurrentUser RemoteSigned -Force" >> "%LOG%" 2>&1

echo.
echo [2/5] Buscando Java...
set "FOUND_JAVA="
if defined JAVA_HOME if exist "%JAVA_HOME%\bin\java.exe" set "FOUND_JAVA=%JAVA_HOME%"
if defined FOUND_JAVA goto :javaok
if exist "C:\Program Files\Android\Android Studio\jbr\bin\java.exe" set "FOUND_JAVA=C:\Program Files\Android\Android Studio\jbr"
if defined FOUND_JAVA goto :javaok
for /d %%D in ("C:\Program Files\Eclipse Adoptium\jdk-17*") do set "FOUND_JAVA=%%D"
for /d %%D in ("C:\Program Files\Microsoft\jdk-17*") do set "FOUND_JAVA=%%D"
for /d %%D in ("C:\Program Files\Java\jdk-17*") do set "FOUND_JAVA=%%D"
if defined FOUND_JAVA goto :javaok
goto :nojava

:javaok
echo   Usando Java en: %FOUND_JAVA%
set "JAVA_HOME=%FOUND_JAVA%"
set "PATH=%FOUND_JAVA%\bin;%PATH%"
setx JAVA_HOME "%FOUND_JAVA%" >> "%LOG%" 2>&1
java -version 2>> "%LOG%"

echo.
echo [3/5] Buscando el SDK de Android...
set "FOUND_SDK="
if defined ANDROID_HOME if exist "%ANDROID_HOME%\platform-tools\adb.exe" set "FOUND_SDK=%ANDROID_HOME%"
if defined FOUND_SDK goto :sdkok
if exist "%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe" set "FOUND_SDK=%LOCALAPPDATA%\Android\Sdk"
if defined FOUND_SDK goto :sdkok
goto :nosdk

:sdkok
echo   Usando SDK en: %FOUND_SDK%
set "ANDROID_HOME=%FOUND_SDK%"
set "ANDROID_SDK_ROOT=%FOUND_SDK%"
set "PATH=%FOUND_SDK%\platform-tools;%FOUND_SDK%\emulator;%PATH%"
setx ANDROID_HOME "%FOUND_SDK%" >> "%LOG%" 2>&1
setx ANDROID_SDK_ROOT "%FOUND_SDK%" >> "%LOG%" 2>&1

echo.
echo [4/5] Dispositivos Android conectados:
adb devices
adb devices >> "%LOG%" 2>&1

echo.
echo [5/5] Instalando dependencias. La primera vez tarda varios minutos...
call npm install
if errorlevel 1 goto :fail

echo.
echo Compilando e instalando en el emulador. La primera vez tarda bastante...
call npx expo run:android
if errorlevel 1 goto :fail

echo.
echo Listo. Congrega deberia abrirse en tu emulador.
goto :end

:nopkg
echo No encuentro package.json en esta carpeta.
echo Copia este archivo dentro de la carpeta congrega, junto a package.json, y vuelve a abrirlo.
goto :end

:nojava
echo.
echo No encontre Java. Instala el JDK 17 de Eclipse Temurin, gratis:
echo https://adoptium.net/es/temurin/releases/?version=17
echo Elige Windows, x64, instalador .msi, y dejalo con las opciones por defecto.
echo Luego vuelve a abrir este archivo.
echo NO JAVA >> "%LOG%"
goto :end

:nosdk
echo.
echo No encontre el SDK de Android.
echo Abre Android Studio una vez, que lo instala, y vuelve a abrir este archivo.
echo NO SDK >> "%LOG%"
goto :end

:fail
echo.
echo Algo fallo. Copia el mensaje de error de arriba y enviaselo a Claude.
echo FAIL >> "%LOG%"

:end
echo.
pause
endlocal
