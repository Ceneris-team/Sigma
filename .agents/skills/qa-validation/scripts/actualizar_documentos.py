#!/usr/bin/env python3
"""actualizar_documentos.py — Actualiza las 6 carpetas QA de un alcance a partir del JSON de datos.

Uso:
  python actualizar_documentos.py --datos <alcance>/_trabajo/{CLAVE}_{HU}_datos.json --alcance backend/qa/sigma [--aplicar]
         [--mapeo mapeo.json] [--sin-plan] [--sin-readme]

Por defecto es EN SECO: muestra el diff por carpeta y no escribe nada. Solo escribe con --aplicar.
Solo librería estándar: edita el XML de los .xlsx/.docx en el sitio (no usa openpyxl, que pierde gráficos),
así conserva estilos, validaciones, formato condicional, gráficos y tablas.

Reglas: columnas por nombre de encabezado (falla si falta una obligatoria y la nombra) · upsert por ID, nunca duplica,
continúa la numeración · no escribe en Portada/Resumen ni en celdas con fórmula · hojas «Fuente …» solo por sincronización ·
respaldo en <alcance>/_local/respaldos/<fecha-hora>/ · verifica releyendo · fuerza recálculo al abrir.
Códigos de salida: 0 OK · 1 datos/plantillas inválidos · 2 libro abierto o falta archivo · 3 verificación fallida.
"""
import argparse, copy, datetime as dt, hashlib, json, os, re, shutil, subprocess, sys, unicodedata, zipfile
import xml.etree.ElementTree as ET

LIMA = dt.timezone(dt.timedelta(hours=-5))
NS_MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
NS_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
NS_PKG = 'http://schemas.openxmlformats.org/package/2006/relationships'
NS_W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
HOJAS_PROTEGIDAS = ('portada', 'resumen')


def norm(s):
    s = unicodedata.normalize('NFD', str(s or '')).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', '', s)


def plano(s):
    return re.sub(r'\*\*(.+?)\*\*', r'\1', str(s if s is not None else ''))


def lst(v):
    if isinstance(v, list):
        return [str(x).strip() for x in v if str(x).strip()]
    return [x.strip() for x in re.split(r'[,;]', str(v or '')) if x.strip()]


# ───────────────────────── mapeo de libros (encabezados por nombre) ─────────────────────────
# campo_json: [alias de encabezado]; "*" delante = columna obligatoria
MAPEO = {
    'casos': {'libro': '02_Casos_de_Prueba/Casos_de_Prueba.xlsx', 'hoja': ['Casos de Prueba'], 'id': 'ID', 'cols': {
        '*id': ['ID'], 'historia': ['Historia'], 'requisito': ['Requisito'], 'tipo': ['Tipo'], 'prioridad': ['Prioridad'],
        'rol': ['Rol / usuario', 'Rol'], 'precondicion': ['Precondición'], 'pasos': ['Pasos'], 'datos': ['Datos de prueba'],
        'esperado': ['Resultado esperado'], '*obtenido': ['Resultado obtenido'], '*estado': ['Estado'], 'defecto': ['Defecto'],
        '*evidencia': ['Evidencia'], '*ejecutado_por': ['Ejecutado por'], '*fecha': ['Fecha'], 'test_automatizado': ['Test automatizado'],
        'entorno': ['Entorno'], '*commit': ['Commit probado'], 'proyecto': ['Proyecto']}},
    'regresion': {'libro': '02_Casos_de_Prueba/Casos_de_Prueba.xlsx', 'hoja': ['Regresión'], 'id': 'ID', 'prefijo': 'RG-', 'cols': {
        '*id': ['ID'], '*caso': ['Caso', 'Caso de prueba', 'CP'], 'historia': ['Historia'], 'requisito': ['Requisito'],
        'descripcion': ['Descripción', 'Escenario'], 'test_automatizado': ['Test automatizado'], 'estado': ['Último resultado', 'Estado'],
        'fecha': ['Fecha', 'Última ejecución'], 'commit': ['Commit probado', 'Commit']}},
    'evidencias': {'libro': '03_Evidencias/Registro_de_Evidencias.xlsx', 'hoja': ['Registro de Evidencias', 'Evidencias', 'Registro'], 'id': 'ID', 'cols': {
        '*id': ['ID', 'ID evidencia'], '*caso': ['Caso'], 'historia': ['Historia'], 'tipo': ['Tipo'], 'que_muestra': ['Qué muestra'],
        '*nombre': ['Nombre de archivo'], '*ubicacion': ['Ubicación'], 'capturado_por': ['Capturado por'],
        'fecha_hora': ['Fecha y hora (Lima)', 'Fecha y hora'], 'kb': ['Tamaño (KB)'], '*sha256': ['SHA-256'], 'commit': ['Commit probado'],
        'estado': ['Estado'], 'resultado_caso': ['Resultado del caso'], 'por_que_fallo': ['Por qué falló', 'Por qué falló (si falló)']}},
    'defectos': {'libro': '04_Defectos/Registro_de_Defectos.xlsx', 'hoja': ['Defectos'], 'id': 'ID', 'cols': {
        '*id': ['ID'], 'titulo': ['Título', 'Defecto', 'Resumen', 'Descripción'], 'jira': ['Ticket Jira', 'Jira', 'Clave Jira', 'Bug'],
        'historia': ['Historia'], 'caso': ['Caso', 'Casos'], 'requisito': ['Requisito'], 'modulo': ['Módulo'], '*severidad': ['Severidad'],
        'prioridad': ['Prioridad'], '*estado': ['Estado'], 'bloquea': ['Bloquea cierre', 'Bloquea'], 'fecha_deteccion': ['Fecha detección', 'Fecha de detección', 'Fecha'],
        'fecha_cierre': ['Fecha cierre', 'Fecha de cierre'], 'reprueba': ['Reprueba'], 'reportado_por': ['Reportado por'], 'commit': ['Commit probado', 'Commit']}},
    'observaciones': {'libro': '04_Defectos/Registro_de_Defectos.xlsx', 'hoja': ['Observaciones'], 'id': 'ID', 'cols': {
        '*id': ['ID'], '*texto': ['Observación', 'Descripción'], 'tipo': ['Tipo'], 'decide': ['Decide', 'Responsable'],
        'historia': ['Historia'], 'estado': ['Estado'], 'fecha': ['Fecha']}},
    'pendientes': {'libro': '04_Defectos/Registro_de_Defectos.xlsx', 'hoja': ['Pendientes de entrega'], 'id': 'ID', 'opcional': True, 'cols': {
        '*id': ['ID'], '*descripcion': ['Pendiente', 'Descripción', 'Qué falta'], 'historia': ['Historia'], 'responsable': ['Responsable'],
        'bloquea': ['Bloquea', 'Bloquea cierre', '¿Bloquea el cierre?'], 'vinculo': ['Vínculo', 'Ticket']}},
    'rondas': {'libro': '04_Defectos/Registro_de_Defectos.xlsx', 'hoja': ['Historial de rondas'], 'id': ('Ronda', 'Historia'), 'cols': {
        '*ronda': ['Ronda'], '*historia': ['Historia'], 'fecha': ['Fecha'], 'commit': ['Commit', 'Commit probado'], 'ejecutados': ['Ejecutados', 'Casos ejecutados'],
        'aprobados': ['Aprobados'], 'fallidos': ['Fallidos'], 'bloqueados': ['Bloqueados'], 'def_nuevos': ['Defectos nuevos'],
        'def_cerrados': ['Defectos cerrados'], 'obs_nuevas': ['Observaciones nuevas'], 'evidencias': ['Evidencias']}},
    'rtm': {'libro': '05_Matriz_Trazabilidad_RTM/Matriz_de_Trazabilidad_RTM.xlsx', 'hoja': ['RTM'], 'id': 'ID Requisito', 'cols': {
        '*id': ['ID Requisito'], '*texto': ['Requisito del cliente'], 'origen': ['Origen'], '*historia': ['Historia'], 'backlog': ['ID en backlog'],
        'prioridad': ['Prioridad'], '*casos': ['Casos que lo cubren'], '*estado': ['Estado de ejecución'], 'defectos': ['Defectos'],
        'observacion': ['Observación'], 'regresion': ['Casos de regresión']}},
    'historias': {'libro': '05_Matriz_Trazabilidad_RTM/Matriz_de_Trazabilidad_RTM.xlsx', 'hoja': ['Historias'], 'id': 'Historia', 'cols': {
        '*id': ['Historia'], 'clave': ['ID en backlog', 'Clave', 'Ticket'], 'titulo': ['Título', 'Nombre'], 'estado_tablero': ['Estado en tablero'],
        'subtareas': ['Subtareas'], 'requisitos': ['Requisitos'], 'veredicto': ['Veredicto'], 'codigo_en_dev': ['Código en dev']}},
}


