import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

/**
 * Escena de la landing: un detector de gases descansa sobre su ficha de campo,
 * sus lecturas salen como un trazo y ese mismo trazo termina impreso en el
 * informe. Todo depende del scroll; no hay animación en reposo, así que solo se
 * dibuja cuando algo cambia.
 */

const COLOR = {
  mesa: new THREE.Color("#14474b"),
  noche: new THREE.Color("#0a1f2c"),
  ambar: "#eba51c",
  goma: "#16242b",
  tinta: "#10283a",
  papel: "#f3f5f0",
  trazo: "#7cf0d8",
  trazoImpreso: "#0f7c70",
};

const CAMARA_Z = 12;
const FOV = 30;
const MEDIO_ALTO = Math.tan((FOV * Math.PI) / 360) * CAMARA_Z;

/** Lecturas de ejemplo de una jornada (CO en ppm). No provienen de un cliente. */
const LECTURAS = [
  2, 3, 2, 6, 5, 11, 9, 13, 10, 15, 12, 19, 14, 16, 12, 15, 13, 18, 16, 21,
];
const LECTURA_MAX = 24;
const TRAZO_ALTO = 0.34;

/** x, y, z, giro x, giro y, giro z, escala */
type Pose = [number, number, number, number, number, number, number];
type Cuadro = {
  detector: Pose;
  ficha: Pose;
  informe: Pose;
  trazo: Pose;
  /** 0 = mesa de trabajo iluminada, 1 = fondo nocturno */
  noche: number;
  /** porción dibujada del trazo */
  avance: number;
  /** 0 = trazo en el aire, 1 = trazo impreso en el informe */
  impreso: number;
};
type Clave = { y: number; cuadro: Cuadro };

function cuadros(ancho: number, angosto: boolean) {
  const w = ancho;
  if (angosto) {
    const lejos: Pose = [w * 0.1, -8, -0.4, -0.5, 0, 0.3, 0.8];
    const trazo: Pose = [-w * 0.23, -0.85, 0.6, 0, 0, 0, w * 1.05];
    return {
      inicio: {
        detector: [w * 0.29, 0.1, 0.3, 0, 0, -0.32, 1.72],
        ficha: [w * -0.22, 0.0, -0.28, 0, 0, 0.14, 1.62],
        informe: lejos,
        trazo,
        noche: 0,
        avance: 0,
        impreso: 0,
      },
      intro: {
        detector: [w * 0.43, 0.1, 0.9, 0.2, -0.75, 0.16, 1.55],
        ficha: [-w * 0.3, 1.5, -1.4, -0.4, 0.35, 0.16, 1.6],
        informe: lejos,
        trazo,
        noche: 0.45,
        avance: 0,
        impreso: 0,
      },
      campo: {
        detector: [-w * 0.36, 1.05, 1.1, 0.08, 0.5, 0.08, 1.42],
        ficha: [w * 0.28, 0.1, -0.7, -0.06, -0.3, -0.05, 1.6],
        informe: lejos,
        trazo,
        noche: 0.7,
        avance: 0,
        impreso: 0,
      },
      analisis: {
        detector: [-w * 0.42, 1.95, 0.5, 0.04, 0.42, 0.05, 1.27],
        ficha: [w * 1.6, 6.5, -0.7, -0.3, -0.6, -0.3, 1.6],
        informe: lejos,
        trazo,
        noche: 1,
        avance: 1,
        impreso: 0,
      },
      informe: {
        detector: [w * 0.49, -0.65, 1.1, -0.1, -0.45, -0.2, 1.02],
        ficha: [w * 1.6, 7.5, -0.7, -0.3, -0.6, -0.3, 1.6],
        informe: [-w * 0.08, 1.35, -0.2, -0.06, 0.22, 0.03, 1.6],
        trazo,
        noche: 0.6,
        avance: 1,
        impreso: 1,
      },
    } satisfies Record<string, Cuadro>;
  }
  const lejos: Pose = [w * 0.5, -10, -0.4, -0.7, -0.2, 0.3, 1.6];
  // En pantallas bajas el texto sube: el trazo se encoge y sube con él
  const trazo: Pose =
    w > MEDIO_ALTO * 1.95
      ? [-w * 0.34, 1.05, 0.7, 0, -0.1, 0, 5.6]
      : [-w * 0.36, 0.45, 0.7, 0, -0.1, 0, w * 1.12];
  return {
    inicio: {
      detector: [w * 0.47, -0.12, 0.35, 0, 0, -0.24, 1.5],
      ficha: [w * 0.63, -0.55, -0.28, 0, 0, 0.13, 1.62],
      informe: lejos,
      trazo,
      noche: 0,
      avance: 0,
      impreso: 0,
    },
    intro: {
      detector: [w * 0.44, -0.1, 1.3, 0.24, -0.8, 0.14, 1.3],
      ficha: [w * 0.76, 0.1, -1.9, -0.45, -0.35, 0.22, 1.5],
      informe: lejos,
      trazo,
      noche: 0.45,
      avance: 0,
      impreso: 0,
    },
    campo: {
      detector: [w * 0.2, -0.5, 1.3, 0.08, 0.5, 0.08, 1.12],
      ficha: [w * 0.57, 0.02, -0.7, -0.06, -0.34, -0.05, 1.62],
      informe: lejos,
      trazo,
      noche: 0.7,
      avance: 0,
      impreso: 0,
    },
    analisis: {
      detector: [-w * 0.58, 0, 0.5, 0.05, 0.46, 0.05, 1.42],
      ficha: [w * 1.7, 5.5, -0.7, -0.3, -0.8, -0.4, 1.62],
      informe: lejos,
      trazo,
      noche: 1,
      avance: 1,
      impreso: 0,
    },
    informe: {
      detector: [w * 0.73, -1.4, 1.2, -0.12, -0.5, -0.2, 0.8],
      ficha: [w * 1.7, 7, -0.7, -0.3, -0.8, -0.4, 1.62],
      informe: [w * 0.42, 0, -0.2, -0.07, -0.3, 0.04, 1.62],
      trazo,
      noche: 0.6,
      avance: 1,
      impreso: 1,
    },
  } satisfies Record<string, Cuadro>;
}

