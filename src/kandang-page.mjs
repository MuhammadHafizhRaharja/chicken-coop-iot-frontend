/**
 * Entry point kandang.html.
 *
 * Markup dipindah ke src/kandang-markup.mjs; logika interaksi tetap di
 * kandang.mjs (tidak diubah). Modul logika meng-query DOM saat
 * dievaluasi, jadi markup harus sudah ada sebelum import dijalankan.
 */
import { MARKUP } from './kandang-markup.mjs?v=kandang-29';

document.getElementById('app').innerHTML = MARKUP;

await import('./kandang.mjs?v=kandang-29');
