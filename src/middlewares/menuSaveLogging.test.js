import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { menuSaveLogging } from './menuSaveLogging.js';
import errorHandler from './errorHandler.js';
import { ok, error } from '../utils/response.js';

const setup = (method = 'POST', path = '/api/pacientes/paciente-privado/planes') => {
    const req = { method, path, body: { nombre: 'Paciente secreto', menus: ['contenido clínico'] } };
    const res = new EventEmitter();
    Object.assign(res, {
        locals: {}, statusCode: 200, writableFinished: false,
        setHeader(name, value) { this.headers = { [name]: value }; },
        status(value) { this.statusCode = value; return this; },
        json(value) { this.body = value; this.writableFinished = true; this.emit('finish'); return this; }
    });
    return { req, res };
};

test('traza guardados y rechazos sin registrar contenido ni stacks', (t) => {
    const logs = [];
    t.mock.method(console, 'info', (line) => logs.push(JSON.parse(line)));
    t.mock.method(console, 'error', () => assert.fail('No debe imprimir el stack clínico'));
    const { req, res } = setup();
    const originalBody = structuredClone(req.body);
    let nextCalls = 0;
    menuSaveLogging(req, res, () => nextCalls++);
    const failure = new Error('Paciente secreto, contenido clínico');
    failure.code = 'P2028';
    errorHandler(failure, req, res, () => {});
    res.emit('close');
    assert.equal(nextCalls, 1);
    assert.equal(res.statusCode, 500);
    assert.equal(res.body.errorCode, 'P2028');
    assert.equal(res.body.requestId, logs[0].requestId);
    assert.equal(res.headers['X-Request-Id'], res.body.requestId);
    assert.equal(logs.length, 2);
    assert.equal(logs[1].result, 'rejected');
    assert.ok(logs[1].durationMs >= 0);
    assert.deepEqual(req.body, originalBody);
    const output = JSON.stringify({ logs, response: res.body });
    for (const secret of ['Paciente secreto', 'contenido clínico', 'paciente-privado', 'Error:']) {
        assert.ok(!output.includes(secret));
    }
});

test('registra rechazos de sesión y devuelve referencia sin pasar por errorHandler', (t) => {
    const logs = [];
    t.mock.method(console, 'info', (line) => logs.push(JSON.parse(line)));
    const { req, res } = setup();
    menuSaveLogging(req, res, () => error(res, 'Token secreto', 401));
    assert.equal(res.body.errorCode, 'HTTP_401');
    assert.match(res.body.error, /sesión/);
    assert.equal(logs[1].status, 401);
});

test('conserva respuesta de éxito y registra actualización', (t) => {
    const logs = [];
    t.mock.method(console, 'info', (line) => logs.push(JSON.parse(line)));
    const { req, res } = setup('PUT', '/api/planes/plan-privado');
    const plan = { id: 'plan-privado', menus: ['contenido clínico'] };
    menuSaveLogging(req, res, () => ok(res, plan));
    assert.deepEqual(res.body, { success: true, data: plan });
    assert.equal(logs[1].operation, 'update');
    assert.equal(logs[1].result, 'success');
    assert.ok(!JSON.stringify(logs).includes('contenido clínico'));
});

test('desconexión no afirma que el menú se haya perdido ni guardado', (t) => {
    const logs = [];
    t.mock.method(console, 'info', (line) => logs.push(JSON.parse(line)));
    const { req, res } = setup();
    menuSaveLogging(req, res, () => {});
    res.emit('close');
    assert.equal(logs[1].event, 'menu_save_connection_closed');
    assert.equal(logs[1].result, 'unknown');
});

test('no interviene en lecturas, envíos, barridos ni otras rutas', (t) => {
    t.mock.method(console, 'info', () => assert.fail('Ruta ajena al guardado'));
    for (const [method, path] of [
        ['GET', '/api/planes/uno'], ['POST', '/api/planes/uno/enviar'],
        ['POST', '/api/pacientes/uno/valoraciones/dos/barrido'], ['PUT', '/api/planes/uno/pdf-meta']
    ]) {
        const { req, res } = setup(method, path);
        let called = false;
        menuSaveLogging(req, res, () => { called = true; });
        assert.ok(called);
        assert.equal(res.locals.menuSave, undefined);
    }
});

test('mantiene respuestas de error ajenas al guardado', () => {
    const { res } = setup();
    error(res, 'Mensaje previo', 400);
    assert.deepEqual(res.body, { success: false, error: 'Mensaje previo' });
});

test('identifica validación sin exponer la consulta que falló', (t) => {
    const logs = [];
    t.mock.method(console, 'info', (line) => logs.push(JSON.parse(line)));
    t.mock.method(console, 'error', () => assert.fail('No debe imprimir la consulta'));
    const { req, res } = setup();
    menuSaveLogging(req, res, () => {});
    const failure = new Error('Consulta con datos privados');
    failure.name = 'PrismaClientValidationError';
    errorHandler(failure, req, res, () => {});
    assert.equal(logs[1].errorCode, 'VALIDATION_ERROR');
    assert.ok(!JSON.stringify(logs).includes('datos privados'));
});
