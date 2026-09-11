import type { FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import { AppError } from './app-error.js';

function errorBody(code: string, message: string, requestId: string) {
  return {
    error: {
      code,
      message,
      requestId,
    },
  };
}

export function registerErrorHandlers(app: FastifyInstance): void {
  app.setNotFoundHandler((request, reply) => {
    return reply.status(404).send(errorBody('NOT_FOUND', 'Recurso não encontrado.', request.id));
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ZodError) {
      return reply.status(400).send(errorBody('VALIDATION_ERROR', 'Dados inválidos.', request.id));
    }

    if (error instanceof AppError) {
      return reply.status(error.statusCode).send(errorBody(error.code, error.message, request.id));
    }

    if (
      typeof error === 'object' &&
      error !== null &&
      'validation' in error &&
      Array.isArray(error.validation)
    ) {
      return reply.status(400).send(errorBody('VALIDATION_ERROR', 'Dados inválidos.', request.id));
    }

    request.log.error({ err: error }, 'Unhandled request error');

    return reply
      .status(500)
      .send(errorBody('INTERNAL_ERROR', 'Ocorreu um erro inesperado.', request.id));
  });
}
