import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Inject,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { PinoLogger } from 'nestjs-pino';

export interface ApiErrorResponse {
  success: false;
  data: null;
  message: string;
  error?: Record<string, unknown>;
}

interface ErrorLogContext {
  requestId?: string;
  method: string;
  url: string;
  statusCode: number;
  errorMessage?: string;
  stack?: string;
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  constructor(
    @Inject(PinoLogger)
    private readonly logger: PinoLogger,
    private readonly httpAdapterHost: HttpAdapterHost,
  ) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const { httpAdapter } = this.httpAdapterHost;
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<Record<string, unknown>>();
    const response = ctx.getResponse<Record<string, unknown>>();

    const { status, message, errorDetails } =
      this.resolveErrorPayload(exception);
    const logContext = this.buildLogContext(request, status, exception);

    this.logError(logContext, message);

    const body: ApiErrorResponse = {
      success: false,
      data: null,
      message,
      ...(errorDetails ? { error: errorDetails } : {}),
    };

    httpAdapter.reply(response, body, status);
  }

  private logError(logContext: ErrorLogContext, message: string): void {
    // Client errors are expected traffic and stay at warn level; anything
    // server-side indicates an actual defect and must be escalated.
    if (logContext.statusCode >= SERVER_ERROR_THRESHOLD) {
      this.logger.error(logContext, message);
    } else {
      this.logger.warn(logContext, message);
    }
  }

  private resolveErrorPayload(exception: unknown): {
    status: number;
    message: string;
    errorDetails?: Record<string, unknown>;
  } {
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const exceptionResponse = exception.getResponse();

      if (typeof exceptionResponse === 'string') {
        return { status, message: exceptionResponse };
      }

      const response = exceptionResponse as unknown as Record<string, unknown>;
      return {
        status,
        message: this.resolveMessage(response, exception.message),
        errorDetails: this.extractErrorDetails(response),
      };
    }

    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Internal server error',
    };
  }

  private resolveMessage(
    response: Record<string, unknown>,
    fallbackMessage: string,
  ): string {
    if (typeof response.message === 'string') {
      return response.message;
    }

    // class-validator reports failures as an array of constraint messages.
    if (
      Array.isArray(response.message) &&
      response.message.every((entry) => typeof entry === 'string')
    ) {
      return response.message.join(', ');
    }

    return fallbackMessage;
  }

  private extractErrorDetails(
    response: Record<string, unknown>,
  ): Record<string, unknown> | undefined {
    const details = { ...response };
    delete details.message;
    delete details.statusCode;
    delete details.error;

    return Object.keys(details).length > 0 ? details : undefined;
  }

  private buildLogContext(
    request: Record<string, unknown>,
    status: number,
    exception: unknown,
  ): ErrorLogContext {
    return {
      requestId: typeof request['id'] === 'string' ? request['id'] : undefined,
      method:
        typeof request['method'] === 'string' ? request['method'] : 'UNKNOWN',
      url: typeof request['url'] === 'string' ? request['url'] : 'unknown',
      statusCode: status,
      // The client-facing message is masked; operators still need the
      // original cause, which travels through the log context and stack.
      errorMessage: exception instanceof Error ? exception.message : undefined,
      stack: exception instanceof Error ? exception.stack : undefined,
    };
  }
}

// Typed as number to keep comparisons lint-safe against dynamic statuses.
const SERVER_ERROR_THRESHOLD: number = HttpStatus.INTERNAL_SERVER_ERROR;
