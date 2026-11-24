import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PinoLogger } from 'nestjs-pino';
import { LogPredictionService } from './log-prediction.service';

describe('LogPredictionService', () => {
  let service: LogPredictionService;
  let mockConfigService: Partial<ConfigService>;
  let mockLogger: Partial<PinoLogger>;

  beforeEach(() => {
    mockConfigService = {
      get: jest.fn().mockReturnValue({
        mlServiceUrl: 'http://localhost:8000',
        timeoutMs: 1000,
      }),
    };
    mockLogger = {
      setContext: jest.fn(),
      info: jest.fn(),
      error: jest.fn(),
      warn: jest.fn(),
      debug: jest.fn(),
    };
    service = new LogPredictionService(
      mockConfigService as ConfigService,
      mockLogger as PinoLogger,
    );
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('rejects empty or whitespace-only messages', async () => {
    await expect(service.predict('')).rejects.toThrow(BadRequestException);
    await expect(service.predict('   ')).rejects.toThrow(BadRequestException);
  });

  it('calls ML service /predict and maps successful response', async () => {
    const mockResponse = {
      classification: 'ERROR',
      isError: true,
      confidence: 0.825,
    };

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => mockResponse,
    });

    const result = await service.predict(
      'Connection refused to PostgreSQL after 5 retries',
    );

    expect(global.fetch).toHaveBeenCalledWith(
      'http://localhost:8000/predict',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'Content-Type': 'application/json',
        }),
        body: JSON.stringify({
          message: 'Connection refused to PostgreSQL after 5 retries',
        }),
      }),
    );
    expect(result).toEqual({
      classification: 'ERROR',
      isError: true,
      confidence: 0.825,
    });
  });

  it('includes X-Internal-Token header when mlServiceSecret is configured', async () => {
    mockConfigService.get = jest.fn().mockReturnValue({
      mlServiceUrl: 'http://localhost:8000',
      mlServiceSecret: 'test-secret-token',
      timeoutMs: 1000,
    });
    const authService = new LogPredictionService(
      mockConfigService as ConfigService,
      mockLogger as PinoLogger,
    );

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        classification: 'NON_ERROR',
        isError: false,
        confidence: 0.95,
      }),
    });

    await authService.predict('Health check normal');

    expect(global.fetch).toHaveBeenCalledWith(
      'http://localhost:8000/predict',
      expect.objectContaining({
        headers: {
          'Content-Type': 'application/json',
          'X-Internal-Token': 'test-secret-token',
        },
      }),
    );
  });

  it('throws ServiceUnavailableException if ML service returns non-200', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 500,
      text: async () => 'Internal Error',
    });

    await expect(service.predict('test message')).rejects.toThrow(
      ServiceUnavailableException,
    );
  });

  it('throws ServiceUnavailableException on network failure', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('Connection refused'));

    await expect(service.predict('test message')).rejects.toThrow(
      ServiceUnavailableException,
    );
  });
});