const mezclar = (a: number, b: number, t: number) => a + (b - a) * t;
const suave = (t: number) => t * t * (3 - 2 * t);

function mezclarCuadro(a: Cuadro, b: Cuadro, t: number): Cuadro {
  const pose = (p: Pose, q: Pose) =>
    p.map((valor, i) => mezclar(valor, q[i], t)) as Pose;
  return {
    detector: pose(a.detector, b.detector),
    ficha: pose(a.ficha, b.ficha),
    informe: pose(a.informe, b.informe),
    trazo: pose(a.trazo, b.trazo),
    noche: mezclar(a.noche, b.noche, t),
    avance: mezclar(a.avance, b.avance, t),
    impreso: mezclar(a.impreso, b.impreso, t),
  };
}

function aplicar(objeto: THREE.Object3D, pose: Pose) {
  objeto.position.set(pose[0], pose[1], pose[2]);
  objeto.rotation.set(pose[3], pose[4], pose[5]);
  objeto.scale.setScalar(pose[6]);
}

function lienzo(ancho: number, alto: number) {
  const canvas = document.createElement("canvas");
  canvas.width = ancho;
  canvas.height = alto;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D no disponible");
  const textura = new THREE.CanvasTexture(canvas);
  textura.colorSpace = THREE.SRGBColorSpace;
  textura.anisotropy = 8;
  return { ctx, textura };
}

function lecturaEn(t: number) {
  const pos = Math.min(Math.max(t, 0), 1) * (LECTURAS.length - 1);
  const i = Math.min(Math.floor(pos), LECTURAS.length - 2);
  return mezclar(LECTURAS[i], LECTURAS[i + 1], pos - i);
}

