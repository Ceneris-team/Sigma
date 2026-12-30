import type { Metadata } from "next";
import { Archivo } from "next/font/google";
import Image from "next/image";
import Link from "next/link";
import {
  IconArrowDown,
  IconFileImport,
  IconFolders,
  IconRoute,
  IconFileCheck,
  IconArrowUp,
  IconArrowUpRight,
} from "@tabler/icons-react";
import { EscenaDetector } from "@/components/landing/EscenaDetector";
import { CopiarCorreo } from "@/components/landing/CopiarCorreo";
import { LandingNav } from "@/components/landing/LandingNav";
import styles from "@/components/landing/landing.module.css";

const archivo = Archivo({
  subsets: ["latin"],
  axes: ["wdth"],
  variable: "--font-landing",
});

export const metadata: Metadata = {
  title: "SIGMA | Software de higiene ocupacional de Ceneris",
  description:
    "Organiza proyectos de higiene ocupacional, registra mediciones en campo, analiza lecturas y prepara informes con SIGMA, la plataforma de Ceneris.",
};

const correo = "desarrollo@ceneris.com";

// `escena` enlaza cada etapa con su cuadro en escena-detector.ts

const etapas = [
  {
    escena: "campo",
    paso: "Campo",
    titulo: "Registra la medición",
    texto:
      "Elige la ficha del proyecto y registra la concentración de gas por trabajador o por área.",
    detalle: ["Fichas", "Cadenas de custodia"],
  },
  {
    escena: "analisis",
    paso: "Análisis",
    titulo: "Analiza la exposición",
    texto:
      "Importa las lecturas del detector y localiza en el gráfico los momentos de mayor concentración.",
    detalle: ["Análisis de gases", "Alarmas"],
    nota: ["Monóxido de carbono (CO).", "Lecturas de ejemplo en ppm."],
  },
  {
    escena: "informe",
    paso: "Informe",
    titulo: "Prepara el informe",
    texto:
      "Revisa las fichas de campo y usa sus datos para generar los documentos del proyecto.",
    detalle: ["Revisión", "Exportación"],
  },
];

const beneficios = [
  {
    icono: IconFileImport,
    titulo: "Menos transcripción",
    texto:
      "Importa las lecturas de equipos compatibles sin digitar cada valor.",
  },
  {
    icono: IconFolders,
    titulo: "Documentos por proyecto",
    texto:
      "Consulta las fichas de campo y las cadenas de custodia en el mismo lugar.",
  },
  {
    icono: IconRoute,
    titulo: "Trazabilidad de cada medición",
    texto:
      "Sigue cada dato desde el registro en campo hasta la revisión del equipo.",
  },
  {
    icono: IconFileCheck,
    titulo: "Informes con datos de campo",
    texto: "Genera los entregables a partir de los registros que ya revisaste.",
  },
];

