"""API HTTP real, PostgreSQL y mensajes capturados por SMTP con STARTTLS."""
import json
import os
import re
import time
from concurrent.futures import ThreadPoolExecutor
from itertools import count
from pathlib import Path
from threading import Barrier
from uuid import uuid4

import psycopg
import pytest
import requests

API = os.environ.get("HU18_API", "http://127.0.0.1:30178")
DB = os.environ.get("HU18_DB", "postgresql://hu18@127.0.0.1:55478/hu18")
BUZON = Path(os.environ["HU18_BUZON"])
CLAVE = "ElegidaHu18qa704!"
ADMIN_CLAVE = "InicialHu18qa506!"
INV = "/usuarios/invitaciones"
AUTH = "/auth/invitaciones"
ORGANIZACIONES = count(1)
EJECUCION = uuid4().hex[:8]


def status(response, esperado):
    print(f"{response.request.method} {response.request.path_url} → {response.status_code} (esperado {esperado})")
    assert response.status_code == esperado, response.text
    return response


def login(email, clave=ADMIN_CLAVE):
    session = requests.Session()
    status(session.post(API + "/auth/login", json={"email": email, "password": clave}, timeout=20), 200)
    return session


def correo(email, cantidad=1):
    for _ in range(50):
        mensajes = [json.loads(p.read_text(encoding="utf-8")) for p in sorted(BUZON.glob("*.json"))]
        entregas = [m for m in mensajes if m["para"] == email]
        if len(entregas) >= cantidad:
            assert len(entregas) == cantidad
            return entregas[-1]
        time.sleep(0.1)
    pytest.fail(f"SMTP: {len(entregas)} entregas para {email}, esperadas {cantidad}")


def token(mensaje):
    return re.search(r"#token=([\w-]+)", mensaje["texto"])[1]


def publica(accion, valor, esperado, clave=CLAVE):
    datos = {"token": valor}
    if accion == "aceptar":
        datos.update(nombres="Prueba", apellidos="HU18", contrasena=clave)
    return status(requests.post(API + AUTH + "/" + accion, json=datos, timeout=20), esperado)


@pytest.fixture
def db():
    with psycopg.connect(DB, autocommit=True) as conn:
        yield conn


def sembrar_usuario(db, org, email, rol):
    return db.execute(
        """insert into usuarios(rol_id,nombres,apellidos,email,password_hash,programa_id)
        select id,'Prueba','HU18',%s,crypt(%s,gen_salt('bf', 4)),%s
        from roles where nombre=%s returning id""", (email, ADMIN_CLAVE, org, rol)
    ).fetchone()[0]


@pytest.fixture
def org(db):
    entidades = []

    def crear():
        codigo = f"QA18API{next(ORGANIZACIONES)}"
        id_org = db.execute("select id from programas where codigo=%s", (codigo,)).fetchone()[0]
        admin = codigo.lower() + ".admin@hu18.test"
        entidades.append(id_org)
        sembrar_usuario(db, id_org, admin, "administrador")
        return id_org, codigo, admin, login(admin)

    yield crear
    for id_org in entidades:
        db.execute("delete from invitaciones_organizacion where tenant_id=%s", (id_org,))
        db.execute("delete from usuarios where programa_id=%s", (id_org,))


def emitir(session, codigo, email, esperado=201, rol="gabinete"):
    return status(session.post(API + INV, json={"programa": codigo, "email": email, "rol": rol}, timeout=20), esperado)


def accion(session, id_inv, codigo, operacion, esperado):
    ruta = f"{INV}/{id_inv}"
    metodo = "DELETE"
    if operacion == "reenviar":
        ruta += "/reenviar"
        metodo = "POST"
    return status(session.request(metodo, API + ruta, params={"programa": codigo}, timeout=20), esperado)


def duracion(db, id_inv):
    segundos = db.execute("select extract(epoch from expira_en-emitida_en) from invitaciones_organizacion where id=%s", (id_inv,)).fetchone()[0]
    print(f"Vigencia persistida: {segundos} segundos")
    assert segundos == 259200