function crearDetector(fuente: string) {
  const grupo = new THREE.Group();
  const ambar = new THREE.MeshPhysicalMaterial({
    color: COLOR.ambar,
    roughness: 0.48,
    clearcoat: 0.25,
    clearcoatRoughness: 0.45,
  });
  const goma = new THREE.MeshStandardMaterial({
    color: COLOR.goma,
    roughness: 0.82,
  });
  const metal = new THREE.MeshStandardMaterial({
    color: "#b9c2c4",
    roughness: 0.28,
    metalness: 1,
  });

  const pieza = (
    geometria: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
  ) => {
    const malla = new THREE.Mesh(geometria, material);
    malla.position.set(x, y, z);
    malla.castShadow = true;
    malla.receiveShadow = true;
    grupo.add(malla);
    return malla;
  };

  // Carcasa ámbar con protección de goma en la cintura y las cabeceras
  pieza(new RoundedBoxGeometry(1.5, 2.5, 0.62, 6, 0.2), ambar, 0, 0, 0);
  pieza(new RoundedBoxGeometry(1.58, 0.3, 0.68, 5, 0.12), goma, 0, 1.06, 0);
  pieza(new RoundedBoxGeometry(1.58, 0.24, 0.68, 5, 0.11), goma, 0, -1.1, 0);
  pieza(new RoundedBoxGeometry(1.57, 0.7, 0.44, 5, 0.12), goma, 0, -0.1, 0);

  // Luz de alarma en la cabecera
  const luz = new THREE.MeshStandardMaterial({
    color: "#c8331d",
    emissive: "#ff4a26",
    emissiveIntensity: 0.35,
    roughness: 0.3,
  });
  pieza(new RoundedBoxGeometry(0.62, 0.12, 0.3, 4, 0.05), luz, 0, 1.22, 0.06);

  // Marco y pantalla
  pieza(new RoundedBoxGeometry(1.22, 0.98, 0.1, 5, 0.08), goma, 0, 0.32, 0.3);
  const { ctx, textura } = lienzo(640, 500);
  const pantalla = new THREE.Mesh(
    new THREE.PlaneGeometry(1.06, 0.83),
    new THREE.MeshBasicMaterial({ map: textura, toneMapped: false }),
  );
  pantalla.position.set(0, 0.32, 0.353);
  grupo.add(pantalla);

  let ultimo = -1;
  const mostrar = (co: number) => {
    const valor = Math.round(co);
    if (valor === ultimo) return false;
    ultimo = valor;
    ctx.fillStyle = "#cfe0cf";
    ctx.fillRect(0, 0, 640, 500);
    ctx.strokeStyle = "#7f9688";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(320, 24);
    ctx.lineTo(320, 476);
    ctx.moveTo(24, 250);
    ctx.lineTo(616, 250);
    ctx.stroke();
    ctx.fillStyle = "#14261f";
    (
      [
        ["LEL", "0", "%", 0, 0],
        ["O₂", "20.8", "%VOL", 1, 0],
        ["CO", String(valor), "PPM", 0, 1],
        ["H₂S", "0", "PPM", 1, 1],
      ] as const
    ).forEach(([gas, lectura, unidad, col, fila]) => {
      const x = 34 + col * 310;
      const y = 28 + fila * 240;
      ctx.font = `600 40px ${fuente}`;
      ctx.textAlign = "left";
      ctx.fillText(gas, x, y + 40);
      ctx.font = `500 30px ${fuente}`;
      ctx.textAlign = "right";
      ctx.fillText(unidad, x + 258, y + 38);
      ctx.font = `600 122px ${fuente}`;
      ctx.fillText(lectura, x + 258, y + 172);
    });
    textura.needsUpdate = true;
    return true;
  };
  mostrar(LECTURAS[0]);

  // Entradas de los cuatro sensores
  for (let i = 0; i < 4; i++) {
    const x = -0.45 + i * 0.3;
    const aro = pieza(
      new THREE.TorusGeometry(0.09, 0.022, 12, 32),
      metal,
      x,
      -0.42,
      0.315,
    );
    aro.castShadow = false;
    const boca = pieza(
      new THREE.CylinderGeometry(0.085, 0.085, 0.03, 28),
      goma,
      x,
      -0.42,
      0.305,
    );
    boca.rotation.x = Math.PI / 2;
  }

  // Botones
  for (let i = 0; i < 3; i++) {
    const boton = pieza(
      new THREE.CapsuleGeometry(0.1, i === 1 ? 0.16 : 0.06, 8, 20),
      goma,
      -0.42 + i * 0.42,
      -0.75,
      0.28,
    );
    boton.rotation.z = Math.PI / 2;
    boton.scale.z = 0.7;
  }

  // Tornillos y pinza posterior
  for (const [x, y] of [
    [-0.62, 0.86],
    [0.62, 0.86],
    [-0.62, -0.92],
    [0.62, -0.92],
  ]) {
    const tornillo = pieza(
      new THREE.CylinderGeometry(0.045, 0.045, 0.03, 18),
      metal,
      x,
      y,
      0.305,
    );
    tornillo.rotation.x = Math.PI / 2;
  }
  pieza(new RoundedBoxGeometry(0.46, 1.3, 0.09, 4, 0.04), metal, 0, 0.2, -0.4);

  return { grupo, mostrar };
}

