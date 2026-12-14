import test from 'node:test';
import assert from 'node:assert/strict';
import { generadoresEnFuente } from './verificar-pdf-frontend.mjs';
test('SS-55: bloquea imports, exports, subrutas e importaciones dinámicas de generadores', () => {
  for (const code of ['import Pdf from "jspdf";', 'import { PDFDocument as D } from "pdf-lib";', 'export * from "@react-pdf/renderer";', 'const p = require("pdfmake/build/pdfmake");', 'await import("html2pdf.js");'])
    assert.ok(generadoresEnFuente(code).length > 0, code);
});
test('SS-55: bloquea impresión y constructores conocidos', () => {
  for (const code of ['window.print()', 'window["print"]()', 'globalThis.print()', 'new jsPDF()', 'PDFDocument.create()']) assert.ok(generadoresEnFuente(code).length > 0, code);
});
test('SS-55: permite lectores, descargas y texto de documentación', () => {
  assert.deepEqual(generadoresEnFuente('import { getDocument } from "pdfjs-dist"; await fetch("/api/cadena/pdf"); const ayuda = "new jsPDF()"; /* window.print() */'), []);
});
