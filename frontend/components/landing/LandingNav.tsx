"use client";
import { useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { IconArrowUpRight, IconMenu2, IconX } from "@tabler/icons-react";
import styles from "./landing.module.css";
const enlaces = [
  ["inicio", "Inicio"],
  ["funcionalidades", "Funcionalidades"],
  ["beneficios", "Beneficios"],
  ["contacto", "Contacto"],
];
export function LandingNav() {
  const [abierto, setAbierto] = useState(false);
  const boton = useRef<HTMLButtonElement>(null);
  return (
    <header
      className={styles.header}
      onKeyDown={(event) => {
        if (event.key === "Escape" && abierto) {
          setAbierto(false);
          boton.current?.focus();
        }
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setAbierto(false);
        }
      }}
    >
      <a
        href="#inicio"
        className={styles.brand}
        aria-label="SIGMA, inicio"
        onClick={() => setAbierto(false)}
      >
        <Image
          src="/images/sigma-dark.png"
          alt=""
          width={66}
          height={38}
          style={{ height: "auto" }}
          priority
        />
        <span>
          SIGMA<small>por Ceneris</small>
        </span>
      </a>
      <Link
        className={styles.mobileAccess}
        href="/login"
        aria-label="Ingresar a SIGMA"
        onClick={() => setAbierto(false)}
      >
        Ingresar
      </Link>
      <button
        ref={boton}
        className={styles.menuToggle}
        type="button"
        aria-expanded={abierto}
        aria-controls="menu-landing"
        aria-label={abierto ? "Cerrar menú" : "Abrir menú"}
        onClick={() => setAbierto((actual) => !actual)}
      >
        {abierto ? (
          <IconX size={23} aria-hidden />
        ) : (
          <IconMenu2 size={23} aria-hidden />
        )}
      </button>
      <nav
        id="menu-landing"
        aria-label="Menú principal"
        className={`${styles.nav} ${abierto ? styles.navOpen : ""}`}
      >
        {enlaces.map(([id, texto]) => (
          <a
            key={id}
            href={`#${id}`}
            onClick={() => {
              setAbierto(false);
              document.getElementById(id)?.focus({ preventScroll: true });
            }}
          >
            {texto}
          </a>
        ))}
        <Link className={styles.navAccess} href="/login">
          Ingresar a SIGMA <IconArrowUpRight size={17} aria-hidden />
        </Link>
      </nav>
    </header>
  );
}
