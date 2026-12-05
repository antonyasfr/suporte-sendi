@echo off
rem Compila o auxiliar usando o compilador que ja vem no Windows (.NET Framework 4).
cd /d "%~dp0"
"%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /optimize+ ^
  /out:SendiAuxiliar.exe ^
  /reference:System.Windows.Forms.dll /reference:System.Drawing.dll /reference:System.Web.Extensions.dll ^
  /reference:System.IO.Compression.dll /reference:System.IO.Compression.FileSystem.dll ^
  SendiAuxiliar.cs
if errorlevel 1 (echo Falhou ao compilar. & exit /b 1)
echo Compilado: %~dp0SendiAuxiliar.exe
