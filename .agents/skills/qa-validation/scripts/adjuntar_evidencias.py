"""Adjunta al informe QA los archivos registrados y verifica sus bytes."""

import argparse
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import sys


def adjuntar(datos, alcance, origen, salida, sobrescribir):
    try:
        from pypdf import PdfReader, PdfWriter
    except ImportError as error:
        raise ValueError('Falta pypdf. Define QA_PYTHON con un Python que ya lo tenga o solicita autorización para instalarlo.') from error

    alcance = alcance.resolve()
    evidencias = json.loads(datos.read_text(encoding='utf-8'))['evidencias']
    adjuntos = {}
    for evidencia in evidencias:
        archivo = (alcance / evidencia['archivo']).resolve()
        if not archivo.is_relative_to(alcance):
            raise ValueError(f"{evidencia['id']}: el archivo debe estar dentro del alcance QA")
        contenido = archivo.read_bytes()
        if sha256(contenido).hexdigest() != evidencia['sha256'].strip().lower():
            raise ValueError(f"{evidencia['id']}: cambió el archivo {archivo.name}")
        nombre = evidencia.get('nombre_adjunto') or archivo.name
        if '/' in nombre or '\\' in nombre or nombre in {'.', '..'}:
            raise ValueError(f"{evidencia['id']}: nombre de adjunto inválido")
        if nombre in adjuntos and adjuntos[nombre] != contenido:
            raise ValueError(f'Dos archivos distintos comparten el nombre de adjunto {nombre}')
        adjuntos[nombre] = contenido

    original = PdfReader(origen)
    escritor = PdfWriter(clone_from=original)
    for nombre, contenido in adjuntos.items():
        escritor.add_attachment(filename=nombre, data=contenido)

    with BytesIO() as buffer:
        escritor.write(buffer)
        verificado = PdfReader(buffer)
        if len(verificado.pages) != len(original.pages) or not verificado.pages:
            raise ValueError('El informe con adjuntos no conserva las páginas del PDF original')
        if set(verificado.attachments) != set(adjuntos):
            raise ValueError('El inventario de adjuntos del PDF no coincide con los originales')
        for nombre, contenido in adjuntos.items():
            if verificado.attachments[nombre] != [contenido]:
                raise ValueError(f'El adjunto {nombre} no coincide byte a byte')
        with salida.open('wb' if sobrescribir else 'xb') as archivo:
            archivo.write(buffer.getbuffer())

    return len(adjuntos)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for argumento in ('datos', 'alcance', 'origen', 'salida'):
        parser.add_argument(argumento, type=Path)
    parser.add_argument('--sobrescribir', action='store_true')
    try:
        print(adjuntar(**vars(parser.parse_args())))
    except (ValueError, OSError, KeyError) as error:
        sys.exit(str(error))


if __name__ == '__main__':
    main()
