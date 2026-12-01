/**
 * Entry point landing.html.
 *
 * Markup dipindah ke src/landing-markup.mjs; logika interaksi tetap di
 * landing.mjs (tidak diubah). Modul logika meng-query DOM saat
 * dievaluasi, jadi markup harus sudah ada sebelum import dijalankan.
 */
import { MARKUP } from './landing-markup.mjs?v=landing-js-1';

document.getElementById('app').innerHTML = MARKUP;

await import('./landing.mjs?v=landing-js-1');
