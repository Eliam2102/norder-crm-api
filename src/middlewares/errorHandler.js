import { error } from '../utils/response.js';

const errorHandler = (err, req, res, next) => {
    if (res.locals.menuSave) {
        // Los errores de Prisma pueden incluir el contenido clínico de la consulta.
        const code = typeof err.code === 'string' && /^(P\d{4}|ECONNREFUSED|ECONNRESET|ETIMEDOUT)$/.test(err.code)
            ? err.code : 'INTERNAL_ERROR';
        const knownTypes = {
            PrismaClientValidationError: 'VALIDATION_ERROR',
            PrismaClientInitializationError: 'DATABASE_UNAVAILABLE',
            PrismaClientRustPanicError: 'DATABASE_ENGINE_ERROR'
        };
        res.locals.menuSave.errorCode = code === 'INTERNAL_ERROR'
            ? (Object.hasOwn(knownTypes, err.name) ? knownTypes[err.name] : 'INTERNAL_ERROR') : code;
    } else {
        console.error('Error Stack:', err.stack);
    }

    // Prisma Errors
    if (err.code === 'P2002') {
        const target = err.meta?.target ? ` (${err.meta.target})` : '';
        return error(res, `Un registro con este campo único ya existe (Conflicto)${target}`, 409);
    }
    if (err.code === 'P2025') {
        return error(res, 'Registro no encontrado', 404);
    }

    // Default error
    const message = err.message || 'Error interno del servidor';
    const status = err.status || 500;
    
    return error(res, message, status);
};

export default errorHandler;
