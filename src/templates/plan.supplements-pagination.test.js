import test from 'node:test';
import assert from 'node:assert/strict';
import ejs from 'ejs';
import puppeteer from 'puppeteer';
import { makePlanPdfFixture } from './plan.fixture.js';
import { aggregatePdfMealEquivalences } from '../lib/pdfEquivalencias.js';

for (const count of [5, 60]) {
    test(`mantiene orden y encabezados de suplementos con ${count} filas`, async () => {
        const fixture = makePlanPdfFixture({ menuCount: 0, extras: true });
        fixture.plan.pdfCustomMeta.showPageMenus = false;
        fixture.plan.dinamicaDeportivaTabla = { activo: true, rows: [
            { disciplina: 'Gimnasio', frecuencia: '3 veces por semana', duracion: '60 min', activo: true },
        ] };
        fixture.plan.historialSuplementos = Array.from({ length: 16 }, (_, i) => ({
            nombre: `Historial ${i + 1}`, indicaciones: 'Texto de ejemplo.', activo: true, estado: 'ACTIVO',
        }));
        fixture.plan.suplementosTabla = Array.from({ length: count }, (_, i) => ({
            nombre: `Suplemento ${i + 1}`, indicaciones: 'Texto de ejemplo.', activo: true, estado: 'ACTIVO', duracion: '4 días',
        }));
        const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] });
        try {
            const page = await browser.newPage();
            await page.setRequestInterception(true);
            page.on('request', request => request.url().startsWith('data:') ? request.continue() : request.abort());
            await page.emulateMediaType('print');
            await page.setContent(await ejs.renderFile('src/templates/plan.ejs', { ...fixture, aggregatePdfMealEquivalences }));
            const pagination = await page.evaluate(() => window.__NORDER_PAGINATE_PDF__());
            assert.deepEqual(pagination.overflow, []);
            const grid = await page.evaluate(() => {
                const cells = selector => Array.from(document.querySelector(selector).tHead.rows[0].cells);
                const sports = cells('.supl-table-deportiva');
                const history = cells('.supl-table-historial');
                const norder = cells('.supl-table-norder');
                return {
                    starts: [sports[1], history[1], norder[1]].map(cell => cell.getBoundingClientRect().left),
                    ends: [sports.at(-1), history.at(-1), norder.at(-1)].map(cell => cell.getBoundingClientRect().left),
                    time: [sports[2], norder[2]].map(cell => cell.getBoundingClientRect().left),
                    labels: [sports, history, norder].map(row => row.at(-1).textContent.trim()),
                    values: Array.from(document.querySelector('.supl-table-norder tbody tr').cells).map(cell => cell.textContent.trim()),
                };
            });
            for (const edges of [grid.starts, grid.ends, grid.time]) {
                assert.ok(edges.every(edge => Math.abs(edge - edges[0]) < 0.5), 'Las líneas equivalentes deben coincidir entre tablas.');
            }
            assert.deepEqual(grid.labels, ['Estado', 'Estado', 'Estado']);
            assert.deepEqual(grid.values, ['Suplemento 1', 'Texto de ejemplo.', '4 días', 'ACTIVO']);
            const sections = await page.evaluate(() => Array.from(document.querySelectorAll('.supl-table-norder')).map(table => ({
                rows: Array.from(table.tBodies[0].rows).map(row => row.cells[0].textContent.trim()),
                columns: table.tHead.rows[0].cells.length,
                title: table.parentElement.querySelector('.section-title').textContent,
                page: Array.from(document.querySelectorAll('.page')).indexOf(table.closest('.page')),
                insidePage: table.getBoundingClientRect().bottom <= table.closest('.page').getBoundingClientRect().bottom - parseFloat(getComputedStyle(table.closest('.page')).paddingBottom) + 0.5,
            })));
            assert.deepEqual(sections.flatMap(section => section.rows), fixture.plan.suplementosTabla.map(row => row.nombre));
            assert.ok(sections.every(section => section.rows.length > 0 && section.columns === 4 && section.insidePage));
            assert.doesNotMatch(sections[0].title, /continuación/);
            if (count === 5) {
                assert.equal(sections.length, 1);
                assert.ok(sections[0].page > 0, 'La tabla completa pasa a la página siguiente.');
            } else {
                assert.ok(sections.length > 1);
                assert.ok(sections.slice(1).every(section => /continuación/.test(section.title)));
            }
        } finally { await browser.close(); }
    });
}
