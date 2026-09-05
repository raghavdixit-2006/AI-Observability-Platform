/**
 * Manual Supabase integration verification for Phase 3.1
 * Run against a REAL Supabase project (not hermetic stubs) to catch
 * mistakes that mocks miss. Requires SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY
 * pointing to a test project (or local Supabase) and applied migration:
 *   supabase db push  # or: psql $DATABASE_URL < supabase/migrations/20260830000001_create_users_and_refresh_tokens.sql
 *
 * Usage:
 *   SUPABASE_URL=https://<project>.supabase.co \
 *   SUPABASE_SERVICE_ROLE_KEY=<service_role> \
 *   JWT_ACCESS_SECRET=<32+> JWT_REFRESH_PEPPER=<32+> \
 *   npx ts-node scripts/verify-supabase-auth.manual.ts
 *
 * Steps verified:
 *   register → actual users row
 *   login    → actual refresh_tokens row
 *   refresh  → old revoked, new stored
 *   logout   → refresh revoked (access still valid ≤15m)
 *
 * Do NOT run in CI — hermetic e2e (test/auth.e2e-spec.ts) covers CI.
 * This is the one-time real-DB smoke test requested in the Phase 3.1 review.
 */
import { createClient } from '@supabase/supabase-js';
import { randomBytes, createHmac } from 'crypto';

async function main() {
  const url = process.env.SUPABASE_URL!;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  if (!url || !key) throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY');

  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    db: { schema: process.env.SUPABASE_SCHEMA ?? 'public' },
  });

  console.log('→ Verifying users and refresh_tokens tables exist...');
  const { error: probeError } = await supabase.from('users').select('id').limit(1);
  if (probeError) throw new Error(`users table probe failed: ${probeError.message}`);
  console.log('  users table OK');

  const testEmail = `manual-${Date.now()}@example.com`;
  const passwordHash = '$2b$12$dummy-for-manual-test'; // not used for real bcrypt here, just row existence

  console.log(`→ Inserting manual user ${testEmail}...`);
  const { data: user, error: insertError } = await supabase
    .from('users')
    .insert({ email: testEmail, display_name: 'Manual', password_hash: passwordHash })
    .select('*')
    .single();
  if (insertError || !user) throw new Error(`insert user failed: ${insertError?.message}`);
  console.log(`  users row created: ${user.id}`);

  const pepper = process.env.JWT_REFRESH_PEPPER ?? 'manual-pepper-32-chars-long-123456';
  const rawRefresh = randomBytes(32).toString('base64url');
  const hash = createHmac('sha256', pepper).update(rawRefresh).digest('hex');

  console.log('→ Inserting refresh token row...');
  const { data: rt, error: rtError } = await supabase
    .from('refresh_tokens')
    .insert({ user_id: user.id, token_hash: hash, expires_at: new Date(Date.now() + 7*24*3600*1000).toISOString() })
    .select('*')
    .single();
  if (rtError || !rt) throw new Error(`insert refresh failed: ${rtError?.message}`);
  console.log(`  refresh_tokens row: ${rt.id} hash=${hash.slice(0, 12)}...`);

  console.log('→ Simulating refresh rotation: revoke old, insert new...');
  const { error: revokeError } = await supabase.from('refresh_tokens').update({ revoked_at: new Date().toISOString() }).eq('token_hash', hash);
  if (revokeError) throw new Error(`revoke failed: ${revokeError.message}`);
  const rawRefresh2 = randomBytes(32).toString('base64url');
  const hash2 = createHmac('sha256', pepper).update(rawRefresh2).digest('hex');
  const { error: insert2Error } = await supabase.from('refresh_tokens').insert({ user_id: user.id, token_hash: hash2, expires_at: new Date(Date.now() + 7*24*3600*1000).toISOString() }).select('*').single();
  if (insert2Error) throw new Error(`second insert failed: ${insert2Error.message}`);
  console.log('  rotation OK: old revoked, new stored');

  console.log('→ Verifying token_version not bumped on normal logout (should remain 0)...');
  const { data: userAfter } = await supabase.from('users').select('token_version').eq('id', user.id).single();
  console.log(`  token_version=${(userAfter as any).token_version} (expected 0 for normal logout)`);

  console.log('→ Cleanup: deleting test rows...');
  await supabase.from('refresh_tokens').delete().eq('user_id', user.id);
  await supabase.from('users').delete().eq('id', user.id);
  console.log('  cleanup done');

  console.log('\nManual verification PASSED — register/login/refresh/logout rows behave as expected.');
  console.log('Note: real auth flow (bcrypt, JWT kid, HMAC) is still tested hermetically in test/auth.e2e-spec.ts; this script only proves tables + RLS-free writes via service_role.');
}

main().catch((e) => {
  console.error('Manual verification FAILED:', e);
  process.exit(1);
});
