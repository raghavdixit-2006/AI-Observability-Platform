/**
 * Domain entity for users — no NestJS, no Supabase, no infrastructure leakage.
 * Represents the `public.users` table row.
 */
export interface User {
  id: string;
  email: string;
  displayName: string | null;
  passwordHash: string;
  emailVerifiedAt: Date | null;
  tokenVersion: number;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

export interface CreateUserData {
  email: string; // already normalized lowercase, trimmed
  displayName?: string | null;
  passwordHash: string;
}