const HOJA = { ancho: 2.4, alto: 3.3, px: 960, py: 1320 };

function crearHoja(textura: THREE.Texture) {
  const grupo = new THREE.Group();
  const hoja = new THREE.Mesh(
    new THREE.BoxGeometry(HOJA.ancho, HOJA.alto, 0.012),
    new THREE.MeshStandardMaterial({ color: COLOR.papel, roughness: 0.92 }),
  );
  hoja.castShadow = true;
  hoja.receiveShadow = true;
  const cara = new THREE.Mesh(
    new THREE.PlaneGeometry(HOJA.ancho, HOJA.alto),
    new THREE.MeshStandardMaterial({ map: textura, roughness: 0.92 }),
  );
  cara.position.z = 0.008;
  cara.receiveShadow = true;
  grupo.add(hoja, cara);
  return grupo;
}

function encabezadoHoja(
  ctx: CanvasRenderingContext2D,
  fuente: string,
  titulo: string,
) {
  ctx.fillStyle = COLOR.papel;
  ctx.fillRect(0, 0, HOJA.px, HOJA.py);
  ctx.fillStyle = COLOR.tinta;
  ctx.font = `700 50px ${fuente}`;
  ctx.fillText(titulo, 70, 128);
  ctx.fillRect(70, 164, 820, 6);
  ctx.font = `500 24px ${fuente}`;
  ctx.fillStyle = "#4a5f6b";
  ctx.fillText("Datos de ejemplo", 70, 210);
}

function crearFicha(fuente: string) {
  const { ctx, textura } = lienzo(HOJA.px, HOJA.py);
  encabezadoHoja(ctx, fuente, "Ficha de monitoreo");
  ctx.strokeStyle = "#9fb0b3";
  ctx.lineWidth = 3;
  ["Proyecto", "Área", "Equipo", "Responsable"].forEach((campo, i) => {
    const y = 300 + i * 78;
    ctx.fillStyle = COLOR.tinta;
    ctx.font = `600 27px ${fuente}`;
    ctx.fillText(campo, 70, y);
    ctx.beginPath();
    ctx.moveTo(270, y + 8);
    ctx.lineTo(890, y + 8);
    ctx.stroke();
  });
  const columnas = ["Hora", "LEL %", "O₂ %", "CO ppm", "H₂S ppm"];
  const y0 = 640;
  ctx.fillStyle = "#dbe6e2";
  ctx.fillRect(70, y0, 820, 66);
  ctx.fillStyle = COLOR.tinta;
  columnas.forEach((c, i) => ctx.fillText(c, 88 + i * 164, y0 + 43));
  for (let f = 0; f <= 8; f++) {
    ctx.beginPath();
    ctx.moveTo(70, y0 + 66 + f * 66);
    ctx.lineTo(890, y0 + 66 + f * 66);
    ctx.stroke();
  }
  for (let c = 0; c <= 5; c++) {
    ctx.beginPath();
    ctx.moveTo(70 + c * 164, y0);
    ctx.lineTo(70 + c * 164, y0 + 594);
    ctx.stroke();
  }
  ctx.fillStyle = "#1d4f8c";
  ctx.font = `500 28px ${fuente}`;
  for (let f = 0; f < 5; f++) {
    const fila = [
      `${String(8 + f).padStart(2, "0")}:00`,
      "0",
      "20.8",
      String(LECTURAS[f * 2]),
      "0",
    ];
    fila.forEach((v, i) => ctx.fillText(v, 88 + i * 164, y0 + 110 + f * 66));
  }
  textura.needsUpdate = true;
  return crearHoja(textura);
}

