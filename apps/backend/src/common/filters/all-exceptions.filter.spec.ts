import { ArgumentsHost, BadRequestException, HttpStatus } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { PinoLogger } from 'nestjs-pino';
import { AllExceptionsFilter } from './all-exceptions.filter';

describe('AllExceptionsFilter', () => {
  let filter: AllExceptionsFilter;
  let loggerMock: { error: jest.Mock; warn: jest.Mock };
  let replyMock: jest.Mock;
  let host: ArgumentsHost;

  const createRequest = () => ({
    id: 'test-request-id',
    method: 'GET',
    url: '/api/v1/example',
  });

  beforeEach(() => {
    loggerMock = { error: jest.fn(), warn: jest.fn() };
    replyMock = jest.fn();

    filter = new AllExceptionsFilter(
      loggerMock as unknown as PinoLogger,
      { httpAdapter: { reply: replyMock } } as unknown as HttpAdapterHost,
    );

    host = {
      switchToHttp: () => ({
        getRequest: () => createRequest(),
        getResponse: () => ({}),
      }),
    } as unknown as ArgumentsHost;
  });

  it('formats HttpException responses into the consistent error envelope', () => {
    filter.catch(new BadRequestException(['name must be a string']), host);

    expect(replyMock).toHaveBeenCalledWith(
      {},
      {
        success: false,
        data: null,
        message: 'name must be a string',
        error: undefined,
      },
      HttpStatus.BAD_REQUEST,
    );
    expect(loggerMock.warn).toHaveBeenCalled();
  });

  it('masks unexpected errors as internal server errors without leaking details', () => {
    filter.catch(new Error('database password is invalid'), host);

    expect(replyMock).toHaveBeenCalledWith(
      {},
      { success: false, data: null, message: 'Internal server error' },
      HttpStatus.INTERNAL_SERVER_ERROR,
    );
    expect(loggerMock.error).toHaveBeenCalledWith(
      expect.objectContaining({
        requestId: 'test-request-id',
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        errorMessage: 'database password is invalid',
      }),
      'Internal server error',
    );
    // The raw error text must never reach the client response.
    const firstReplyCall = replyMock.mock.calls[0] as unknown as [
      unknown,
      { message: string },
    ];
    expect(firstReplyCall[1].message).not.toContain('database password');
  });
});
