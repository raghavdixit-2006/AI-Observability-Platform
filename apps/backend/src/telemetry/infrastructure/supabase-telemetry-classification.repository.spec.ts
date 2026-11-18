import { PinoLogger } from 'nestjs-pino';
import type { SupabaseDatabaseClient } from '../../infrastructure/database/database.providers';
import { SupabaseTelemetryClassificationRepository } from './supabase-telemetry-classification.repository';

describe('SupabaseTelemetryClassificationRepository', () => {
  let repository: SupabaseTelemetryClassificationRepository;
  let mockSupabase: jest.Mocked<SupabaseDatabaseClient>;
  let mockLogger: jest.Mocked<PinoLogger>;

  beforeEach(() => {
    mockSupabase = {
      from: jest.fn(),
    } as unknown as jest.Mocked<SupabaseDatabaseClient>;

    mockLogger = {
      setContext: jest.fn(),
      info: jest.fn(),
      debug: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    } as unknown as jest.Mocked<PinoLogger>;

    repository = new SupabaseTelemetryClassificationRepository(
      mockSupabase,
      mockLogger,
    );
  });

  const sampleData = {
    organizationId: 'org-1',
    projectId: 'proj-1',
    eventId: 'evt-1',
    modelName: 'log-classifier',
    modelVersion: '1.0.0',
    classification: 'ERROR' as const,
    isError: true,
    confidence: 0.94,
    latencyMs: 12,
    classifiedAt: new Date('2026-11-12T00:00:00.000Z'),
  };

  it('inserts and returns mapped classification', async () => {
    const mockRow = {
      id: 'class-1',
      organization_id: 'org-1',
      project_id: 'proj-1',
      event_id: 'evt-1',
      model_name: 'log-classifier',
      model_version: '1.0.0',
      classification: 'ERROR',
      is_error: true,
      confidence: 0.94,
      latency_ms: 12,
      classified_at: '2026-11-12T00:00:00.000Z',
      created_at: '2026-11-12T00:00:00.050Z',
    };

    const mockQueryBuilder = {
      insert: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      maybeSingle: jest.fn().mockResolvedValue({ data: mockRow, error: null }),
    };

    (mockSupabase.from as jest.Mock).mockReturnValue(mockQueryBuilder);

    const result = await repository.create(sampleData);
    expect(result.id).toBe('class-1');
    expect(result.classification).toBe('ERROR');
    expect(result.isError).toBe(true);
    expect(result.confidence).toBe(0.94);
  });

  it('handles duplicate key (23505) idempotently and scopes by model coordinates', async () => {
    const existingRow = {
      id: 'class-1',
      organization_id: 'org-1',
      project_id: 'proj-1',
      event_id: 'evt-1',
      model_name: 'log-classifier',
      model_version: '1.0.0',
      classification: 'ERROR',
      is_error: true,
      confidence: 0.94,
      latency_ms: 12,
      classified_at: '2026-11-12T00:00:00.000Z',
      created_at: '2026-11-12T00:00:00.050Z',
    };

    const insertBuilder = {
      insert: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      maybeSingle: jest.fn().mockResolvedValue({
        data: null,
        error: { code: '23505', message: 'duplicate key value violates unique constraint' },
      }),
    };

    const selectBuilder = {
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      maybeSingle: jest.fn().mockResolvedValue({ data: existingRow, error: null }),
    };

    (mockSupabase.from as jest.Mock)
      .mockReturnValueOnce(insertBuilder)
      .mockReturnValueOnce(selectBuilder);

    const result = await repository.create(sampleData);
    expect(result.id).toBe('class-1');
    expect(mockLogger.debug).toHaveBeenCalledWith(
      expect.objectContaining({
        eventId: 'evt-1',
        projectId: 'proj-1',
        modelName: 'log-classifier',
        modelVersion: '1.0.0',
      }),
      'Duplicate telemetry classification — already persisted',
    );
    expect(selectBuilder.eq).toHaveBeenCalledWith('project_id', 'proj-1');
    expect(selectBuilder.eq).toHaveBeenCalledWith('event_id', 'evt-1');
    expect(selectBuilder.eq).toHaveBeenCalledWith('organization_id', 'org-1');
    expect(selectBuilder.eq).toHaveBeenCalledWith('model_name', 'log-classifier');
    expect(selectBuilder.eq).toHaveBeenCalledWith('model_version', '1.0.0');
  });

  it('scopes findByProjectAndEventId by modelName and modelVersion for multi-version regression', async () => {
    const v2Row = {
      id: 'class-v2',
      organization_id: 'org-1',
      project_id: 'proj-1',
      event_id: 'evt-1',
      model_name: 'log-classifier',
      model_version: '2.0.0',
      classification: 'NON_ERROR',
      is_error: false,
      confidence: 0.98,
      latency_ms: 8,
      classified_at: '2026-11-12T01:00:00.000Z',
      created_at: '2026-11-12T01:00:00.050Z',
    };

    const selectBuilder = {
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      maybeSingle: jest.fn().mockResolvedValue({ data: v2Row, error: null }),
    };

    (mockSupabase.from as jest.Mock).mockReturnValue(selectBuilder);

    const result = await repository.findByProjectAndEventId(
      'proj-1',
      'evt-1',
      'org-1',
      'log-classifier',
      '2.0.0',
    );

    expect(result).not.toBeNull();
    expect(result?.id).toBe('class-v2');
    expect(result?.modelVersion).toBe('2.0.0');
    expect(selectBuilder.eq).toHaveBeenCalledWith('model_name', 'log-classifier');
    expect(selectBuilder.eq).toHaveBeenCalledWith('model_version', '2.0.0');
  });

  it('handles unmigrated table fallback gracefully', async () => {
    const insertBuilder = {
      insert: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      maybeSingle: jest.fn().mockResolvedValue({
        data: null,
        error: { code: '42P01', message: 'relation "telemetry_classifications" does not exist' },
      }),
    };

    (mockSupabase.from as jest.Mock).mockReturnValue(insertBuilder);

    const result = await repository.create(sampleData);
    expect(result.id).toBe('transient');
    expect(result.classification).toBe('ERROR');
    expect(mockLogger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ code: '42P01' }),
      expect.stringContaining('table missing or unmigrated'),
    );
  });
});
