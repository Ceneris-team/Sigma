// SIG-657 · Buzón SMTP local para HU-40: el backend envía por SMTP real (STARTTLS) sin salir de la PC.
// Rechaza con 550 a rebota@qa40.test para provocar un rebote inmediato (CA-3).
// Guarda cada mensaje aceptado como JSON en QA_HU40_BUZON.
//
// Qué NO demuestra frente a un proveedor real: la entrega a un buzón externo, filtros de spam,
// la reputación del remitente ni los rebotes que el proveedor informa después (eso va por /integracion/rebote).
//
// Uso:  QA_HU40_BUZON=<carpeta> node buzon-smtp.mjs   (puerto 2526)
import { SMTPServer } from 'smtp-server';
import { simpleParser } from 'mailparser';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const DIR = process.env.QA_HU40_BUZON;
if (!DIR) throw new Error('Falta QA_HU40_BUZON');
mkdirSync(DIR, { recursive: true });
const PUERTO = Number(process.env.QA_HU40_SMTP_PUERTO ?? 2526);
const RECHAZADOS = ['rebota@qa40.test'];

const servidor = new SMTPServer({
  secure: false, // STARTTLS; el backend usa requireTLS
  authMethods: ['PLAIN', 'LOGIN'],
  onAuth(auth, _sesion, cb) {
    cb(null, { user: auth.username });
  },
  onRcptTo(direccion, _sesion, cb) {
    if (RECHAZADOS.includes(direccion.address.toLowerCase())) {
      const e = new Error('Buzón inexistente (QA HU-40)');
      e.responseCode = 550;
      console.log(`[buzón] rechazado ${direccion.address}`);
      return cb(e);
    }
    cb();
  },
  onData(stream, sesion, cb) {
    simpleParser(stream)
      .then((m) => {
        const registro = {
          recibido: new Date().toISOString(),
          tls: !!sesion.secure,
          de: m.from?.text ?? null,
          para: m.to?.text ?? null,
          asunto: m.subject ?? null,
          texto: m.text ?? '',
          messageId: m.messageId ?? null,
          xSigma: m.headers.get('x-sigma-notificacion') ?? null,
        };
        writeFileSync(path.join(DIR, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.json`), JSON.stringify(registro, null, 2));
        console.log(`[buzón] ${registro.para} · ${registro.asunto} · TLS=${registro.tls}`);
        cb();
      })
      .catch(cb);
  },
});

servidor.listen(PUERTO, '127.0.0.1', () => console.log(`[buzón] SMTP en 127.0.0.1:${PUERTO} → ${DIR}`));