# ───────────────────────── XLSX: edición XML en sitio ─────────────────────────
def col2n(c):
    n = 0
    for ch in c:
        n = n * 26 + ord(ch) - 64
    return n


def n2col(n):
    s = ''
    while n:
        n, r = divmod(n - 1, 26)
        s = chr(65 + r) + s
    return s


def split_ref(r):
    m = re.match(r'([A-Z]+)(\d+)$', r)
    return m.group(1), int(m.group(2))


def registrar_ns(xml_text):
    for pref, uri in re.findall(r'xmlns(?::(\w+))?="([^"]+)"', xml_text[:5000]):
        try:
            ET.register_namespace(pref or '', uri)
        except ValueError:
            pass


def shift_formula(f, delta):
    out, i = [], 0
    for parte in re.split(r'("(?:[^"]|"")*"|\'(?:[^\']|\'\')*\'!)', f):
        if parte.startswith('"') or parte.endswith("'!"):
            out.append(parte)
            continue
        out.append(re.sub(r'(?<![A-Za-z0-9_.$])(\$?)([A-Z]{1,3})(\$?)(\d+)(?![\d(A-Za-z_])',
                          lambda m: m.group(0) if m.group(3) else f'{m.group(1)}{m.group(2)}{int(m.group(4)) + delta}', parte))
    return ''.join(out)


class Libro:
    def __init__(self, ruta):
        self.ruta = ruta
        with zipfile.ZipFile(ruta) as z:
            self.infos = z.infolist()
            self.data = {i.filename: z.read(i.filename) for i in self.infos}
        self.modificados = set()
        wb = self.data['xl/workbook.xml'].decode('utf8')
        rels = self.data['xl/_rels/workbook.xml.rels'].decode('utf8')
        rmap = {m.group(1): m.group(2) for m in re.finditer(r'<Relationship[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"', rels)}
        rmap.update({m.group(2): m.group(1) for m in re.finditer(r'<Relationship[^>]*Target="([^"]+)"[^>]*Id="([^"]+)"', rels)})
        self.hojas = {}
        for m in re.finditer(r'<sheet\b[^>]*/>', wb):
            tag = m.group(0)
            nombre = re.search(r'name="([^"]*)"', tag).group(1)
            rid = re.search(r'r:id="([^"]*)"', tag).group(1)
            t = rmap[rid].lstrip('/')
            self.hojas[ET.fromstring(f'<x a="{nombre}"/>').get('a')] = t if t.startswith('xl/') else 'xl/' + t
        self.ss = []
        if 'xl/sharedStrings.xml' in self.data:
            root = ET.fromstring(self.data['xl/sharedStrings.xml'])
            for si in root.findall(f'{{{NS_MAIN}}}si'):
                self.ss.append(''.join(t.text or '' for t in si.iter(f'{{{NS_MAIN}}}t')))
        self._fechas = self._estilos_fecha()
        self._cache = {}

    def _estilos_fecha(self):
        if 'xl/styles.xml' not in self.data:
            return set()
        root = ET.fromstring(self.data['xl/styles.xml'])
        custom = {int(n.get('numFmtId')): n.get('formatCode', '') for n in root.iter(f'{{{NS_MAIN}}}numFmt')}
        xfs = root.find(f'{{{NS_MAIN}}}cellXfs')
        res = set()
        for i, xf in enumerate(xfs if xfs is not None else []):
            nf = int(xf.get('numFmtId', 0))
            code = re.sub(r'"[^"]*"|\[[^\]]*\]', '', custom.get(nf, '')).lower()
            if 14 <= nf <= 22 or 45 <= nf <= 47 or ('d' in code and 'y' in code) or ('yy' in code):
                res.add(i)
        return res

    def hoja(self, nombre):
        if nombre in self._cache:
            return self._cache[nombre]
        h = Hoja(self, nombre, self.hojas[nombre])
        self._cache[nombre] = h
        return h

    def guardar(self, destino):
        for h in self._cache.values():
            if h.cambiada:
                h.volcar()
        wb = self.data['xl/workbook.xml'].decode('utf8')
        if 'fullCalcOnLoad' not in wb:
            if '<calcPr' in wb:
                wb = re.sub(r'<calcPr\b', '<calcPr fullCalcOnLoad="1"', wb, count=1)
            else:
                wb = re.sub(r'(</sheets>(?:\s*<definedNames>.*?</definedNames>)?)', r'\1<calcPr fullCalcOnLoad="1"/>', wb, count=1, flags=re.S)
            self.data['xl/workbook.xml'] = wb.encode('utf8')
        tmp = destino + '.tmp'
        with zipfile.ZipFile(tmp, 'w', zipfile.ZIP_DEFLATED) as z:
            for i in self.infos:
                z.writestr(i, self.data[i.filename], compress_type=zipfile.ZIP_DEFLATED)
        os.replace(tmp, destino)