/** Zona de la gráfica en la hoja del informe, en píxeles de su textura. */
const GRAFICA = { x: 90, y: 640, ancho: 780 };

function crearInforme(fuente: string) {
  const { ctx, textura } = lienzo(HOJA.px, HOJA.py);
  encabezadoHoja(ctx, fuente, "Informe de monitoreo");
  const renglones = (y: number, anchos: number[]) => {
    ctx.fillStyle = "#c3cfcf";
    anchos.forEach((a, i) => ctx.fillRect(70, y + i * 38, a, 14));
  };
  renglones(268, [800, 770, 520]);
  ctx.fillStyle = COLOR.tinta;
  ctx.font = `600 32px ${fuente}`;
  ctx.fillText("Lecturas de la jornada", 70, 450);
  const alto = GRAFICA.ancho * TRAZO_ALTO;
  const base = GRAFICA.y + 150;
  ctx.strokeStyle = "#c9d5d3";
  ctx.lineWidth = 3;
  for (let i = 0; i <= 3; i++) {
    const y = base - (alto / 3) * i;
    ctx.beginPath();
    ctx.moveTo(70, y);
    ctx.lineTo(890, y);
    ctx.stroke();
  }
  ctx.fillStyle = "#4a5f6b";
  ctx.font = `500 25px ${fuente}`;
  ctx.fillText("08:00", 70, base + 44);
  ctx.textAlign = "center";
  ctx.fillText("12:00", 480, base + 44);
  ctx.textAlign = "right";
  ctx.fillText("16:00", 890, base + 44);
  ctx.textAlign = "left";
  renglones(920, [800, 760, 800, 610]);
  ctx.strokeStyle = "#8ea1a5";
  for (const x of [70, 540]) {
    ctx.beginPath();
    ctx.moveTo(x, 1190);
    ctx.lineTo(x + 350, 1190);
    ctx.stroke();
  }
  ctx.fillStyle = "#4a5f6b";
  ctx.fillText("Elaborado por", 70, 1230);
  ctx.fillText("Revisado por", 540, 1230);
  textura.needsUpdate = true;

  const grupo = new THREE.Group();
  // Dos hojas detrás: el informe es un documento, no una lámina
  for (let i = 2; i >= 1; i--) {
    const { textura: blanco, ctx: c } = lienzo(8, 8);
    c.fillStyle = COLOR.papel;
    c.fillRect(0, 0, 8, 8);
    const hoja = crearHoja(blanco);
    hoja.position.set(i * 0.07, -i * 0.05, -i * 0.05);
    hoja.rotation.z = -i * 0.025;
    grupo.add(hoja);
  }
  grupo.add(crearHoja(textura));
  const escala = HOJA.ancho / HOJA.px;
  const ancla = new THREE.Object3D();
  ancla.position.set(
    (GRAFICA.x - HOJA.px / 2) * escala,
    (HOJA.py / 2 - base) * escala,
    0.022,
  );
  ancla.scale.setScalar(GRAFICA.ancho * escala);
  grupo.add(ancla);
  return { grupo, ancla };
}

const SEGMENTOS = 420;
const LADOS = 10;

