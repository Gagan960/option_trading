import { jest } from '@jest/globals';
import { ArgumentsHost, BadRequestException } from '@nestjs/common';
import { EngineValidationError } from '../../engine/types.js';
import {
  AllExceptionsFilter,
  ErrorResponseBody,
} from './all-exceptions.filter.js';

describe('AllExceptionsFilter', () => {
  let filter: AllExceptionsFilter;
  let statusMock: jest.Mock<
    (code: number) => { json: jest.Mock<(body: ErrorResponseBody) => void> }
  >;
  let jsonMock: jest.Mock<(body: ErrorResponseBody) => void>;
  let host: ArgumentsHost;

  beforeEach(() => {
    filter = new AllExceptionsFilter();
    jsonMock = jest.fn<(body: ErrorResponseBody) => void>();
    statusMock = jest
      .fn<(code: number) => { json: typeof jsonMock }>()
      .mockReturnValue({ json: jsonMock });

    host = {
      switchToHttp: () => ({
        getResponse: () => ({ status: statusMock }),
        getRequest: () => ({
          method: 'POST',
          url: '/analysis',
          originalUrl: '/analysis',
        }),
      }),
    } as unknown as ArgumentsHost;
  });

  it('formats ValidationPipe array errors into { statusCode, message, errors, path, timestamp }', () => {
    const exc = new BadRequestException({
      statusCode: 400,
      message: ['email must be an email'],
      error: 'Bad Request',
    });

    filter.catch(exc, host);

    expect(statusMock).toHaveBeenCalledWith(400);
    const body = jsonMock.mock.calls[0][0];
    expect(body.statusCode).toBe(400);
    expect(body.message).toBe('Validation failed');
    expect(body.errors).toEqual(['email must be an email']);
    expect(body.path).toBe('/analysis');
    expect(typeof body.timestamp).toBe('string');
  });

  it('maps pure EngineValidationError to HTTP 400', () => {
    filter.catch(
      new EngineValidationError(
        'Snapshot time must be strictly before expiry (15:30 IST).',
      ),
      host,
    );

    expect(statusMock).toHaveBeenCalledWith(400);
    const body = jsonMock.mock.calls[0][0];
    expect(body.statusCode).toBe(400);
    expect(body.message).toContain('strictly before expiry');
  });

  it('hides unexpected 500 error details', () => {
    filter.catch(new Error('Database connection string leaked'), host);

    expect(statusMock).toHaveBeenCalledWith(500);
    const body = jsonMock.mock.calls[0][0];
    expect(body.statusCode).toBe(500);
    expect(body.message).toBe('Internal server error');
  });
});