class Hoja:
    def __init__(self, libro, nombre, parte):
        self.libro, self.nombre, self.parte = libro, nombre, parte
        self.xml = libro.data[parte].decode('utf8')
        self.cambiada = False
        m = re.search(r'<sheetData\s*/>|<sheetData\b[^>]*>.*?</sheetData>', self.xml, re.S)
        self.span = m.span()
        frag = m.group(0)
        raiz = re.search(r'<worksheet\b[^>]*>', self.xml).group(0)
        registrar_ns(raiz)
        decl = ' '.join(re.findall(r'xmlns(?::\w+)?="[^"]+"', raiz))
        self.sd = ET.fromstring(f'<envoltura {decl}>{frag}</envoltura>')[0]
        self.filas = {int(r.get('r')): r for r in self.sd.findall(f'{{{NS_MAIN}}}row')}
        self.formulas_compartidas = {}
        for r in self.filas.values():
            for c in r.findall(f'{{{NS_MAIN}}}c'):
                f = c.find(f'{{{NS_MAIN}}}f')
                if f is not None and f.get('t') == 'shared' and f.text:
                    self.formulas_compartidas[f.get('si')] = (f.text, split_ref(c.get('r'))[1])

    # lectura
    def celda(self, col, fila):
        r = self.filas.get(fila)
        if r is None:
            return None
        for c in r.findall(f'{{{NS_MAIN}}}c'):
            if c.get('r') == f'{col}{fila}':
                return c
        return None

    def valor(self, col, fila):
        c = self.celda(col, fila)
        if c is None:
            return ''
        t = c.get('t')
        if t == 'inlineStr':
            return ''.join(x.text or '' for x in c.iter(f'{{{NS_MAIN}}}t'))
        v = c.find(f'{{{NS_MAIN}}}v')
        if v is None or v.text is None:
            return ''
        if t == 's':
            return self.libro.ss[int(v.text)]
        if t in (None, 'n') and int(c.get('s', 0)) in self.libro._fechas:
            try:
                return (dt.date(1899, 12, 30) + dt.timedelta(days=float(v.text))).isoformat()
            except ValueError:
                return v.text
        return v.text

    def tiene_formula(self, col, fila):
        c = self.celda(col, fila)
        return c is not None and c.find(f'{{{NS_MAIN}}}f') is not None

    def encabezados(self, requeridos):
        mejor, fila_h = {}, None
        for n in sorted(self.filas)[:25]:
            enc = {}
            for c in self.filas[n].findall(f'{{{NS_MAIN}}}c'):
                col = split_ref(c.get('r'))[0]
                v = self.valor(col, n)
                if v:
                    enc[norm(v)] = col
            if sum(1 for a in requeridos if norm(a) in enc) > sum(1 for a in requeridos if norm(a) in mejor):
                mejor, fila_h = enc, n
        return mejor, fila_h

    # escritura
    def poner(self, col, fila, valor, estilo=None):
        if self.tiene_formula(col, fila):
            return 'formula'
        r = self.filas.get(fila)
        if r is None:
            r = ET.Element(f'{{{NS_MAIN}}}row', {'r': str(fila)})
            self.filas[fila] = r
            pos = [i for i, x in enumerate(list(self.sd)) if int(x.get('r')) < fila]
            self.sd.insert(pos[-1] + 1 if pos else 0, r)
        c = self.celda(col, fila)
        if c is None:
            c = ET.Element(f'{{{NS_MAIN}}}c', {'r': f'{col}{fila}'})
            hermanas = r.findall(f'{{{NS_MAIN}}}c')
            idx = sum(1 for x in hermanas if col2n(split_ref(x.get('r'))[0]) < col2n(col))
            r.insert(idx, c)
            if estilo is not None:
                c.set('s', estilo)
        for h in list(c):
            c.remove(h)
        c.attrib.pop('t', None)
        s = int(c.get('s', 0))
        if valor is None or valor == '':
            pass
        elif isinstance(valor, (int, float)) and not isinstance(valor, bool):
            ET.SubElement(c, f'{{{NS_MAIN}}}v').text = repr(valor) if isinstance(valor, float) else str(valor)
        elif s in self.libro._fechas and re.match(r'^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$', str(valor)):
            d = dt.datetime.fromisoformat(str(valor))
            serial = (d - dt.datetime(1899, 12, 30)).total_seconds() / 86400
            ET.SubElement(c, f'{{{NS_MAIN}}}v').text = ('%d' % serial) if serial == int(serial) else ('%.6f' % serial)
        else:
            c.set('t', 'inlineStr')
            t = ET.SubElement(ET.SubElement(c, f'{{{NS_MAIN}}}is'), f'{{{NS_MAIN}}}t')
            t.text = str(valor)
            t.set('{http://www.w3.org/XML/1998/namespace}space', 'preserve')
        self.cambiada = True
        return 'ok'

    def copiar_formulas(self, origen, destino):
        """Extiende las fórmulas de la fila origen a la fila destino (columnas calculadas)."""
        r = self.filas.get(origen)
        if r is None:
            return
        for c in r.findall(f'{{{NS_MAIN}}}c'):
            f = c.find(f'{{{NS_MAIN}}}f')
            if f is None:
                continue
            col = split_ref(c.get('r'))[0]
            if f.text:
                texto, base = f.text, origen
            elif f.get('t') == 'shared' and f.get('si') in self.formulas_compartidas:
                texto, base = self.formulas_compartidas[f.get('si')]
            else:
                continue
            if self.celda(col, destino) is None:
                self.poner(col, destino, '', c.get('s'))
            nc = self.celda(col, destino)
            for h in list(nc):
                nc.remove(h)
            nc.attrib.pop('t', None)
            ET.SubElement(nc, f'{{{NS_MAIN}}}f').text = shift_formula(texto, destino - base)
            self.cambiada = True

    def volcar(self):
        frag = ET.tostring(self.sd, encoding='unicode')
        xml = self.xml[:self.span[0]] + frag + self.xml[self.span[1]:]
        maxf = max(self.filas) if self.filas else 1
        xml = re.sub(r'(<dimension ref="[A-Z]+\d+:[A-Z]+)(\d+)(")', lambda m: f'{m.group(1)}{max(int(m.group(2)), maxf)}{m.group(3)}', xml, count=1)
        if getattr(self, 'ultimo_original', None) and maxf > self.ultimo_original:
            def ext(m):
                rangos = []
                for rg in m.group(2).split():
                    mm = re.match(r'([A-Z]+\d+):([A-Z]+)(\d+)$', rg)
                    rangos.append(f'{mm.group(1)}:{mm.group(2)}{maxf}' if mm and int(mm.group(3)) == self.ultimo_original else rg)
                return f'{m.group(1)}{" ".join(rangos)}"'
            xml = re.sub(r'(sqref=")([^"]+)"', ext, xml)
            self._extender_tablas(maxf)
        self.libro.data[self.parte] = xml.encode('utf8')
        self.libro.modificados.add(self.nombre)

    def _extender_tablas(self, maxf):
        rels = 'xl/worksheets/_rels/' + os.path.basename(self.parte) + '.rels'
        if rels not in self.libro.data:
            return
        for tgt in re.findall(r'Target="([^"]*tables/[^"]+)"', self.libro.data[rels].decode('utf8')):
            parte = os.path.normpath(os.path.join(os.path.dirname(self.parte), tgt)).replace('\\', '/').lstrip('/')
            if parte not in self.libro.data:
                continue
            t = self.libro.data[parte].decode('utf8')
            def ext(m):
                return f'{m.group(1)}{maxf}"' if int(m.group(2)) == self.ultimo_original else m.group(0)
            t = re.sub(r'(ref="[A-Z]+\d+:[A-Z]+)(\d+)"', ext, t)
            self.libro.data[parte] = t.encode('utf8')


