import test from 'node:test';
import assert from 'node:assert/strict';
import ejs from 'ejs';
import prisma from '../lib/prisma.js';
import { makePlanPdfFixture } from '../templates/plan.fixture.js';
import {
    enrichPlanForPdf,
    getMenuPersistenceData,
    resolveBioEnergiaForPdf,
    resolveMasaMagraForPdf
} from './planes.controller.js';

test('guarda el barrido seleccionado y el modo de cada menú', () => {
    const selected = {
        id: 'segundo',
        nombre: 'Barrido 2',
        tiempos: [{ id: 'des', nombre: 'Desayuno' }],
        porciones: { cerealSinGr: 4 },
        distribucion: { des: { cerealSinGr: 4 } },
        kcalTotal: 280
    };
    const result = getMenuPersistenceData({
        tipoContenido: 'equivalencias',
        barridoEquivalencias: selected
    });
    assert.equal(result.tipoContenido, 'equivalencias');
    assert.deepEqual(result.barridoEquivalencias, selected);
});

test('mantiene platillos como comportamiento predeterminado', () => {
    assert.deepEqual(getMenuPersistenceData({}), {
        tipoContenido: 'platillos',
        barridoEquivalencias: null
    });
});

test('conserva la energía explícita de bioimpedancia sobre el barrido', () => {
    assert.equal(resolveBioEnergiaForPdf(1425, 1150), 1425);
});

test('usa las kcal del barrido cuando la energía de la valoración está vacía', () => {
    assert.equal(resolveBioEnergiaForPdf(null, 1150), 1150);
});

test('mantiene vacía la energía cuando no existe en valoración ni barrido', () => {
    assert.equal(resolveBioEnergiaForPdf(null, null), null);
});

test('conserva la masa magra explícita sobre el cálculo de dos componentes', () => {
    assert.equal(resolveMasaMagraForPdf(52.88, 52.8825), 52.88);
});

test('usa kg de masa magra de dos componentes para valoraciones históricas', () => {
    assert.equal(resolveMasaMagraForPdf(null, 53.702), 53.702);
});

test('mantiene vacía la masa magra cuando ninguna fuente tiene datos', () => {
    assert.equal(resolveMasaMagraForPdf(null, null), null);
});

test('el historial muestra el objetivo de la consulta y señala cuándo usa el del expediente', async (t) => {
    const assessments = [
        { id: 'actual', fecha: new Date('2026-12-14'), objetivo: 'Embarazo', pesoActual: 56 },
        { id: 'anterior', fecha: new Date('2026-10-19'), objetivo: 'Composición corporal', pesoActual: 55 },
        { id: 'legacy', fecha: new Date('2026-07-27'), objetivo: null, pesoActual: 54 },
        { id: 'borrado', fecha: new Date('2026-06-20'), objetivo: '', pesoActual: 53 },
    ];
    const stub = (delegate, method, implementation) => {
        const original = delegate[method];
        t.after(() => { delegate[method] = original; });
        delegate[method] = implementation;
    };
    let skipDateRange = false;
    let objetivoExpediente = 'Objetivo del expediente';
    stub(prisma.valoracion, 'findMany', async ({ where, select }) => {
        if (skipDateRange && where.fecha) return [];
        return assessments.map(({ objetivo, ...assessment }) => ({
            ...assessment,
            ...(select.objetivo && { objetivo }),
            paciente: select.paciente.select.datosEjercicio
                ? { datosEjercicio: { objetivo: objetivoExpediente } }
                : {},
        }));
    });
    stub(prisma.valoracion, 'findUnique', async () => null);
    stub(prisma.valoracion, 'findFirst', async () => null);
    stub(prisma.fotoSeguimiento, 'findMany', async () => []);
    stub(prisma.plan, 'findMany', async () => []);
    stub(prisma.cita, 'findFirst', async () => null);
    stub(prisma.antecedentes, 'findUnique', async () => null);
    stub(prisma.alimentoSMAE, 'findMany', async () => []);

    const fixture = makePlanPdfFixture();
    fixture.plan.pdfCustomMeta.showPageHistorial = true;
    const withDate = await enrichPlanForPdf({
        ...fixture.plan,
        pacienteId: 'paciente',
        fechaCreacion: new Date('2026-12-14'),
    });
    const objetivos = result => result.valoraciones.map(row => [row.objetivo, row.objetivoDelExpediente]);
    const expected = [['Embarazo', false], ['Composición corporal', false], ['Objetivo del expediente', true], ['', false]];
    assert.deepEqual(objetivos(withDate), expected);

    skipDateRange = true;
    const fallback = await enrichPlanForPdf({
        ...fixture.plan,
        pacienteId: 'paciente',
        fechaCreacion: new Date('2026-01-01'),
    });
    assert.deepEqual(objetivos(fallback), expected);

    const html = await ejs.renderFile(new URL('../templates/plan.ejs', import.meta.url).pathname, {
        ...fixture,
        plan: fallback.planEnriquecido,
        valoraciones: fallback.valoraciones,
    });
    const objectiveRow = html.match(/>Objetivo<\/td>([\s\S]*?)<\/tr>/)?.[1];
    assert.ok(objectiveRow);
    const cells = [...objectiveRow.matchAll(/<td>(.*?)<\/td>/g)].map(([, value]) => value);
    assert.equal(cells.filter(Boolean).length, 3);
    assert.deepEqual(cells.slice(0, 4), ['', 'Objetivo del expediente *', 'Composición corporal', 'Embarazo']);
    assert.match(html, /\* Objetivo general del expediente para las consultas sin objetivo propio\./);

    objetivoExpediente = null;
    const withoutObjective = await enrichPlanForPdf({
        ...fixture.plan,
        pacienteId: 'paciente',
        fechaCreacion: new Date('2026-01-01'),
    });
    assert.deepEqual(objetivos(withoutObjective), [['Embarazo', false], ['Composición corporal', false], [null, false], ['', false]]);
});
