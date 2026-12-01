/**
 * Entry point eggs.html.
 *
 * Markup dipindah ke src/eggs-markup.mjs; logika interaksi tetap di
 * eggs.mjs (tidak diubah). Modul logika meng-query DOM saat
 * dievaluasi, jadi markup harus sudah ada sebelum import dijalankan.
 */
import { MARKUP } from './eggs-markup.mjs?v=eggs-22';

document.getElementById('app').innerHTML = MARKUP;

await import('./eggs.mjs?v=eggs-22');