def vencer(db, id_inv):
    db.execute("update invitaciones_organizacion set expira_en=clock_timestamp() where id=%s", (id_inv,))
    print("Fixture: expira_en fijada al reloj actual de PostgreSQL")


def test_sig378_correo_con_rol_y_starttls(org):
    _, codigo, _, admin = org()
    email = codigo.lower() + f".{EJECUCION}.rol@hu18.test"
    assert emitir(admin, codigo, email).json()["rol"] == "gabinete"
    mensaje = correo(email)
    assert mensaje["tls"] is True
    assert codigo in mensaje["texto"]
    assert "72 horas" in mensaje["texto"] and "una vez" in mensaje["texto"]
    assert token(mensaje)
    texto = re.sub(r"#token=[\w-]+", "#token=OMITIDO", mensaje["texto"])
    print(f"SMTP TLS={mensaje['tls']} · Para: {mensaje['para']} · Asunto: {mensaje['asunto']}\n{texto}")
    contiene_rol = "gabinete" in (texto + mensaje["html"]).lower()
    assert contiene_rol, "El correo recibido omite el rol Gabinete asignado"


def test_sig378_vigencia_exacta_y_vencimiento(org, db):
    _, codigo, _, admin = org()
    email = codigo.lower() + f".{EJECUCION}.ttl@hu18.test"
    invitacion = emitir(admin, codigo, email).json()
    valor = token(correo(email))
    duracion(db, invitacion["id"])
    assert publica("consultar", valor, 200).json()["organizacion"] == codigo
    vencer(db, invitacion["id"])
    publica("consultar", valor, 400)
    publica("aceptar", valor, 400)
    assert db.execute("select count(*) from usuarios where email=%s", (email,)).fetchone()[0] == 0


def test_sig379_acepta_clave_inicia_sesion_una_vez(org, db):
    id_org, codigo, _, admin = org()
    email = codigo.lower() + f".{EJECUCION}.acepta@hu18.test"
    invitacion = emitir(admin, codigo, email).json()
    valor = token(correo(email))
    publica("aceptar", valor, 400, clave="sololetras")
    publica("consultar", valor, 200)
    barrera = Barrier(2)

    def aceptar():
        barrera.wait(timeout=5)
        return requests.post(API + AUTH + "/aceptar", json={
            "token": valor, "nombres": "Prueba", "apellidos": "HU18", "contrasena": CLAVE,
        }, timeout=20).status_code

    with ThreadPoolExecutor(2) as pool:
        resultados = sorted(pool.map(lambda _: aceptar(), range(2)))
    print(f"Dos aceptaciones simultáneas → {resultados}")
    assert resultados == [204, 400]
    publica("consultar", valor, 400)
    publica("aceptar", valor, 400)
    status(requests.post(API + "/auth/login", json={"email": email, "password": ADMIN_CLAVE}, timeout=20), 401)
    usuario = status(login(email, CLAVE).get(API + "/auth/me", timeout=20), 200).json()["usuario"]
    print(f"Sesión efectiva: {usuario['rol']['nombre']} en {usuario['programa']['codigo']}")
    assert usuario["rol"]["nombre"] == "gabinete" and usuario["programa"]["codigo"] == codigo
    assert db.execute("select count(*) from usuarios where email=%s and programa_id=%s", (email, id_org)).fetchone()[0] == 1
    assert db.execute("select consumida_en is not null from invitaciones_organizacion where id=%s", (invitacion["id"],)).fetchone()[0]


