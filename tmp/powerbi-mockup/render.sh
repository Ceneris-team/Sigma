#!/bin/sh
# Renderiza index.html a vista.png (1440x960 a 2x).
D="C:/Users/COMERCIAL/Desktop/Proyectos/Plataforma_San_Martin/Plataforma_San_Martin/tmp/powerbi-mockup"
"/c/Program Files/Google/Chrome/Application/chrome.exe" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=2 --window-size=1440,960 --virtual-time-budget=9000 --screenshot="$D/vista.png" "file:///$D/index.html" 2>&1 | tail -1
