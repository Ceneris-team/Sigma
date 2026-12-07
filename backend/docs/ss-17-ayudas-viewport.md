# SS-17 — Ayudas emergentes dentro de la pantalla

El componente compartido `Ayuda`, utilizado por las siglas y explicaciones del módulo de gases, mide el contenido antes de mostrarlo. Si no cabe abajo y hay más espacio arriba, abre hacia arriba. El ancho respeta los bordes del área visible, incluido el viewport reducido por zoom o teclado móvil.

Los textos que no caben en altura admiten desplazamiento dentro del panel, sin cerrarlo. La ayuda mantiene el portal fuera de tablas y contenedores con overflow, se reajusta al cambiar el tamaño de pantalla y conserva Escape y el cierre al salir o desplazar el contenedor exterior.

Validación local: typecheck y ESLint correctos; cuatro pruebas de geometría aprobadas (`node --test lib/posicion-ayuda.test.mjs`, desde frontend). Se montó el componente real en un navegador aislado y se comprobaron apertura superior, contenedor con overflow, desplazamiento interno, Escape, ancho móvil de 280 px y reajuste al redimensionar. No equivale a un E2E completo de la aplicación autenticada ni a aprobación de QA.