function crearTrazo(fuente: string) {
  const grupo = new THREE.Group();
  const curva = new THREE.CatmullRomCurve3(
    LECTURAS.map(
      (v, i) =>
        new THREE.Vector3(
          i / (LECTURAS.length - 1),
          (v / LECTURA_MAX) * TRAZO_ALTO,
          0,
        ),
    ),
    false,
    "catmullrom",
    0.25,
  );
  const material = new THREE.MeshBasicMaterial({
    color: COLOR.trazo,
    toneMapped: false,
  });
  const geometria = new THREE.TubeGeometry(curva, SEGMENTOS, 0.0042, LADOS);
  const linea = new THREE.Mesh(geometria, material);
  const punta = new THREE.Mesh(
    new THREE.SphereGeometry(0.0115, 20, 20),
    material,
  );
  grupo.add(linea, punta);

  // Eje horario; se desvanece cuando el trazo pasa al papel
  const { ctx, textura } = lienzo(2048, 160);
  ctx.strokeStyle = "rgba(214,238,232,.55)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, 10);
  ctx.lineTo(2048, 10);
  ctx.stroke();
  ctx.fillStyle = "#d6eee8";
  ctx.font = `500 46px ${fuente}`;
  ctx.fillText("08:00", 0, 78);
  ctx.textAlign = "center";
  ctx.fillText("12:00", 1024, 78);
  ctx.textAlign = "right";
  ctx.fillText("16:00", 2048, 78);
  const ejeMaterial = new THREE.MeshBasicMaterial({
    map: textura,
    transparent: true,
    toneMapped: false,
    depthWrite: false,
  });
  const eje = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 160 / 2048),
    ejeMaterial,
  );
  eje.position.set(0.5, -0.045, 0);
  grupo.add(eje);

  const enAire = new THREE.Color(COLOR.trazo);
  const enPapel = new THREE.Color(COLOR.trazoImpreso);
  const dibujar = (avance: number, impreso: number) => {
    const visibles = Math.round(avance * SEGMENTOS);
    geometria.setDrawRange(0, visibles * LADOS * 6);
    grupo.visible = visibles > 0;
    punta.position.copy(curva.getPointAt(visibles / SEGMENTOS));
    material.color.lerpColors(enAire, enPapel, impreso);
    ejeMaterial.opacity =
      Math.min(avance * 4, 1) * (1 - Math.min(impreso * 3, 1));
    return punta.position.x;
  };
  return { grupo, dibujar };
}

function crearLapicero() {
  const grupo = new THREE.Group();
  const cuerpo = new THREE.MeshPhysicalMaterial({
    color: "#0f2b52",
    roughness: 0.35,
    clearcoat: 0.5,
  });
  const metal = new THREE.MeshStandardMaterial({
    color: "#d6dcdc",
    metalness: 1,
    roughness: 0.25,
  });
  const parte = (g: THREE.BufferGeometry, m: THREE.Material, y: number) => {
    const malla = new THREE.Mesh(g, m);
    malla.position.y = y;
    malla.castShadow = true;
    grupo.add(malla);
  };
  parte(new THREE.CapsuleGeometry(0.062, 1.5, 8, 24), cuerpo, 0);
  parte(new THREE.CylinderGeometry(0.066, 0.066, 0.08, 24), metal, 0.22);
  const conica = new THREE.CylinderGeometry(0.056, 0.012, 0.26, 24);
  parte(conica, metal, -0.9);
  const clip = new THREE.Mesh(
    new RoundedBoxGeometry(0.035, 0.5, 0.03, 3, 0.012),
    metal,
  );
  clip.position.set(0, 0.52, 0.08);
  grupo.add(clip);
  // Apoyado sobre la ficha: se mueve con ella
  grupo.position.set(-0.82, -0.86, 0.08);
  grupo.rotation.z = -0.62;
  return grupo;
}

