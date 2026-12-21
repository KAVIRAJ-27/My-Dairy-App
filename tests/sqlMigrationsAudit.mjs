import fs from 'node:fs';
import path from 'node:path';

function assertEqual(actual, expected, message) {
  if (!Object.is(actual, expected)) {
    throw new Error(`${message}: expected ${expected}, got ${actual}`);
  }
}

const migDir = path.resolve(process.cwd(), 'supabase', 'migrations');
const m001 = fs.readFileSync(path.join(migDir, '001_create_milk_records.sql'), 'utf8');
const m002 = fs.readFileSync(path.join(migDir, '002_create_milk_bills_storage.sql'), 'utf8');
const m003 = fs.readFileSync(path.join(migDir, '003_milk_records_sync_enhancements.sql'), 'utf8');
const m004 = fs.readFileSync(path.join(migDir, '004_grant_milk_records_authenticated.sql'), 'utf8');
const m005 = fs.readFileSync(path.join(migDir, '005_harden_rls_storage_and_sync.sql'), 'utf8');
const allSql = [m001, m002, m003, m004, m005].join('\n');

const executableSql = allSql
  .split(/\r?\n/)
  .map((line) => line.replace(/--.*$/, ''))
  .join('\n');

assertEqual(/ENABLE ROW LEVEL SECURITY/i.test(m001), true, '001 enables RLS');
assertEqual(/public\s*,\s*\n?\s*file_size_limit[\s\S]*FALSE/i.test(m002), true, '002 bucket private');
assertEqual(/idx_milk_records_user_bill_dedup/i.test(m003), true, '003 dedup index present');
assertEqual(/REVOKE ALL ON TABLE public\.milk_records FROM PUBLIC, anon/i.test(m004), true, '004 revokes anon');
assertEqual(/prevent_milk_records_owner_change/i.test(m005), true, '005 prevents user_id mutation');
assertEqual(/SET search_path = ''/i.test(m005), true, '005 locks search_path');
assertEqual(/2097152/.test(m005), true, '005 tightens bucket size limit to 2 MB');
assertEqual(/position\('\.\.' in name\) = 0/i.test(m005), true, '005 blocks storage traversal');
assertEqual(/idx_milk_records_user_updated/i.test(m005), true, '005 adds updated_at sync index');
assertEqual(/DISABLE ROW LEVEL SECURITY/i.test(executableSql), false, 'No migration disables RLS');
assertEqual(/DROP TABLE/i.test(executableSql), false, 'No migration drops tables');
assertEqual(/service_role/i.test(executableSql), false, 'No service_role key in migrations');

console.log('ALL_SQL_MIGRATION_SECURITY_AUDITS_PASSED');
