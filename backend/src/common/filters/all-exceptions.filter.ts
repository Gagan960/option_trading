import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { EngineValidationError } from '../../engine/types.js';

export interface ErrorResponseBody {
  statusCode: number;
  message: string;
  errors?: unknown[];
  path: string;
  timestamp: string;
}

/**
 * Global exception filter returning a uniform JSON envelope:
 *   { statusCode, message, errors?, path, timestamp }
 * Maps pure EngineValidationError (e.g. T <= 0) to 400 Bad Request and hides unexpected 500 internals.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();

    let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Internal server error';
    let errors: unknown[] | undefined;

    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      const body = exception.getResponse();

      if (typeof body === 'string') {
        message = body;
      } else if (typeof body === 'object' && body !== null) {
        const record = body as Record<string, unknown>;
        if (Array.isArray(record.errors)) {
          errors = record.errors;
        }
        if (Array.isArray(record.message)) {
          message = 'Validation failed';
          errors = errors ?? record.message;
        } else if (typeof record.message === 'string') {
          message = record.message;
        } else {
          message = exception.message;
        }
      }
    } else if (exception instanceof EngineValidationError) {
      statusCode = HttpStatus.BAD_REQUEST;
      message = exception.message;
    } else {
      this.logger.error(
        `Unhandled error on ${req.method} ${req.url}`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    const payload: ErrorResponseBody = {
      statusCode,
      message,
      ...(errors !== undefined ? { errors } : {}),
      path: req.originalUrl ?? req.url,
      timestamp: new Date().toISOString(),
    };

    res.status(statusCode).json(payload);
  }
}