export default function RootPage() {
  return (
    <div className={`${styles.landing} ${archivo.variable}`}>
      <a className={styles.skip} href="#contenido">
        Saltar al contenido
      </a>
      <LandingNav />
      <main id="contenido" tabIndex={-1}>
        <div className={styles.escenario} data-escenario>
          <EscenaDetector />
          <section
            id="inicio"
            tabIndex={-1}
            className={styles.hero}
            aria-labelledby="titulo-inicio"
          >
            <div className={styles.heroTexto}>
              <h1 id="titulo-inicio">
                Del campo <em>al informe.</em>
              </h1>
              <p className={styles.intro}>
                Con SIGMA, tu equipo registra mediciones de higiene ocupacional,
                analiza la exposición y prepara informes en un solo lugar.
              </p>
              <div className={styles.acciones}>
                <a className={styles.primario} href="#contacto">
                  Hablar con Ceneris
                </a>
                <a className={styles.enlace} href="#funcionalidades">
                  Ver recorrido <IconArrowDown size={20} aria-hidden />
                </a>
              </div>
            </div>
          </section>
          <section
            id="funcionalidades"
            tabIndex={-1}
            aria-labelledby="titulo-funcionalidades"
          >
            <div className={styles.apertura} data-escena="intro">
              <h2 id="titulo-funcionalidades">
                Monitoreo de gases <em>paso a paso.</em>
              </h2>
              <p>
                Explora cómo tu equipo registra, analiza y documenta la
                exposición al monóxido de carbono.
              </p>
              <ol
                className={styles.recorrido}
                aria-label="Etapas del monitoreo"
              >
                {etapas.map(({ paso, escena }) => (
                  <li key={paso}>
                    <a href={`#${escena}`}>{paso}</a>
                  </li>
                ))}
              </ol>
            </div>
            {etapas.map(({ escena, titulo, texto, detalle, nota }) => (
              <article
                key={escena}
                id={escena}
                tabIndex={-1}
                className={styles.etapa}
                data-escena={escena}
              >
                <div className={styles.etapaTexto}>
                  <ul>
                    {detalle.map((d) => (
                      <li key={d}>{d}</li>
                    ))}
                  </ul>
                  <h3>{titulo}</h3>
                  <p>{texto}</p>
                  {nota && (
                    <p className={styles.nota}>
                      <strong>{nota[0]}</strong> {nota[1]}
                    </p>
                  )}
                </div>
              </article>
            ))}
            <p className={styles.alcance}>
              Las funciones, los formatos y la compatibilidad de equipos
              dependen de los módulos habilitados y de la configuración de cada
              proyecto.
            </p>
          </section>
        </div>
        <section
          id="beneficios"
          tabIndex={-1}
          className={styles.beneficios}
          aria-labelledby="titulo-beneficios"
        >
          <div className={styles.beneficiosTitulo}>
            <h2 id="titulo-beneficios">
              Un proyecto. <em>Un solo registro.</em>
            </h2>
            <p>
              Tu equipo puede usar las mismas mediciones para analizar la
              exposición, revisar resultados y preparar informes.
            </p>
            <a className={styles.enlace} href="#contacto">
              Contactar a Ceneris
              <IconArrowDown size={20} aria-hidden />
            </a>
          </div>
          <dl className={styles.listaBeneficios}>
            {beneficios.map(({ icono: Icono, titulo, texto }) => (
              <div key={titulo}>
                <dt>
                  <Icono size={30} stroke={1.6} aria-hidden />
                  {titulo}
                </dt>
                <dd>{texto}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section
          id="contacto"
          tabIndex={-1}
          className={styles.contacto}
          aria-labelledby="titulo-contacto"
        >
          <div className={styles.contactoTexto}>
            <h2 id="titulo-contacto">¿Qué necesitas monitorear?</h2>
            <p>
              Escribe a Ceneris y cuéntanos qué agentes mides, qué equipos usas
              y qué informes necesitas.
            </p>
          </div>
          <div className={styles.contactoAcciones}>
            <a className={styles.correo} href={`mailto:${correo}`}>
              <strong>{correo}</strong>
              <IconArrowUpRight aria-hidden />
            </a>
            <CopiarCorreo correo={correo} />
          </div>
          <div className={styles.contactoPie}>
            <p>
              Visita{" "}
              <a
                href="https://ceneris.com/"
                target="_blank"
                rel="noopener noreferrer"
              >
                ceneris.com
                <span className={styles.srOnly}>
                  {" "}
                  (abre en una nueva pestaña)
                </span>
              </a>
            </p>
            <p>
              ¿Ya tienes una cuenta? <Link href="/login">Ingresar a SIGMA</Link>
            </p>
          </div>
        </section>
      </main>
      <footer className={styles.footer}>
        <a
          href="#inicio"
          className={styles.brand}
          aria-label="SIGMA, volver al inicio"
        >
          <Image
            src="/images/sigma-dark.png"
            alt=""
            width={66}
            height={38}
            style={{ height: "auto" }}
          />
          <span>
            SIGMA<small>por Ceneris</small>
          </span>
        </a>
        <p>Software de higiene ocupacional</p>
        <a className={styles.volver} href="#inicio">
          Volver al inicio <IconArrowUp size={18} aria-hidden />
        </a>
      </footer>
    </div>
  );
}
