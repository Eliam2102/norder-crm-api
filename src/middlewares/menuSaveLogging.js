import { randomUUID } from 'node:crypto';

// Sólo metadatos técnicos: nunca body, nombres, cabeceras, mensajes ni stacks.
export const menuSaveLogging = (req, res, next) => {
    const route = /^\/api\/(?:pacientes\/[^/]+\/)?planes(?:\/([^/]+))?\/?$/.exec(req.path);
    if (!route || !((req.method === 'POST' && !route[1]) || (req.method === 'PUT' && route[1]))) {
        return next();
    }

    const requestId = randomUUID();
    const started = performance.now();
    res.locals.menuSave = { requestId };
    res.setHeader('X-Request-Id', requestId);
    const log = (event, extra = {}) => console.info(JSON.stringify({
        event,
        timestamp: new Date().toISOString(),
        requestId,
        operation: req.method === 'POST' ? 'create' : 'update',
        ...extra
    }));
    log('menu_save_started');
    res.once('finish', () => log('menu_save_finished', {
        status: res.statusCode,
        result: res.statusCode < 400 ? 'success' : 'rejected',
        durationMs: Math.round(performance.now() - started),
        errorCode: res.locals.menuSave.errorCode || null
    }));
    res.once('close', () => {
        if (!res.writableFinished) log('menu_save_connection_closed', {
            result: 'unknown',
            durationMs: Math.round(performance.now() - started)
        });
    });
    next();
};
