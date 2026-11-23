"""Construye los HTML de HT-29-T04 a partir de las salidas de la ronda."""
from html import escape
from pathlib import Path
import json
import re

QA = Path(__file__).resolve().parents[1]
EVIDENCIAS = QA / '03_Evidencias/HT-29/HT-29-T04_2026-11-23'
FECHA = '23/11/2026'
BASE = 'jorge · 8bb21fdb + corrección local HT-29-T04'

CSS = """
body{margin:0;font:15px/1.45 Segoe UI,system-ui,sans-serif;color:#172637;background:#f4f6f8}
main{max-width:1050px;margin:auto;padding:20px}article,aside{background:white;padding:20px;margin-bottom:12px}
header{margin:-20px -20px 16px;padding:16px 20px;background:#1f3a5f;color:white}h1{margin:0;font-size:25px}
p{margin:8px 0}header p{margin:3px 0 0}table{width:100%;border-collapse:collapse}
td,th{text-align:left;padding:7px 10px;border-bottom:1px solid #d5dbe1;vertical-align:top}
th{color:#1f3a5f;background:#eaf0f6}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#eef2f6;padding:12px}
"""

def leer(archivo):
    return (EVIDENCIAS / archivo).read_text(encoding='utf-8-sig')

def tabla(titulos, filas):
    cabecera = ''.join(f'<th>{escape(str(x))}</th>' for x in titulos)
    cuerpo = ''.join('<tr>' + ''.join(f'<td>{escape(str(x))}</td>' for x in row) + '</tr>' for row in filas)
    return f'<table><thead><tr>{cabecera}</tr></thead><tbody>{cuerpo}</tbody></table>'

def escribir(archivo, titulo, resumen, contenido, detalle=''):
    html = f"""<!doctype html><html lang="es"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{escape(titulo)}</title><style>{CSS}</style>
<main><article id="captura"><header><h1>{escape(titulo)}</h1><p>HT-29-T04 · {FECHA} · {BASE}</p></header>
<p><strong>{escape(resumen)}</strong></p>{contenido}</article>{detalle}</main></html>"""
    (EVIDENCIAS / archivo).write_text(html, encoding='utf-8')

def fuente(archivo, titulo):
    return f'<aside><h2>{escape(titulo)}</h2><a href="{archivo}">Descargar salida completa</a><pre>{escape(leer(archivo))}</pre></aside>'

def requiere(condicion, mensaje):
    if not condicion:
        raise ValueError(mensaje)

def ci():
    archivo = 'ci.txt'
    log = leer(archivo)
    codigos = re.findall(r'^Escenario (\S+) \| .* \| salida (\d+)$', log, re.M)
    requiere(codigos == [('limpio', '0'), ('duplicado', '1'), ('restaurado', '0')], 'Salidas CI inesperadas')
    lineas_ok = re.findall(r'^Migraciones OK: (\d+) archivos, prefijos únicos y en orden\.$', log, re.M)
    diagnostico = re.search(r'Prefijo 0128 repetido: ([^.]+\.sql, [^.]+\.sql)\.', log)
    requiere(lineas_ok == ['150', '150'] and diagnostico, 'Inventario o diagnóstico incompleto')
    filas = [
        ('Checkout limpio', '0', '150 archivos con prefijos únicos y en orden.'),
        ('SQL de prueba agregado', '1', 'Prefijo 0128 repetido: ' + diagnostico[1]),
        ('SQL de prueba retirado', '0', '150 archivos con prefijos únicos y en orden.'),
    ]
    escribir('ci.html', 'npm · Control de numeración del workflow', 'npm run db:verificar-migraciones · 3 de 3 escenarios con la salida esperada', tabla(['Escenario', 'Código', 'Resultado'], filas), fuente(archivo, 'Salida de npm'))

