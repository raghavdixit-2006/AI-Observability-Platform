import { PinoLogger } from 'nestjs-pino';
import { SupabaseProjectRepository } from './supabase-project.repository';
import type { SupabaseDatabaseClient } from '../../infrastructure/database/database.providers';

describe('SupabaseProjectRepository', () => {
  let repository: SupabaseProjectRepository;
  let mockLogger: jest.Mocked<PinoLogger>;
  let mockSupabase: jest.Mocked<SupabaseDatabaseClient>;

  beforeEach(() => {
    mockLogger = {
      setContext: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
      debug: jest.fn(),
    } as unknown as jest.Mocked<PinoLogger>;

    mockSupabase = {
      from: jest.fn(),
    } as unknown as jest.Mocked<SupabaseDatabaseClient>;

    repository = new SupabaseProjectRepository(mockSupabase, mockLogger);
  });

  describe('create', () => {
    it('creates a project with createdBy when column is supported', async () => {
      const mockRow = {
        id: 'proj-1',
        organization_id: 'org-1',
        name: 'Test Project',
        slug: 'test-project',
        description: null,
        status: 'active',
        created_by: 'user-1',
        created_at: '2026-11-10T00:00:00.000Z',
        updated_at: '2026-11-10T00:00:00.000Z',
        deleted_at: null,
      };

      const mockQueryBuilder = {
        insert: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({ data: mockRow, error: null }),
      };

      (mockSupabase.from as jest.Mock).mockReturnValue(mockQueryBuilder);

      const result = await repository.create({
        organizationId: 'org-1',
        name: 'Test Project',
        slug: 'test-project',
        createdBy: 'user-1',
      });

      expect(result.id).toBe('proj-1');
      expect(result.createdBy).toBe('user-1');
      expect(mockQueryBuilder.insert).toHaveBeenCalledWith(
        expect.objectContaining({ created_by: 'user-1' }),
      );
    });

    it('falls back to insert without created_by when column does not exist in schema cache', async () => {
      const mockRow = {
        id: 'proj-1',
        organization_id: 'org-1',
        name: 'Test Project',
        slug: 'test-project',
        description: null,
        status: 'active',
        created_at: '2026-11-10T00:00:00.000Z',
        updated_at: '2026-11-10T00:00:00.000Z',
        deleted_at: null,
      };

      let callCount = 0;
      const mockQueryBuilder = {
        insert: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        single: jest.fn().mockImplementation(() => {
          callCount++;
          if (callCount === 1) {
            return Promise.resolve({
              data: null,
              error: {
                code: 'PGRST204',
                message:
                  "Could not find the 'created_by' column of 'projects' in the schema cache",
              },
            });
          }
          return Promise.resolve({ data: mockRow, error: null });
        }),
      };

      (mockSupabase.from as jest.Mock).mockReturnValue(mockQueryBuilder);

      const result = await repository.create({
        organizationId: 'org-1',
        name: 'Test Project',
        slug: 'test-project',
        createdBy: 'user-1',
      });

      expect(result.id).toBe('proj-1');
      expect(result.createdBy).toBeNull();
      expect(callCount).toBe(2);
      expect(mockLogger.warn).toHaveBeenCalledWith(
        expect.objectContaining({ code: 'PGRST204' }),
        expect.stringContaining('projects table missing created_by column'),
      );
    });

    it('throws error when non-recoverable error occurs', async () => {
      const mockQueryBuilder = {
        insert: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({
          data: null,
          error: {
            code: '23505',
            message: 'duplicate key value violates unique constraint',
          },
        }),
      };

      (mockSupabase.from as jest.Mock).mockReturnValue(mockQueryBuilder);

      await expect(
        repository.create({
          organizationId: 'org-1',
          name: 'Test Project',
          slug: 'test-project',
        }),
      ).rejects.toEqual(
        expect.objectContaining({
          code: '23505',
        }),
      );
    });
  });
});

