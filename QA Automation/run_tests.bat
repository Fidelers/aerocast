@echo off
chcp 65001 >nul
cd /d "%~dp0"

if not exist reports mkdir reports

echo Запуск QA Automation (Selenium + pytest) против http://localhost:5173 ...
python -m pytest --html=reports/report.html --self-contained-html %*
