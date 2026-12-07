-- SecureBank Synthetic Seed Data (for local development & demo only)
-- Idempotent: safe to re-run without duplicating records.

INSERT INTO users (id, email, password_hash, full_name, phone, role, is_active)
VALUES
  (
    '11111111-1111-4111-8111-111111111111',
    'admin@securebank.local',
    crypt('AdminPass123!', gen_salt('bf', 10)),
    'SecureBank Administrator',
    '+1-555-0100',
    'admin',
    true
  ),
  (
    '22222222-2222-4222-8222-222222222222',
    'alice@securebank.local',
    crypt('CustomerPass123!', gen_salt('bf', 10)),
    'Alice Johnson',
    '+1-555-0101',
    'customer',
    true
  ),
  (
    '33333333-3333-4333-8333-333333333333',
    'bob@securebank.local',
    crypt('CustomerPass123!', gen_salt('bf', 10)),
    'Bob Patel',
    '+1-555-0102',
    'customer',
    true
  )
ON CONFLICT (email) DO NOTHING;

INSERT INTO accounts (id, user_id, account_number, account_type, balance, currency, status)
VALUES
  (
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
    '22222222-2222-4222-8222-222222222222',
    'SB1000000001',
    'checking',
    12500.00,
    'USD',
    'active'
  ),
  (
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
    '22222222-2222-4222-8222-222222222222',
    'SB1000000002',
    'savings',
    35000.00,
    'USD',
    'active'
  ),
  (
    'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
    '33333333-3333-4333-8333-333333333333',
    'SB1000000003',
    'checking',
    4800.00,
    'USD',
    'active'
  )
ON CONFLICT (account_number) DO NOTHING;

INSERT INTO transactions (id, idempotency_key, from_account_id, to_account_id, initiated_by, type, amount, status, description, fraud_score)
VALUES
  (
    'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
    'seed-tx-001',
    NULL,
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
    '22222222-2222-4222-8222-222222222222',
    'deposit',
    2500.00,
    'completed',
    'Initial payroll deposit',
    5
  ),
  (
    'cccccccc-cccc-4ccc-8ccc-ccccccccccc2',
    'seed-tx-002',
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
    'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
    '22222222-2222-4222-8222-222222222222',
    'transfer',
    300.00,
    'completed',
    'Rent split transfer',
    8
  )
ON CONFLICT (idempotency_key) DO NOTHING;

INSERT INTO audit_logs (id, actor_id, actor_role, action, resource_type, resource_id, metadata)
VALUES
  (
    'dddddddd-dddd-4ddd-8ddd-ddddddddddd1',
    '11111111-1111-4111-8111-111111111111',
    'admin',
    'SYSTEM_SEED_INITIALIZED',
    'database',
    'securebank',
    '{"environment":"local-dev"}'::jsonb
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO schema_migrations (version) VALUES ('002_seed_data.sql') ON CONFLICT DO NOTHING;