# ───────────────────────── upsert genérico ─────────────────────────
class ErrorPlantilla(Exception):
    pass


def resolver_hoja(libro, spec, clave):
    candidatos = [h for h in libro.hojas if norm(h) in {norm(x) for x in spec['hoja']}]
    if not candidatos:
        req = [a[0] for k, a in spec['cols'].items() if k.startswith('*')]
        for h in libro.hojas:
            if norm(h).startswith(HOJAS_PROTEGIDAS) or norm(h).startswith('fuente'):
                continue
            enc, _ = libro.hoja(h).encabezados(req)
            if all(norm(r) in enc for r in req):
                candidatos = [h]
                break
    if not candidatos:
        if spec.get('opcional'):
            return None
        raise ErrorPlantilla(f'{os.path.basename(libro.ruta)}: no se encontró la hoja «{spec["hoja"][0]}» ({clave})')
    nombre = candidatos[0]
    if norm(nombre).startswith(HOJAS_PROTEGIDAS):
        raise ErrorPlantilla(f'Hoja protegida «{nombre}»: no se escribe')
    return nombre


def mapear_columnas(hoja, spec):
    todos = [a for al in spec['cols'].values() for a in al]
    enc, fila_h = hoja.encabezados(todos)
    cols, faltan = {}, []
    for campo, alias in spec['cols'].items():
        oblig = campo.startswith('*')
        campo = campo.lstrip('*')
        col = next((enc[norm(a)] for a in alias if norm(a) in enc), None)
        if col:
            cols[campo] = col
        elif oblig:
            faltan.append(alias[0])
    if faltan:
        raise ErrorPlantilla(f'«{hoja.nombre}» ({os.path.basename(hoja.libro.ruta)}): faltan columnas obligatorias: {", ".join(faltan)}')
    return cols, fila_h


def upsert(libro, clave, filas, diff, aplicar):
    """filas: lista de dict campo→valor; la clave de cada fila es 'id' o la tupla de campos de spec['id']."""
    spec = MAPEO[clave]
    nombre = resolver_hoja(libro, spec, clave)
    if nombre is None:
        if filas:
            diff.append(('AVISO', libro.ruta, clave, '-', f'no existe la hoja «{spec["hoja"][0]}»; {len(filas)} fila(s) sin registrar'))
        return
    h = libro.hoja(nombre)
    cols, fila_h = mapear_columnas(h, spec)
    claves = spec['id'] if isinstance(spec['id'], tuple) else None
    campos_clave = [norm(x) for x in claves] if claves else ['id']
    campos_clave = [next(k.lstrip('*') for k, al in spec['cols'].items() if norm(al[0]) == c) if c != 'id' else 'id' for c in campos_clave]
    def key_de(n):
        return tuple(str(h.valor(cols[c], n)).strip() for c in campos_clave)
    existentes, ultimo = {}, fila_h
    for n in sorted(x for x in h.filas if x > fila_h):
        k = key_de(n)
        if any(k):
            existentes[k] = n
            ultimo = n
    h.ultimo_original = ultimo
    # numeración automática (RG-nnn) si la fila no trae id
    pref = spec.get('prefijo')
    if pref:
        nums = [int(m.group(1)) for k in existentes for m in [re.match(re.escape(pref) + r'(\d+)$', k[0])] if m]
        sig = max(nums, default=0) + 1
        por_caso = {str(h.valor(cols['caso'], n)): k[0] for k, n in existentes.items()} if 'caso' in cols else {}
        for f in filas:
            if not f.get('id'):
                f['id'] = por_caso.get(f.get('caso')) or f'{pref}{sig:03d}'
                if f['id'] == f'{pref}{sig:03d}':
                    sig += 1
    vistos = set()
    for f in filas:
        k = tuple(str(f.get(c, '')).strip() for c in campos_clave)
        if k in vistos:
            raise ErrorPlantilla(f'{clave}: clave duplicada en los datos {k}')
        vistos.add(k)
        if k in existentes:
            n = existentes[k]
            cambios = {}
            for campo, v in f.items():
                if campo not in cols or v is None:
                    continue
                antes = str(h.valor(cols[campo], n))
                if antes != str(v):
                    if h.tiene_formula(cols[campo], n):
                        diff.append(('OMITE', libro.ruta, nombre, ' / '.join(k), f'{campo}: celda con fórmula'))
                        continue
                    cambios[campo] = (antes, v)
            if cambios:
                diff.append(('ACTUALIZA', libro.ruta, nombre, ' / '.join(k), '; '.join(f'{c}: «{a}» → «{b}»' for c, (a, b) in cambios.items())))
                if aplicar:
                    for c, (_, b) in cambios.items():
                        h.poner(cols[c], n, b)
        else:
            ultimo += 1
            diff.append(('ALTA', libro.ruta, nombre, ' / '.join(k), f'fila {ultimo}: ' + '; '.join(f'{c}={str(v)[:40]}' for c, v in f.items() if c in cols and v not in (None, ''))))
            if aplicar:
                plantilla = h.ultimo_original if h.ultimo_original > fila_h else None
                for campo, col in cols.items():
                    est = h.celda(col, plantilla).get('s') if plantilla and h.celda(col, plantilla) is not None else None
                    h.poner(col, ultimo, f.get(campo, ''), est)
                if plantilla:
                    h.copiar_formulas(plantilla, ultimo)
                    for c in h.filas[plantilla].findall(f'{{{NS_MAIN}}}c'):  # estilos de columnas sin dato
                        col = split_ref(c.get('r'))[0]
                        if h.celda(col, ultimo) is None and c.get('s'):
                            h.poner(col, ultimo, '', c.get('s'))
                    for a in ('s', 'customFormat', 'ht', 'customHeight'):
                        if h.filas[plantilla].get(a):
                            h.filas[ultimo].set(a, h.filas[plantilla].get(a))
                existentes[k] = ultimo
    return h, cols, existentes


# ───────────────────────── DOCX: plan de pruebas ─────────────────────────
def w(tag):
    return f'{{{NS_W}}}{tag}'


def texto(el):
    return ''.join(t.text or '' for t in el.iter(w('t')))


