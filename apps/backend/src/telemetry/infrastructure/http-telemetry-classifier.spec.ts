import { ConfigService } from '@nestjs/config';
import { PinoLogger } from 'nestjs-pino';
import { HttpTelemetryClassifier } from './http-telemetry-classifier';

describe('HttpTelemetryClassifier', () => {
  let classifier: HttpTelemetryClassifier;
  let mockConfigService: jest.Mocked<ConfigService>;
  let mockLogger: jest.Mocked<PinoLogger>;
  const originalFetch = global.fetch;

  beforeEach(() => {
    mockConfigService = {
      get: jest.fn().mockReturnValue({
        mlServiceUrl: 'http://localhost:8000',
        mlServiceSecret: 'test-secret',
        timeoutMs: 1000,
      }),
    } as unknown as jest.Mocked<ConfigService>;

    mockLogger = {
      setContext: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
      info: jest.fn(),
      debug: jest.fn(),
    } as unknown as jest.Mocked<PinoLogger>;

    classifier = new HttpTelemetryClassifier(mockConfigService, mockLogger);
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('rejects empty or whitespace-only messages without calling fetch', async () => {
    const fetchMock = jest.fn();
    global.fetch = fetchMock;

    await expect(classifier.classify('   ')).rejects.toThrow(
      'Cannot classify empty or whitespace-only message',
    );
    await expect(classifier.classify('')).rejects.toThrow(
      'Cannot classify empty or whitespace-only message',
    );
    await expect(classifier.classify('(empty)')).rejects.toThrow(
      'Cannot classify empty or whitespace-only message',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('classifies single message successfully via POST /predict', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        classification: 'ERROR',
        isError: true,
        confidence: 0.95,
        modelName: 'log-classifier',
        modelVersion: '1.0.0',
      }),
    } as unknown as Response);

    const result = await classifier.classify('Database connection timeout');
    expect(result.label).toBe('ERROR');
    expect(result.isError).toBe(true);
    expect(result.confidence).toBe(0.95);
    expect(result.modelName).toBe('log-classifier');
    expect(result.modelVersion).toBe('1.0.0');
    expect(result.classifiedAt).toBeDefined();

    expect(global.fetch).toHaveBeenCalledWith(
      'http://localhost:8000/predict',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'Content-Type': 'application/json',
          'X-Internal-Token': 'test-secret',
        }),
        body: JSON.stringify({ message: 'Database connection timeout' }),
      }),
    );
  });

  it('clamps oversized messages to 4096 characters', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        classification: 'NON_ERROR',
        isError: false,
        confidence: 0.88,
        modelName: 'log-classifier',
        modelVersion: '1.0.0',
      }),
    } as unknown as Response);

    const longMsg = 'a'.repeat(5000);
    await classifier.classify(longMsg);

    expect(global.fetch).toHaveBeenCalledWith(
      'http://localhost:8000/predict',
      expect.objectContaining({
        body: JSON.stringify({ message: 'a'.repeat(4096) }),
      }),
    );
  });

  it('retries on 503 and throws if error persists', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 503,
      text: async () => 'Service Unavailable',
    } as unknown as Response);

    await expect(
      classifier.classify('Error connecting to Redis'),
    ).rejects.toThrow('ML service returned status 503');

    // 2 attempts
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });
});