export function montarEscena(
  canvas: HTMLCanvasElement,
  escenario: HTMLElement,
  fuente: string,
) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const escena = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const entorno = pmrem.fromScene(new RoomEnvironment(), 0.04);
  escena.environment = entorno.texture;
  escena.environmentIntensity = 0.3;
  pmrem.dispose();

  const camara = new THREE.PerspectiveCamera(FOV, 1, 0.5, 60);
  camara.position.z = CAMARA_Z;

  // Una lámpara cálida cae sobre el objeto; el resto queda en penumbra
  const lampara = new THREE.SpotLight("#ffe9c4", 620, 0, 0.42, 0.95, 2);
  lampara.position.set(-7, 8, 9.5);
  lampara.castShadow = true;
  lampara.shadow.mapSize.set(2048, 2048);
  lampara.shadow.camera.near = 4;
  lampara.shadow.camera.far = 34;
  lampara.shadow.radius = 6;
  lampara.shadow.normalBias = 0.02;
  const contraluz = new THREE.DirectionalLight("#7fd8d0", 1.3);
  contraluz.position.set(8, -3, 1.5);
  escena.add(lampara, lampara.target, contraluz);

  const mesaMaterial = new THREE.MeshStandardMaterial({ roughness: 0.95 });
  const mesa = new THREE.Mesh(new THREE.PlaneGeometry(90, 60), mesaMaterial);
  // La sombra va en su propio plano para apagarla cuando los objetos despegan
  const sombraMaterial = new THREE.ShadowMaterial({ color: "#021014" });
  const sombra = new THREE.Mesh(mesa.geometry, sombraMaterial);
  sombra.position.z = 0.01;
  sombra.receiveShadow = true;
  mesa.add(sombra);
  escena.add(mesa);

  const detector = crearDetector(fuente);
  const ficha = crearFicha(fuente);
  ficha.add(crearLapicero());
  const informe = crearInforme(fuente);
  const trazo = crearTrazo(fuente);
  escena.add(detector.grupo, ficha, informe.grupo, trazo.grupo);

  const quieto = window.matchMedia("(prefers-reduced-motion: reduce)");
  const punteroFino = window.matchMedia("(hover: hover) and (pointer: fine)");
  let claves: Clave[] = [];
  let pedido = 0;
  let previo = 0;
  let visible = true;
  const giro = { x: 0, y: 0, ox: 0, oy: 0 };

  const posAncla = new THREE.Vector3();
  const giroAncla = new THREE.Quaternion();
  const escalaAncla = new THREE.Vector3();

  const cuadroEn = (y: number): Cuadro => {
    const ultima = claves[claves.length - 1];
    if (y <= claves[0].y) return claves[0].cuadro;
    if (y >= ultima.y) return ultima.cuadro;
    const i = claves.findIndex((c) => c.y > y);
    const a = claves[i - 1];
    const b = claves[i];
    const t = (y - a.y) / (b.y - a.y);
    if (quieto.matches) return t < 0.5 ? a.cuadro : b.cuadro;
    return mezclarCuadro(a.cuadro, b.cuadro, suave(t));
  };

  const dibujar = () => {
    const c = cuadroEn(quieto.matches ? 0 : window.scrollY);
    aplicar(detector.grupo, c.detector);
    detector.grupo.rotation.x += giro.x;
    detector.grupo.rotation.y += giro.y;
    aplicar(ficha, c.ficha);
    aplicar(informe.grupo, c.informe);
    aplicar(trazo.grupo, c.trazo);
    if (c.impreso > 0) {
      informe.grupo.updateMatrixWorld(true);
      informe.ancla.matrixWorld.decompose(posAncla, giroAncla, escalaAncla);
      trazo.grupo.position.lerp(posAncla, c.impreso);
      trazo.grupo.quaternion.slerp(giroAncla, c.impreso);
      trazo.grupo.scale.lerp(escalaAncla, c.impreso);
    }
    const cabeza = trazo.dibujar(c.avance, c.impreso);
    detector.mostrar(lecturaEn(cabeza));
    mesaMaterial.color.lerpColors(COLOR.mesa, COLOR.noche, c.noche);
    mesa.position.z = mezclar(-0.32, -3.4, Math.min(c.noche * 1.5, 1));
    sombraMaterial.opacity = 0.62 * Math.max(0, 1 - c.noche * 1.7);
    lampara.target.position.set(
      mezclar(c.detector[0], c.informe[0], c.impreso),
      mezclar(c.detector[1], c.informe[1], c.impreso),
      0,
    );
    renderer.render(escena, camara);
  };

  const paso = (ahora: number) => {
    pedido = 0;
    if (!visible || claves.length === 0) return;
    const dt = Math.min((ahora - previo) / 1000, 0.05);
    previo = ahora;
    // El scroll ya interpola las poses. Solo el puntero necesita inercia.
    const k = (1 - Math.exp(-dt * 8)) * 0.6;
    giro.x += (giro.ox - giro.x) * k;
    giro.y += (giro.oy - giro.y) * k;
    dibujar();
    const enMovimiento =
      !quieto.matches &&
      Math.abs(giro.ox - giro.x) + Math.abs(giro.oy - giro.y) > 0.002;
    if (enMovimiento) pedido = requestAnimationFrame(paso);
  };
  const pedir = () => {
    if (pedido || !visible) return;
    previo = performance.now();
    pedido = requestAnimationFrame(paso);
  };

  const medir = () => {
    const ancho = canvas.clientWidth;
    const alto = canvas.clientHeight;
    if (!ancho || !alto) {
      claves = [];
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(ancho, alto, false);
    camara.aspect = ancho / alto;
    camara.updateProjectionMatrix();

    const estilo = getComputedStyle(escenario);
    const vertical = estilo.getPropertyValue("--vertical").trim() === "1";
    const c = cuadros(MEDIO_ALTO * camara.aspect, vertical);
    const cabecera = parseFloat(estilo.getPropertyValue("--cabecera"));
    const disponible = vertical ? window.innerHeight - cabecera : alto;
    const tramo = (nombre: string) => {
      const nodo = escenario.querySelector(`[data-escena="${nombre}"]`);
      const caja = nodo?.getBoundingClientRect();
      const arriba = (caja?.top ?? 0) + window.scrollY - cabecera;
      return {
        desde: arriba,
        hasta: arriba + (caja?.height ?? 0) - disponible,
      };
    };
    const campo = tramo("campo");
    const analisis = tramo("analisis");
    const final = tramo("informe");
    // El trazo empieza a dibujarse cuando el detector ya llegó a su sitio
    const sinTrazo: Cuadro = { ...c.analisis, avance: 0 };
    claves = [
      { y: 0, cuadro: c.inicio },
      { y: tramo("intro").desde, cuadro: c.intro },
      { y: campo.desde, cuadro: c.campo },
      { y: campo.hasta, cuadro: c.campo },
      { y: analisis.desde, cuadro: quieto.matches ? c.analisis : sinTrazo },
      { y: analisis.hasta, cuadro: c.analisis },
      {
        y: final.desde + (final.hasta - final.desde) * 0.35,
        cuadro: c.informe,
      },
    ].map((clave, i, todas) => ({
      ...clave,
      // En pantallas sin tramo fijo dos claves pueden coincidir
      y: Math.max(clave.y, i ? todas[i - 1].y + 1 : clave.y),
    }));
    pedir();
  };

  const alDesplazar = () => {
    if (quieto.matches) return;
    pedir();
  };
  const alMover = (e: PointerEvent) => {
    if (!punteroFino.matches || quieto.matches) return;
    giro.oy = (e.clientX / window.innerWidth - 0.5) * 0.22;
    giro.ox = (e.clientY / window.innerHeight - 0.5) * 0.14;
    pedir();
  };

  const tamanos = new ResizeObserver(medir);
  tamanos.observe(canvas);
  tamanos.observe(escenario);
  const presencia = new IntersectionObserver(([entrada]) => {
    visible = entrada.isIntersecting;
    pedir();
  });
  presencia.observe(escenario);
  window.addEventListener("scroll", alDesplazar, { passive: true });
  window.addEventListener("pointermove", alMover, { passive: true });
  quieto.addEventListener("change", medir);
  alDesplazar();

  return () => {
    cancelAnimationFrame(pedido);
    tamanos.disconnect();
    presencia.disconnect();
    window.removeEventListener("scroll", alDesplazar);
    window.removeEventListener("pointermove", alMover);
    quieto.removeEventListener("change", medir);
    escena.traverse((nodo) => {
      if (!(nodo instanceof THREE.Mesh)) return;
      nodo.geometry.dispose();
      const material = nodo.material as THREE.MeshBasicMaterial;
      material.map?.dispose();
      material.dispose();
    });
    entorno.dispose();
    lampara.shadow.map?.dispose();
    renderer.dispose();
  };
}