def test_sig380_reenvio_y_revocacion(org, db):
    _, codigo, _, admin = org()
    email = codigo.lower() + f".{EJECUCION}.gestiona@hu18.test"
    id_inv = emitir(admin, codigo, email).json()["id"]
    anterior = token(correo(email))
    accion(admin, id_inv, codigo, "reenviar", 204)
    nuevo = token(correo(email, 2))
    assert nuevo != anterior
    duracion(db, id_inv)
    publica("consultar", anterior, 400)
    publica("aceptar", anterior, 400)
    publica("consultar", nuevo, 200)
    accion(admin, id_inv, codigo, "revocar", 204)
    publica("consultar", nuevo, 400)
    publica("aceptar", nuevo, 400)
    accion(admin, id_inv, codigo, "reenviar", 409)
    filas = status(admin.get(API + INV, params={"programa": codigo}, timeout=20), 200).json()
    assert next(f for f in filas if f["id"] == id_inv)["estado"] == "revocada"


def test_sig380_permisos_entre_organizaciones(org, db):
    id_org, codigo, _, admin = org()
    _, otro_codigo, _, otro = org()
    email = codigo.lower() + f".{EJECUCION}.acceso@hu18.test"
    id_inv = emitir(admin, codigo, email).json()["id"]
    emitir(otro, codigo, otro_codigo.lower() + ".intrusa@hu18.test", 403)
    status(otro.get(API + INV, params={"programa": codigo}, timeout=20), 404)
    assert status(otro.get(API + INV, params={"programa": otro_codigo}, timeout=20), 200).json() == []
    for operacion in ("reenviar", "revocar"):
        accion(otro, id_inv, codigo, operacion, 404)
        accion(otro, id_inv, otro_codigo, operacion, 404)
    lector = codigo.lower() + ".lector@hu18.test"
    sembrar_usuario(db, id_org, lector, "gabinete")
    emitir(login(lector), codigo, codigo.lower() + ".denegada@hu18.test", 403)
    status(requests.get(API + INV, timeout=20), 401)
    emitir(admin, codigo, codigo.lower() + ".owner@hu18.test", 400, rol="owner")
    publica("consultar", token(correo(email)), 200)


def test_sig380_cupo_25_concurrente_revocacion_y_vencimiento(org, db):
    id_org, codigo, _, admin = org()
    prefijo = f"{codigo.lower()}.{EJECUCION}"
    for n in range(22):
        sembrar_usuario(db, id_org, f"{prefijo}.cuenta{n}@hu18.test", "gabinete")
    db.execute("""insert into usuario_programa_rol(tenant_id,usuario_id,programa_id,rol_id)
        select programa_id,id,programa_id,rol_id from usuarios where programa_id=%s""", (id_org,))
    reservada = emitir(admin, codigo, f"{prefijo}.reservada@hu18.test").json()["id"]
    print("Ocupación inicial: 23 cuentas con membresía y una invitación vigente = 24")
    barrera = Barrier(2)

    def competir(n):
        barrera.wait(timeout=5)
        return requests.post(API + INV, cookies=admin.cookies, json={
            "programa": codigo, "email": f"{prefijo}.simultanea{n}@hu18.test", "rol": "gabinete",
        }, timeout=20)

    with ThreadPoolExecutor(2) as pool:
        respuestas = list(pool.map(competir, range(2)))
    print(f"Dos emisiones simultáneas → {[r.status_code for r in respuestas]}")
    assert sorted(r.status_code for r in respuestas) == [201, 409]
    ganadora = next(r.json() for r in respuestas if r.status_code == 201)
    assert db.execute("select count(*) from invitaciones_organizacion where tenant_id=%s", (id_org,)).fetchone()[0] == 2
    valor = token(correo(ganadora["email"]))
    emitir(admin, codigo, f"{prefijo}.lleno@hu18.test", 409)
    publica("aceptar", valor, 204)
    emitir(admin, codigo, f"{prefijo}.lleno@hu18.test", 409)
    accion(admin, reservada, codigo, "revocar", 204)
    reemplazo = emitir(admin, codigo, f"{prefijo}.libre-revocacion@hu18.test").json()["id"]
    emitir(admin, codigo, f"{prefijo}.lleno@hu18.test", 409)
    vencer(db, reemplazo)
    emitir(admin, codigo, f"{prefijo}.libre-vencimiento@hu18.test")
    emitir(admin, codigo, f"{prefijo}.lleno@hu18.test", 409)