def poner_texto(el, valor):
    ts = list(el.iter(w('t')))
    if not ts:
        p = el if el.tag == w('p') else el.find(f'.//{w("p")}')
        r = ET.SubElement(p, w('r'))
        ts = [ET.SubElement(r, w('t'))]
    ts[0].text = str(valor)
    ts[0].set('{http://www.w3.org/XML/1998/namespace}space', 'preserve')
    for t in ts[1:]:
        t.text = ''


def es_titulo(p):
    st = p.find(f'{w("pPr")}/{w("pStyle")}')
    if st is not None and re.search(r'heading|ttulo|titulo|title', st.get(w('val'), ''), re.I):
        return True
    return p.find(f'{w("pPr")}/{w("outlineLvl")}') is not None


def actualizar_plan(ruta_actual, ruta_nueva, D, diff, aplicar):
    M = D['meta']
    with zipfile.ZipFile(ruta_actual) as z:
        infos = z.infolist()
        data = {i.filename: z.read(i.filename) for i in infos}
    xml = data['word/document.xml'].decode('utf8')
    raiz = re.search(r'<w:document\b[^>]*>', xml).group(0)
    registrar_ns(raiz)
    m = re.search(r'<w:body>.*</w:body>', xml, re.S)
    decl = ' '.join(re.findall(r'xmlns(?::\w+)?="[^"]+"', raiz))
    body = ET.fromstring(f'<envoltura {decl}>{m.group(0)}</envoltura>')[0]
    v_ant = re.search(r'_v(\d+\.\d+)\.docx$', ruta_actual).group(1)
    v_new = re.search(r'_v(\d+\.\d+)\.docx$', ruta_nueva).group(1)
    fecha = dt.date.fromisoformat(M['fecha']).strftime('%d/%m/%Y')
    pl = D.get('plan', {})
    etiqueta = f"{M['hu']} ({M['clave']})"
    faltan = []
    # 1) Versión y fecha
    hechos = 0
    for tr in body.iter(w('tr')):
        celdas = tr.findall(w('tc'))
        if len(celdas) >= 2:
            k = norm(texto(celdas[0]))
            if k in ('version', 'versiondeldocumento'):
                poner_texto(celdas[1], v_new); hechos += 1
            elif k in ('fecha', 'fechadeactualizacion', 'ultimaactualizacion'):
                poner_texto(celdas[1], f"{fecha} · Sprint {M.get('sprint', '')} · {M['hu']}"); hechos += 1
    for p in body.iter(w('p')):
        tx = texto(p)
        if re.search(r'versi[oó]n\s*:?\s*v?' + re.escape(v_ant), tx, re.I):
            poner_texto(p, re.sub(re.escape(v_ant), v_new, tx)); hechos += 1
    if not hechos:
        faltan.append('campo «Versión» (fila de tabla «Versión | x.y» o texto «Versión: x.y»)')
    # historial de versiones (si existe): agrega fila copiando la última
    for tbl in body.iter(w('tbl')):
        filas = tbl.findall(w('tr'))
        if len(filas) < 2:
            continue
        enc = [norm(texto(c)) for c in filas[0].findall(w('tc'))]
        if 'version' in enc and ('fecha' in enc or any(e.startswith('descrip') or e.startswith('cambio') for e in enc)):
            if not any(norm(texto(f.findall(w('tc'))[enc.index('version')])) == norm(v_new) for f in filas[1:]):
                nueva = copy.deepcopy(filas[-1])
                for i, c in enumerate(nueva.findall(w('tc'))):
                    e = enc[i] if i < len(enc) else ''
                    poner_texto(c, v_new if e == 'version' else fecha if e == 'fecha' else M.get('responsable_qa', '') if e.startswith('autor') or e.startswith('responsable')
                                else f"Sprint {M.get('sprint', '')}: QA de {etiqueta} ronda {M.get('ronda', 1)} · {D['_veredicto']}")
                tbl.append(nueva)
            break
    # 2) Resumen por HU
    tabla_hu = None
    for tbl in body.iter(w('tbl')):
        filas = tbl.findall(w('tr'))
        if filas:
            enc = [norm(texto(c)) for c in filas[0].findall(w('tc'))]
            if 'hu' in enc[:1] or 'historia' in enc[:1]:
                if {'nivel', 'resultado'} <= set(enc):
                    tabla_hu = (tbl, enc)
                    break
    if tabla_hu is None:
        faltan.append('tabla «Resumen por HU» (encabezados HU, Nivel, Herramienta, Entorno, Pruebas, Resultado)')
    else:
        tbl, enc = tabla_hu
        vals = {'hu': etiqueta, 'historia': etiqueta, 'nivel': M.get('nivel', ''), 'herramienta': pl.get('herramienta', ''),
                'entorno': pl.get('entorno', ''), 'pruebas': pl.get('pruebas', ''), 'resultado': D['_veredicto']}
        filas = tbl.findall(w('tr'))
        fila = next((f for f in filas[1:] if norm(texto(f.findall(w('tc'))[0])).startswith(norm(M['hu']))), None)
        if fila is None and len(filas) >= 2:
            fila = copy.deepcopy(filas[-1]); tbl.append(fila)
        for i, c in enumerate(fila.findall(w('tc'))):
            if i < len(enc) and enc[i] in vals:
                poner_texto(c, vals[enc[i]])
    # 3) párrafo de resultados y 4) entrada de alcance
    hijos = list(body)
    def seccion(pal):
        for i, el in enumerate(hijos):
            if el.tag == w('p') and es_titulo(el) and pal in norm(texto(el)):
                j = i + 1
                while j < len(hijos) and not (hijos[j].tag == w('p') and es_titulo(hijos[j])) and hijos[j].tag != w('sectPr'):
                    j += 1
                return i, j
        return None
    for pal, txt in (('resultados', pl.get('parrafo_resultados')), ('alcance', pl.get('alcance'))):
        if not txt:
            continue
        sec = seccion(pal)
        if not sec:
            faltan.append(f'título de sección «{pal.capitalize()}»')
            continue
        i, j = sec
        existente = next((hijos[k] for k in range(i + 1, j) if hijos[k].tag == w('p') and norm(texto(hijos[k])).startswith(norm(M['hu']))), None)
        if existente is not None:
            poner_texto(existente, plano(txt))
        else:
            modelo = next((hijos[k] for k in range(j - 1, i, -1) if hijos[k].tag == w('p') and texto(hijos[k]).strip()), None)
            p = ET.Element(w('p'))
            if modelo is not None and modelo.find(w('pPr')) is not None:
                p.append(copy.deepcopy(modelo.find(w('pPr'))))
            r = ET.SubElement(p, w('r'))
            if modelo is not None and modelo.find(f'{w("r")}/{w("rPr")}') is not None:
                r.append(copy.deepcopy(modelo.find(f'{w("r")}/{w("rPr")}')))
            t = ET.SubElement(r, w('t')); t.text = plano(txt)
            t.set('{http://www.w3.org/XML/1998/namespace}space', 'preserve')
            body.insert(list(body).index(hijos[j - 1]) + 1, p)
            hijos = list(body)
    if faltan:
        raise ErrorPlantilla(f'{os.path.basename(ruta_actual)}: no se encontró: ' + '; '.join(faltan))
    diff.append(('NUEVA VERSIÓN', ruta_nueva, 'Plan', f'v{v_ant} → v{v_new}', f'versión/fecha, Resumen por HU ({etiqueta}), párrafo de resultados y alcance'))
    if aplicar:
        nuevo = xml[:m.start()] + ET.tostring(body, encoding='unicode') + xml[m.end():]
        data['word/document.xml'] = nuevo.encode('utf8')
        with zipfile.ZipFile(ruta_nueva, 'w', zipfile.ZIP_DEFLATED) as z:
            for i in infos:
                z.writestr(i, data[i.filename], compress_type=zipfile.ZIP_DEFLATED)


