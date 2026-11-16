// SIG-229 · Buzón SMTP local para probar CA-04 (recuperación por correo) sin
// enviar correos reales. Acepta STARTTLS y cualquier usuario/contraseña, y
// guarda cada mensaje como JSON en QA_SIG229_BUZON.
//
// Qué NO demuestra frente a Gmail real: la entrega a un buzón externo, el
// filtrado de spam ni la autenticación con la contraseña de aplicación.
//
// Uso:  QA_SIG229_BUZON=<carpeta> node buzon-smtp.mjs   (puerto 2525)
import { SMTPServer } from 'smtp-server';
import { simpleParser } from 'mailparser';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const DIR = process.env.QA_SIG229_BUZON;
if (!DIR) throw new Error('Falta QA_SIG229_BUZON');
mkdirSync(DIR, { recursive: true });
const PUERTO = Number(process.env.QA_SIG229_SMTP_PUERTO ?? 2525);
const certificado = process.env.QA_SIG229_SMTP_CERT;
const clave = process.env.QA_SIG229_SMTP_KEY;
if (Boolean(certificado) !== Boolean(clave)) {
  throw new Error('Configura el certificado y la clave TLS del buzón juntos.');
}

const servidor = new SMTPServer({
  secure: false, // STARTTLS, como smtp.gmail.com:587 (requireTLS en el backend)
  ...(certificado && clave && {
    cert: readFileSync(certificado),
    key: readFileSync(clave),
  }),
  authMethods: ['PLAIN', 'LOGIN'],
  onAuth(auth, _sesion, cb) {
    cb(null, { user: auth.username });
  },
  onData(stream, sesion, cb) {
    simpleParser(stream)
      .then((m) => {
        const registro = {
          recibido: new Date().toISOString(),
          tls: !!sesion.secure,
          usuarioSmtp: sesion.user ?? null,
          de: m.from?.text ?? null,
          para: m.to?.text ?? null,
          asunto: m.subject ?? null,
          texto: m.text ?? '',
          html: typeof m.html === 'string' ? m.html : '',
        };
        const nombre = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.json`;
        writeFileSync(path.join(DIR, nombre), JSON.stringify(registro, null, 2));
        console.log(`[buzón] ${registro.para} · ${registro.asunto} · TLS=${registro.tls}`);
        cb();
      })
      .catch(cb);
  },
});

servidor.listen(PUERTO, '127.0.0.1', () => console.log(`[buzón] SMTP en 127.0.0.1:${PUERTO} → ${DIR}`));