def postgres():
    primera, segunda, historial = [leer(x) for x in ['migracion.txt', 'migracion-reintento.txt', 'compatibilidad.txt']]
    aplicadas = len(re.findall(r'^  ✓ ', primera, re.M))
    omitidas = len(re.findall(r'^○ .*ya aplicada', segunda, re.M))
    version = re.search(r'PostgreSQL 18\.\d+', primera)
    requiere(version and 'Tablas publicas iniciales: 0' in primera and 'Salida primera corrida: 0' in primera and aplicadas == 150, 'No se confirmó la cadena completa')
    requiere(omitidas == 150 and 'Salida segunda corrida: 0' in segunda and 'Registros en _manual_migrations: 150' in segunda and not re.search(r'^▶ ', segunda, re.M), 'Reintento inesperado')
    requiere(all(x in historial for x in ('14 registros pasados al nombre renumerado', 'Renumeradas registradas: 14', 'Salida actualización: 0', 'Salida invocación con alias: 0', 'Esquema idéntico al de jorge antes de renumerar: True')) and not re.search(r'^▶ ', historial, re.M), 'Compatibilidad de historial incompleta')
    filas = [
        ('Base creada desde template0', 'psql', '0 tablas públicas antes de migrar.'),
        ('Primera ejecución', 'npm run db:migrate', f'{aplicadas} migraciones aplicadas. Salida 0.'),
        ('Segunda ejecución', 'npm run db:migrate / psql', f'{omitidas} omitidas por estar aplicadas. 150 registros. Salida 0.'),
        ('Base con historial anterior', 'npm run db:migrate', '14 nombres trasladados. 0 migraciones reejecutadas. El alias anterior funciona.'),
        ('Comparación de esquema', 'pg_dump --schema-only', 'La huella del esquema coincide con la base creada antes de renumerar.'),
    ]
    detalle = ''.join(fuente(x, t) for x, t in [('migracion.txt','Primera ejecución'),('migracion-reintento.txt','Segunda ejecución'),('compatibilidad.txt','Historial anterior')])
    escribir('postgresql.html', 'PostgreSQL · Primera ejecución y reintento', f'{version[0]} · Clúster local aislado · 150 migraciones desde cero', tabla(['Escenario', 'Comando', 'Resultado'], filas), detalle)

def jest(nombre, configuracion, log):
    archivo = f'jest-{nombre}.json'
    datos = json.loads(leer(archivo))
    pasa, falla, omite = [datos[f'num{k}Tests'] for k in ['Passed','Failed','Pending']]
    requiere(datos['success'] and datos['numTotalTests']==35 and falla==0, f'Regresión con fallos en {configuracion}')
    resumen, pruebas = [], []
    for suite in sorted(datos['testResults'],key=lambda s: s['name']):
        modulo = suite['name'].replace('\\','/').split('/backend/',1)[-1]
        estados = [t['status'] for t in suite['assertionResults']]
        resumen.append((modulo, estados.count('passed'), estados.count('failed'), estados.count('pending') + estados.count('skipped')))
        pruebas.extend((modulo,t['fullName'],t['status']) for t in suite['assertionResults'])
    requiere(sum(row[1] for row in resumen) == pasa and sum(row[3] for row in resumen) == omite, f'Totales de suites inconsistentes en {configuracion}')
    detalle = '<aside><h2>Detalle de las pruebas</h2>' + tabla(['Archivo', 'Prueba', 'Estado de Jest'], pruebas) + '</aside>' + fuente(log, 'Salida de Jest')
    escribir(f'jest-{nombre}.html', f'Jest · {configuracion}', f'{pasa} aprobadas · {falla} fallidas · {omite} omitidas · npm run test:ci', tabla(['Suite', 'Aprobadas', 'Fallidas', 'Omitidas'], resumen), detalle)

def indice():
    archivos = [
        ('CA-01 y CA-03','ci.html','EV-CP-177_captura-ci.png','Control positivo y duplicado'),
        ('CA-02','postgresql.html','EV-CP-176_captura-postgresql.png','Base vacía, reintento y compatibilidad'),
        ('REG','jest-sin-bd.html','EV-CP-178_captura-jest-sin-bd.png','Regresión sin DATABASE_URL'),
        ('REG','jest-con-postgresql.html','EV-CP-178_captura-jest-con-postgresql.png','Regresión con PostgreSQL'),
    ]
    links = ''.join(f'<li>{ca} · {titulo} · <a href="{html}">HTML</a> · <a href="{png}">Captura PNG</a></li>' for ca,html,png,titulo in archivos)
    escribir('evidencia.html', 'HT-29-T04 · Evidencias de QA', '4 de 4 casos aprobados · 3 de 3 criterios cumplidos', f'<ul>{links}</ul><p>El comando del workflow se verificó localmente.</p>')

if __name__ == '__main__':
    ci()
    postgres()
    jest('sin-bd','sin DATABASE_URL','jest.txt')
    jest('con-postgresql','con PostgreSQL local','jest-postgresql.txt')
    indice()