# ───────────────────────── principal ─────────────────────────
def abierto_en_excel(ruta):
    lock = os.path.join(os.path.dirname(ruta), '~$' + os.path.basename(ruta))
    if os.path.exists(lock):
        return True
    if os.name == 'nt':
        try:
            fd = os.open(ruta, os.O_RDWR); os.close(fd)
        except PermissionError:
            return True
    return False


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--datos', required=True)
    ap.add_argument('--alcance', required=True)
    ap.add_argument('--aplicar', action='store_true')
    ap.add_argument('--mapeo', help='JSON que sobrescribe MAPEO (alias de hojas/columnas)')
    ap.add_argument('--sin-plan', action='store_true')
    ap.add_argument('--sin-readme', action='store_true')
    a = ap.parse_args()
    ALC = os.path.abspath(a.alcance)
    try:
        D = json.load(open(a.datos, encoding='utf-8'))
    except Exception as e:
        print(f'ERROR: no se pudo leer el JSON: {e}'); return 1
    if a.mapeo:
        for k, v in json.load(open(a.mapeo, encoding='utf-8')).items():
            MAPEO.setdefault(k, {}).update(v)
    M = D.get('meta', {})
    for k in ('clave', 'hu', 'fecha', 'commit', 'version', 'nivel'):
        if not M.get(k):
            print(f'ERROR: meta.{k} es obligatorio'); return 1
    es_ceneris = bool(re.fullmatch(r'CAV-\d+', M['clave']))
    casos, reqs, evs, defs, obs = (D.get(k, []) for k in ('casos', 'requisitos', 'evidencias', 'defectos', 'observaciones'))
    errores = []
    evids = {e['id'] for e in evs}
    for c in casos:
        if c.get('estado') == 'Aprobado' and not lst(c.get('evidencia')):
            errores.append(f"{c['id']}: Aprobado sin evidencia")
        for e in lst(c.get('evidencia')):
            if e not in evids:
                errores.append(f"{c['id']}: evidencia {e} no registrada")
    for e in evs:
        if not os.path.isfile(os.path.join(ALC, e.get('archivo', ''))):
            errores.append(f"{e['id']}: no existe el archivo {e.get('archivo')}")
    # veredicto: el que calculó generar_informe (debe venir declarado)
    ver = (D.get('veredicto') or {}).get('declarado')
    if not ver:
        errores.append('veredicto.declarado vacío: ejecuta antes generar_informe.mjs --solo-validar y copia el veredicto calculado')
    D['_veredicto'] = ver
    nombre_informe = f"Informe_QA_{M['clave']}_{M['hu']}_v{M['version']}.pdf"
    if es_ceneris:
        estados_finales_def = {'cerrado', 'cerrada', 'terminado', 'terminada', 'descartado', 'descartada'}
        abiertos = {d['id'] for d in defs if norm(d.get('estado')) not in estados_finales_def}
        if abiertos and ver != 'NO APTO':
            errores.append('CAV exige NO APTO ante cualquier DEF abierto')
        nombre_informe = M.get('informe_archivo') or ''
        sufijo = f"_v{M['version']}_{'APTO' if (ver or '').startswith('APTO') else 'NO_APTO'}.pdf"
        if not isinstance(nombre_informe, str) or not re.fullmatch(
            r'INFORME_QA_[^<>:"/\\|?*\x00-\x1f]+' + re.escape(sufijo), nombre_informe
        ):
            print(f'DATOS INVÁLIDOS: meta.informe_archivo debe ser INFORME_QA_{{NOMBRE_TICKET}}{sufijo}')
            return 1
    informe = os.path.join(ALC, '_trabajo', nombre_informe)
    informe_publicado = os.path.join(ALC, '06_Informes', nombre_informe)
    publicar_informe = not os.path.exists(informe_publicado)
    if not publicar_informe:
        if not os.path.isfile(informe_publicado):
            errores.append(f'el destino del informe no es un archivo: {informe_publicado}')
        elif os.path.isfile(informe):
            with open(informe, 'rb') as origen, open(informe_publicado, 'rb') as destino:
                if hashlib.sha256(origen.read()).digest() != hashlib.sha256(destino.read()).digest():
                    errores.append(f'{nombre_informe} ya existe con otro contenido; utiliza una nueva versión')
        else:
            # Compatibilidad con informes que ya se publicaron desde un flujo anterior.
            informe = informe_publicado
    if not os.path.isfile(informe):
        errores.append(f'falta el informe {os.path.relpath(informe, ALC)} (genéralo y revísalo antes de actualizar)')
    if errores:
        print('DATOS INVÁLIDOS:\n  - ' + '\n  - '.join(errores)); return 1

    hu, ronda, commit, fecha = M['hu'], M.get('ronda', 1), M['commit'], M['fecha']
    qa = M.get('responsable_qa', 'Elliot_QA')
    referencia_historia = f"{M['clave']} · {hu}" if es_ceneris else hu

    def historia_de(registro):
        return referencia_historia if es_ceneris else registro.get('historia', hu)
    reg = {c['id'] for c in casos if c.get('regresion')}
    filas = {
        'casos': [{'id': c['id'], 'historia': historia_de(c), 'requisito': c.get('requisito'), 'tipo': c.get('tipo'), 'prioridad': c.get('prioridad'),
                   'rol': c.get('rol'), 'precondicion': c.get('precondicion'), 'pasos': c.get('pasos'), 'datos': c.get('datos'), 'esperado': c.get('esperado'),
                   'obtenido': c.get('obtenido'), 'estado': c.get('estado'), 'defecto': ', '.join(lst(c.get('defecto'))), 'evidencia': ', '.join(lst(c.get('evidencia'))),
                   'ejecutado_por': c.get('ejecutado_por', qa), 'fecha': c.get('fecha', fecha), 'test_automatizado': c.get('test_automatizado'),
                   'entorno': c.get('entorno'), 'commit': c.get('commit', commit), 'proyecto': c.get('proyecto')} for c in casos],
        'regresion': [{'id': c.get('rg'), 'caso': c['id'], 'historia': historia_de(c), 'requisito': c.get('requisito'), 'descripcion': c.get('esperado'),
                       'test_automatizado': c.get('test_automatizado'), 'estado': c.get('estado'), 'fecha': c.get('fecha', fecha), 'commit': c.get('commit', commit)}
                      for c in casos if c['id'] in reg],
        'evidencias': [], 'defectos': [], 'observaciones': [], 'pendientes': [], 'rondas': [], 'rtm': [], 'historias': [],
    }
    for e in evs:
        f = os.path.join(ALC, e['archivo'])
        st = os.stat(f)
        filas['evidencias'].append({'id': e['id'], 'caso': ', '.join(lst(e.get('casos') or e.get('caso'))), 'historia': historia_de(e), 'tipo': e.get('tipo'), 'que_muestra': e.get('que_muestra'),
            'nombre': os.path.basename(f), 'ubicacion': os.path.dirname(e['archivo']).replace('\\', '/') + '/', 'capturado_por': e.get('capturado_por', qa),
            'fecha_hora': dt.datetime.fromtimestamp(st.st_mtime, LIMA).strftime('%Y-%m-%d %H:%M'), 'kb': round(st.st_size / 1024, 1),
            'sha256': hashlib.sha256(open(f, 'rb').read()).hexdigest(), 'commit': e.get('commit', commit), 'estado': e.get('estado', 'Vigente'),
            'resultado_caso': e.get('resultado_caso'), 'por_que_fallo': e.get('por_que_fallo')})
    for d in defs:
        filas['defectos'].append({'id': d['id'], 'titulo': d.get('titulo'), 'jira': d.get('jira'), 'historia': historia_de(d), 'caso': d.get('caso'),
            'requisito': d.get('requisito'), 'modulo': d.get('modulo'), 'severidad': d.get('severidad'), 'prioridad': d.get('prioridad'), 'estado': d.get('estado'),
            'bloquea': 'Sí' if (d['id'] in abiertos if es_ceneris else d.get('bloquea_cierre')) else 'No',
            'fecha_deteccion': d.get('fecha_deteccion'), 'fecha_cierre': d.get('fecha_cierre'),
            'reprueba': d.get('reprueba'), 'reportado_por': d.get('reportado_por', qa), 'commit': d.get('commit', commit)})
    filas['observaciones'] = [{'id': o['id'], 'texto': plano(o.get('texto')), 'tipo': o.get('tipo'), 'decide': o.get('decide'), 'historia': historia_de(o),
                               'estado': o.get('estado', 'Abierta'), 'fecha': o.get('fecha', fecha)} for o in obs]
    filas['pendientes'] = [{'id': p['id'], 'descripcion': p.get('descripcion'), 'historia': historia_de(p), 'responsable': p.get('responsable'),
                            'bloquea': 'Sí' if p.get('bloquea') else 'No', 'vinculo': p.get('vinculo')} for p in D.get('pendientes_entrega', [])]
    cnt = lambda e: sum(1 for c in casos if c.get('estado') == e)
    filas['rondas'] = [{'ronda': ronda, 'historia': referencia_historia, 'fecha': fecha, 'commit': commit, 'ejecutados': cnt('Aprobado') + cnt('Fallido'),
        'aprobados': cnt('Aprobado'), 'fallidos': cnt('Fallido'), 'bloqueados': cnt('Bloqueado'),
        'def_nuevos': sum(1 for d in defs if d.get('fecha_deteccion') == fecha), 'def_cerrados': sum(1 for d in defs if d.get('fecha_cierre') == fecha),
        'obs_nuevas': sum(1 for o in obs if o.get('fecha', fecha) == fecha), 'evidencias': len(evs)}]
    por_caso = {c['id']: c for c in casos}
    def estado_req(r):
        cs = [por_caso[x] for x in lst(r.get('casos')) if x in por_caso and por_caso[x].get('estado') != 'No aplica']
        if not cs: return 'Sin cobertura'
        for e in ('Fallido', 'Bloqueado', 'Pendiente'):
            if any(c['estado'] == e for c in cs): return e
        return 'Aprobado'
    for r in reqs:
        cs = lst(r.get('casos'))
        filas['rtm'].append({'id': r['id'], 'texto': r.get('texto'), 'origen': r.get('origen'), 'historia': historia_de(r), 'backlog': M['clave'],
            'prioridad': r.get('prioridad'), 'casos': ', '.join(cs), 'estado': estado_req(r),
            'defectos': ', '.join(sorted({d for x in cs if x in por_caso for d in lst(por_caso[x].get('defecto'))})), 'observacion': r.get('observacion'),
            'regresion': ', '.join(x for x in cs if x in reg)})
    hr = D.get('historia_rtm', {})
    filas['historias'] = [{'id': referencia_historia, 'clave': M['clave'], 'titulo': M.get('titulo'), 'estado_tablero': hr.get('estado_tablero'), 'subtareas': hr.get('subtareas'),
                           'requisitos': ', '.join(r['id'] for r in reqs), 'veredicto': ver, 'codigo_en_dev': hr.get('codigo_en_dev')}]

    libros_por_clave = {k: os.path.join(ALC, v['libro']) for k, v in MAPEO.items()}
    rutas = sorted(set(libros_por_clave.values()))
    for r in rutas:
        if not os.path.isfile(r):
            print(f'ERROR: falta el libro {os.path.relpath(r, ALC)}'); return 2
    # plan
    plan_act = plan_new = None
    if not a.sin_plan and not es_ceneris:
        d01 = os.path.join(ALC, '01_Plan_de_Pruebas')
        planes = sorted((tuple(map(int, m.group(1).split('.'))), f) for f in os.listdir(d01) if (m := re.search(r'_PlanDePruebas_v(\d+\.\d+)\.docx$', f)) and not f.startswith('~$'))
        if not planes:
            print('ERROR: no hay {PRY}_PlanDePruebas_vX.Y.docx en 01_Plan_de_Pruebas'); return 2
        (ma, mi), f = planes[-1]
        plan_act = os.path.join(d01, f)
        plan_new = os.path.join(d01, re.sub(r'_v\d+\.\d+\.docx$', f'_v{ma}.{mi + 1}.docx', f))

    def ejecutar(aplicar):
        diff = []
        libros = {r: Libro(r) for r in rutas}
        for clave, spec in MAPEO.items():
            libro = libros[libros_por_clave[clave]]
            if es_ceneris:
                nombre = resolver_hoja(libro, spec, clave)
                if norm(nombre).startswith('fuente'):
                    raise ErrorPlantilla(f'{clave}: en CAV no se modifica una hoja Fuente')
                if clave in ('historias', 'rondas'):
                    hoja = libro.hoja(nombre)
                    cols, fila_h = mapear_columnas(hoja, spec)
                    col = cols['id' if clave == 'historias' else 'historia']
                    if any(n > fila_h and str(hoja.valor(col, n)).strip() == hu for n in hoja.filas):
                        raise ErrorPlantilla(
                            f'{clave}: existe una fila histórica con solo {hu}; '
                            'verifica su clave Jira y presenta su migración en el diff antes de aplicar'
                        )
            upsert(libro, clave, filas[clave], diff, aplicar)
        if plan_act:
            actualizar_plan(plan_act, plan_new, D, diff, aplicar)
        return libros, diff

    try:
        libros, diff = ejecutar(False)
    except ErrorPlantilla as e:
        print(f'ERROR DE PLANTILLA: {e}'); return 1

    print(f"== {'APLICAR' if a.aplicar else 'EN SECO (no se escribe nada; usa --aplicar)'} · {M['clave']} · {hu} · ronda {ronda} · {ver}")
    carpeta = lambda p: os.path.relpath(p, ALC).split(os.sep)[0]
    for car in sorted({carpeta(d[1]) for d in diff}):
        print(f'\n[{car}]')
        for acc, ruta, hoja, k, det in (d for d in diff if carpeta(d[1]) == car):
            print(f'  {acc:<13} {os.path.basename(ruta)} › {hoja} › {k}: {det}')
    print(f"\n[03_Evidencias] archivos: {', '.join(e['archivo'] for e in evs)}")
    if es_ceneris:
        print('[01_Plan_de_Pruebas] aplica el diff versionado del plan por separado, conservando las secciones protegidas.')
    operacion = 'ALTA' if publicar_informe else 'SIN CAMBIOS'
    print(f'[06_Informes] {operacion} {os.path.relpath(informe_publicado, ALC)}')
    if not a.aplicar:
        return 0

    # ── aplicar ──
    for r in rutas + ([plan_act] if plan_act else []):
        if abierto_en_excel(r):
            print(f'DETENIDO: {os.path.basename(r)} está abierto (Excel/Word). Ciérralo y vuelve a ejecutar.'); return 2
    if plan_new and os.path.exists(plan_new):
        print(f'ERROR: ya existe {os.path.basename(plan_new)}; no se sobrescribe'); return 1
    resp = os.path.join(ALC, '_local', 'respaldos', dt.datetime.now(LIMA).strftime('%Y-%m-%d_%H%M%S'))
    os.makedirs(resp, exist_ok=True)
    for r in rutas + ([plan_act] if plan_act else []) + [os.path.join(ALC, 'README.md')]:
        if os.path.isfile(r):
            dst = os.path.join(resp, os.path.relpath(r, ALC)); os.makedirs(os.path.dirname(dst), exist_ok=True); shutil.copy2(r, dst)
    libros, diff = ejecutar(True)
    for r, lb in libros.items():
        if any(h.cambiada for h in lb._cache.values()):
            lb.guardar(r)
    # sincronización de hojas «Fuente …»
    sync = os.path.join(ALC, '05_Matriz_Trazabilidad_RTM', 'sincronizar_rtm.py')
    if es_ceneris:
        print('\nCAV: se conservan las hojas Fuente.')
    elif os.path.isfile(sync):
        r = subprocess.run([sys.executable, sync], cwd=os.path.dirname(sync), capture_output=True, text=True)
        print(f"\nsincronizar_rtm.py → código {r.returncode}\n{(r.stdout + r.stderr).strip()[:1500]}")
        if r.returncode:
            print('AVISO: la sincronización falló; revisa «Fuente casos» / «Fuente defectos».')
    else:
        print('\nAVISO: no existe sincronizar_rtm.py; sincroniza «Fuente casos» / «Fuente defectos» manualmente.')
    # README del alcance
    readme = os.path.join(ALC, 'README.md')
    if not es_ceneris and not a.sin_readme and os.path.isfile(readme):
        t = open(readme, encoding='utf-8').read()
        lineas = t.split('\n'); hecho = False
        for i, l in enumerate(lineas):
            if l.startswith('|') and re.search(rf'\b{re.escape(hu)}\b', l):
                enc = next((lineas[j] for j in range(i - 1, -1, -1) if lineas[j].startswith('|') and 'estado' in norm(lineas[j]) and not re.match(r'^\|[\s:-]+\|', lineas[j])), None)
                if enc:
                    cols_e = [norm(x) for x in enc.strip('|').split('|')]
                    celdas = l.strip().strip('|').split('|')
                    idx = next((k for k, c in enumerate(cols_e) if c.startswith('estado')), None)
                    if idx is not None and idx < len(celdas):
                        celdas[idx] = f' {ver} (ronda {ronda}) '
                        lineas[i] = '|' + '|'.join(celdas) + '|'; hecho = True
        if hecho:
            open(readme, 'w', encoding='utf-8').write('\n'.join(lineas)); print('README.md: estado de la HU actualizado')
        else:
            print(f'AVISO: README.md sin fila de {hu} en una tabla con columna Estado; actualízalo a mano si cambió el estado.')
    # verificación releyendo
    fallos = []
    for clave in MAPEO:
        spec = MAPEO[clave]
        lb = Libro(libros_por_clave[clave])
        nombre = resolver_hoja(lb, spec, clave)
        if nombre is None:
            continue
        h = lb.hoja(nombre); cols, fh = mapear_columnas(h, spec)
        idcol = cols['id'] if 'id' in cols else cols[list(cols)[0]]
        ids = [str(h.valor(idcol, n)) for n in h.filas if n > fh]
        for f in filas[clave]:
            k = str(f.get('id') or f.get('ronda'))
            n = ids.count(k)
            if clave != 'rondas' and n != 1:
                fallos.append(f'{clave}: {k} aparece {n} veces')
    print(f'\nRespaldo: {os.path.relpath(resp, ALC)}')
    if plan_new:
        print(f'Plan nuevo: {os.path.relpath(plan_new, ALC)}')
    forzar = [e['archivo'] for e in evs if e['archivo'].lower().endswith(('.png', '.html'))]
    if forzar:
        print('git add -f (ignorados por .gitignore): ' + ' '.join(forzar))
    if fallos:
        print('VERIFICACIÓN FALLIDA:\n  - ' + '\n  - '.join(fallos)); return 3
    if publicar_informe:
        os.makedirs(os.path.dirname(informe_publicado), exist_ok=True)
        with open(informe, 'rb') as origen, open(informe_publicado, 'xb') as destino:
            shutil.copyfileobj(origen, destino)
        with open(informe, 'rb') as origen, open(informe_publicado, 'rb') as destino:
            if hashlib.sha256(origen.read()).digest() != hashlib.sha256(destino.read()).digest():
                print('VERIFICACIÓN FALLIDA: la copia del informe no coincide'); return 3
        print(f'Informe publicado en el alcance: {os.path.relpath(informe_publicado, ALC)}')
    print('Verificación: OK (filas releídas, sin duplicados). Siguiente: npm run test:trazabilidad si aplica.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
