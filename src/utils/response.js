export const ok = (res, data, status = 200) => {
    return res.status(status).json({
        success: true,
        data
    });
};

export const error = (res, message, status = 400) => {
    if (res.locals?.menuSave) {
        const messages = {
            400: 'Revisa los datos del menú antes de volver a guardar.',
            401: 'Tu sesión venció. Vuelve a iniciar sesión.',
            403: 'Tu usuario no tiene permiso para guardar este menú.',
            404: 'El plan o un registro relacionado ya no está disponible.',
            409: 'Hay un conflicto al guardar. Revisa el plan antes de reintentar.',
            413: 'El menú supera el tamaño permitido.',
            429: 'Hay demasiadas solicitudes. Espera un momento.'
        };
        const { requestId } = res.locals.menuSave;
        const errorCode = res.locals.menuSave.errorCode || `HTTP_${status}`;
        res.locals.menuSave.errorCode = errorCode;
        return res.status(status).json({
            success: false,
            error: messages[status] || 'El servidor no pudo completar el guardado del menú.',
            requestId,
            errorCode
        });
    }
    return res.status(status).json({
        success: false,
        error: message
    });
};
