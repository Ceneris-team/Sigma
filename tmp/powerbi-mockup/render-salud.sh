#!/bin/sh
# Une los estilos de index.html con salud-cuerpo.html y renderiza salud.png (1440x1130 a 2x).
D="C:/Users/COMERCIAL/Desktop/Proyectos/Plataforma_San_Martin/Plataforma_San_Martin/tmp/powerbi-mockup"
node -e "
const fs=require('fs'),d=process.argv[1];
const h=fs.readFileSync(d+'/index.html','utf8').split('</head>')[0];
fs.writeFileSync(d+'/salud.html',h+fs.readFileSync(d+'/salud-cuerpo.html','utf8'));" "$D"
"/c/Program Files/Google/Chrome/Application/chrome.exe" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=2 --window-size=1440,1130 --virtual-time-budget=9000 --screenshot="$D/salud.png" "file:///$D/salud.html" 2>&1 | tail -1
