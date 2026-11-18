import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  IconArrowDown,
  IconArrowUpRight,
  IconCheck,
  IconChartLine,
  IconClipboardCheck,
  IconFileDescription,
  IconLayersIntersect,
  IconMail,
  IconWorld,
} from "@tabler/icons-react";
import { LandingNav } from "@/components/landing/LandingNav";
import styles from "@/components/landing/landing.module.css";

export const metadata: Metadata = {
  title: "Monitoreo ocupacional del campo al informe",
  description:
    "Conoce SIGMA: la plataforma de Ceneris para organizar el monitoreo ocupacional, analizar datos y preparar entregables. Accede a tu espacio de trabajo.",
};

const funcionalidades = [
  {
    numero: "01",
    icono: IconClipboardCheck,
    titulo: "Registra en campo",
    texto:
      "Organiza fichas de monitoreo y cadenas de custodia. Mantén los registros de cada jornada en el espacio de tu proyecto.",
    detalle: "Fichas · Cadenas de custodia",
  },
  {
    numero: "02",
    icono: IconChartLine,
    titulo: "Convierte lecturas en información",
    texto:
      "Importa archivos de detectores compatibles y revisa lecturas, exposición y alarmas con gráficos que ayudan a entender la jornada.",
    detalle: "Análisis de gases · Indicadores",
  },
  {
    numero: "03",
    icono: IconFileDescription,
    titulo: "Prepara tus entregables",
    texto:
      "Revisa la información registrada y genera documentos desde la plataforma, conservando el recorrido de los datos.",
    detalle: "Revisión · Documentos · Exportación",
  },
];

