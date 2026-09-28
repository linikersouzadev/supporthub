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

    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'FST_ERR_CTP_BODY_TOO_LARGE'
    ) {
      return reply
        .status(413)
        .send(
          errorBody(
            'ATTACHMENT_TOO_LARGE',
            'Corpo da requisição excede o limite permitido.',
            request.id,
          ),
        );
    }

    request.log.error({ err: error }, 'Unhandled request error');

    return reply
      .status(500)
      .send(errorBody('INTERNAL_ERROR', 'Ocorreu um erro inesperado.', request.id));
  });
}