export default function RootPage() {
  return (
    <div className={styles.landing} lang="es">
      <a className={styles.skip} href="#contenido">
        Saltar al contenido
      </a>
      <LandingNav />
      <main id="contenido" tabIndex={-1}>
        <section
          id="inicio"
          tabIndex={-1}
          className={styles.hero}
          aria-labelledby="titulo-inicio"
        >
          <div className={styles.heroCopy}>
            <p className={styles.eyebrow}>
              <span /> PLATAFORMA DE GESTIÓN OPERATIVA
            </p>
            <h1 id="titulo-inicio">
              Del campo al informe.
              <br />
              <em>Todo conectado.</em>
            </h1>
            <p className={styles.intro}>
              Conoce <strong>SIGMA</strong>. Reúne tu monitoreo ocupacional,
              entiende los datos y prepara tus entregables en un mismo lugar.
            </p>
            <div className={styles.actions}>
              <Link className={styles.primary} href="/login">
                Ingresar a SIGMA <IconArrowUpRight size={19} aria-hidden />
              </Link>
              <a className={styles.textLink} href="#funcionalidades">
                Explorar la solución <IconArrowDown size={17} aria-hidden />
              </a>
            </div>
            <p className={styles.heroNote}>
              <IconLayersIntersect size={17} aria-hidden /> Una plataforma. El
              recorrido completo de tu información.
            </p>
          </div>
          <div
            className={styles.visual}
            aria-label="Ilustración del flujo de SIGMA: campo, análisis e informe. Datos de ejemplo."
          >
            <div className={styles.visualTop}>
              <span className={styles.visualBrand}>
                SIGMA <span>/</span> Vista de análisis
              </span>
              <span className={styles.demoBadge}>DATOS DE EJEMPLO</span>
            </div>
            <div className={styles.visualBody}>
              <div className={styles.visualHeading}>
                <div>
                  <p>EL DATO SE CONVIERTE EN DECISIÓN</p>
                  <h2>Una jornada, más claridad.</h2>
                </div>
                <span className={styles.visualIcon}>
                  <IconChartLine size={24} aria-hidden />
                </span>
              </div>
              <div className={styles.miniStats}>
                <div>
                  <span>01</span>
                  <p>Captura</p>
                </div>
                <div>
                  <span>02</span>
                  <p>Análisis</p>
                </div>
                <div>
                  <span>03</span>
                  <p>Entregables</p>
                </div>
              </div>
              <div className={styles.plot} aria-hidden="true">
                <div className={styles.plotLabel}>
                  <span>Lecturas de la jornada</span>
                  <span>VISTA ILUSTRATIVA</span>
                </div>
                <svg viewBox="0 0 480 150" fill="none">
                  <defs>
                    <linearGradient
                      id="landing-area"
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop stopColor="#61ded0" stopOpacity=".24" />
                      <stop offset="1" stopColor="#61ded0" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M0 35H480M0 80H480M0 125H480"
                    stroke="#ffffff"
                    strokeOpacity=".08"
                  />
                  <path
                    d="M0 120L25 115L50 120L75 95L100 100L125 68L150 80L175 58L200 75L225 45L250 65L275 25L300 55L325 40L350 65L375 45L400 55L425 30L450 40L480 18V150H0Z"
                    fill="url(#landing-area)"
                  />
                  <path
                    d="M0 120L25 115L50 120L75 95L100 100L125 68L150 80L175 58L200 75L225 45L250 65L275 25L300 55L325 40L350 65L375 45L400 55L425 30L450 40L480 18"
                    stroke="#76e4d4"
                    strokeWidth="2.5"
                    strokeLinejoin="round"
                  />
                  <circle
                    cx="275"
                    cy="25"
                    r="5"
                    fill="#76e4d4"
                    stroke="#173e43"
                    strokeWidth="3"
                  />
                </svg>
                <div className={styles.plotTimes}>
                  <span>08:00</span>
                  <span>12:00</span>
                  <span>16:00</span>
                </div>
              </div>
              <div className={styles.document}>
                <span className={styles.docIcon}>
                  <IconFileDescription size={22} aria-hidden />
                </span>
                <div>
                  <strong>Información que conserva su historia</strong>
                  <p>Del registro de campo al entregable.</p>
                </div>
                <IconCheck size={19} aria-hidden />
              </div>
            </div>
            <div className={styles.visualBottom}>
              <span className={styles.statusDot} /> Monitoreo ocupacional, en un
              solo flujo.
            </div>
          </div>
        </section>
        <div className={styles.contextStrip}>
          <span>HECHO PARA CONECTAR TU OPERACIÓN</span>
          <p>
            Campo <span>→</span> Análisis <span>→</span> Revisión <span>→</span>{" "}
            Entregables
          </p>
        </div>
        <section
          id="funcionalidades"
          tabIndex={-1}
          className={styles.section}
          aria-labelledby="titulo-funcionalidades"
        >
          <div className={styles.sectionHeading}>
            <div>
              <p className={styles.eyebrow}>01 / FUNCIONALIDADES</p>
              <h2 id="titulo-funcionalidades">Cada etapa, en su lugar.</h2>
            </div>
            <p>
              SIGMA conecta el trabajo de campo y la revisión de información
              para acompañar el monitoreo ocupacional de principio a fin.
            </p>
          </div>
          <div className={styles.featureGrid}>
            {funcionalidades.map(
              ({ numero, icono: Icono, titulo, texto, detalle }) => (
                <article className={styles.feature} key={numero}>
                  <div className={styles.featureTop}>
                    <Icono size={27} stroke={1.5} aria-hidden />
                    <span>{numero}</span>
                  </div>
                  <h3>{titulo}</h3>
                  <p>{texto}</p>
                  <div className={styles.featureDetail}>{detalle}</div>
                </article>
              ),
            )}
          </div>
          <p className={styles.scopeNote}>
            Las funciones, los formatos y la compatibilidad de equipos dependen
            de los módulos habilitados y de la configuración de cada proyecto.
          </p>
        </section>
        <section
          id="beneficios"
          tabIndex={-1}
          className={styles.benefits}
          aria-labelledby="titulo-beneficios"
        >
          <div>
            <p className={styles.eyebrow}>02 / BENEFICIOS</p>
            <h2 id="titulo-beneficios">
              Menos dispersión.
              <br />
              <em>Más trazabilidad.</em>
            </h2>
            <p className={styles.benefitsIntro}>
              Dale continuidad a la información que tu equipo recoge cada día.
            </p>
            <a className={styles.textLink} href="#contacto">
              Conversemos sobre tu proyecto{" "}
              <IconArrowUpRight size={18} aria-hidden />
            </a>
          </div>
          <div className={styles.benefitList}>
            {[
              [
                "Menos digitación repetida",
                "Aprovecha los registros y archivos compatibles a lo largo del proceso.",
              ],
              [
                "Información centralizada",
                "Consulta el trabajo de tu proyecto desde un mismo espacio.",
              ],
              [
                "Más trazabilidad",
                "Sigue el recorrido de los datos, desde su registro hasta la revisión.",
              ],
              [
                "Entregables con contexto",
                "Prepara documentos a partir de la información de tu operación.",
              ],
            ].map(([titulo, texto], i) => (
              <article key={titulo}>
                <span>0{i + 1}</span>
                <div>
                  <h3>{titulo}</h3>
                  <p>{texto}</p>
                </div>
                <IconCheck size={19} aria-hidden />
              </article>
            ))}
          </div>
        </section>
        <section
          id="contacto"
          tabIndex={-1}
          className={styles.contact}
          aria-labelledby="titulo-contacto"
        >
          <div>
            <p className={styles.eyebrow}>03 / CONTACTO</p>
            <h2 id="titulo-contacto">
              Tu próximo paso
              <br />
              empieza con una conversación.
            </h2>
            <p>
              Conoce a Ceneris y cuéntanos qué necesita tu equipo. El alcance de
              la solución se define según tu proyecto.
            </p>
          </div>
          <div className={styles.contactCard}>
            <span className={styles.contactLabel}>HABLEMOS DE SIGMA</span>
            <a href="mailto:desarrollo@ceneris.com">
              <IconMail size={21} aria-hidden />
              <span>
                <small>Escríbenos</small>desarrollo@ceneris.com
              </span>
              <IconArrowUpRight size={19} aria-hidden />
            </a>
            <a
              href="https://ceneris.com/"
              target="_blank"
              rel="noopener noreferrer"
            >
              <IconWorld size={21} aria-hidden />
              <span>
                <small>Conoce la empresa</small>ceneris.com
              </span>
              <IconArrowUpRight size={19} aria-hidden />
              <span className={styles.srOnly}>
                {" "}
                (abre en una nueva pestaña)
              </span>
            </a>
            <p>
              ¿Ya tienes una cuenta?{" "}
              <Link href="/login">Ingresar a SIGMA →</Link>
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
          <Image src="/images/sigma-logo.png" alt="" width={58} height={38} />
          <span>
            SIGMA<small>POR CENERIS</small>
          </span>
        </a>
        <p>Monitoreo ocupacional del campo al informe.</p>
        <a href="#inicio">Volver al inicio ↑</a>
      </footer>
    </div>
  );
}
