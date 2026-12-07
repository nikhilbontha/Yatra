import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  StagingSecurityRunner,
  SafetyViolationError,
} from '../scripts/staging_security_runner';
import * as path from 'node:path';
import * as fs from 'node:fs';

describe('Staging Security Runner — Safety Guardrails & Dry-Run Tests', () => {
  const stagingEnvPath = path.resolve(__dirname, '..', '.env.staging');
  const tempScratchDir = path.resolve(__dirname, '..', 'scratch', 'test-ledgers');

  beforeEach(() => {
    delete process.env.YATRA_STAGING_CONFIRMATION;
    if (!fs.existsSync(tempScratchDir)) {
      fs.mkdirSync(tempScratchDir, { recursive: true });
    }
  });

  afterEach(() => {
    delete process.env.YATRA_STAGING_CONFIRMATION;
    if (fs.existsSync(tempScratchDir)) {
      fs.rmSync(tempScratchDir, { recursive: true, force: true });
    }
  });

  describe('1. Configuration Safety & Prohibited Target Guards', () => {
    it('successfully loads staging configuration from .env.staging', () => {
      const runner = new StagingSecurityRunner({ mode: 'dry-run' });
      const config = runner.loadConfig(stagingEnvPath);

      expect(config).toBeDefined();
      expect(config.supabaseUrl).toMatch(/^https:\/\//);
      expect(config.supabaseAnonKey.length).toBeGreaterThan(10);
      expect(config.projectRef).not.toBe('zsugpkramhwuvoynhadz');
      expect(config.storageBucket).toBe('trip-documents');
    });

    it('strictly prohibits reading .env.local', () => {
      const runner = new StagingSecurityRunner({ mode: 'dry-run' });
      const localEnvPath = path.resolve(__dirname, '..', '.env.local');

      expect(() => runner.loadConfig(localEnvPath)).toThrow(SafetyViolationError);
      expect(() => runner.loadConfig(localEnvPath)).toThrow(/Prohibited environment file/);
    });

    it('strictly prohibits reading .env or .env.production', () => {
      const runner = new StagingSecurityRunner({ mode: 'dry-run' });
      const prodEnvPath = path.resolve(__dirname, '..', '.env.production');

      expect(() => runner.loadConfig(prodEnvPath)).toThrow(SafetyViolationError);
    });

    it('rejects configurations containing service_role keys', () => {
      const runner = new StagingSecurityRunner({ mode: 'dry-run' });
      const tempFakeEnv = path.join(tempScratchDir, '.env.fake.staging');
      fs.writeFileSync(
        tempFakeEnv,
        'NEXT_PUBLIC_SUPABASE_URL=https://testref.supabase.co\nNEXT_PUBLIC_SUPABASE_ANON_KEY=service_role_secret_key_prohibited\n'
      );

      expect(() => runner.loadConfig(tempFakeEnv)).toThrow(SafetyViolationError);
      expect(() => runner.loadConfig(tempFakeEnv)).toThrow(/service_role/);
    });

    it('aborts immediately if projectRef matches known production project', () => {
      const runner = new StagingSecurityRunner({ mode: 'dry-run' });
      const tempFakeProdEnv = path.join(tempScratchDir, '.env.prod-mock.staging');
      fs.writeFileSync(
        tempFakeProdEnv,
        'NEXT_PUBLIC_SUPABASE_URL=https://zsugpkramhwuvoynhadz.supabase.co\nNEXT_PUBLIC_SUPABASE_ANON_KEY=valid_anon_key_mock_12345\n'
      );

      expect(() => runner.loadConfig(tempFakeProdEnv)).toThrow(SafetyViolationError);
      expect(() => runner.loadConfig(tempFakeProdEnv)).toThrow(/KNOWN PRODUCTION PROJECT/);
    });
  });

  describe('2. Mutation Guardrails & Manual Approval Gates', () => {
    it('blocks mutations unconditionally in dry-run mode', () => {
      const runner = new StagingSecurityRunner({ mode: 'dry-run' });
      runner.loadConfig(stagingEnvPath);

      // Even if token is set, dry-run must block mutations
      process.env.YATRA_STAGING_CONFIRMATION = 'CONFIRM_YATRA_STAGING_VERIFICATION';
      expect(() => runner.assertMutationAllowed()).toThrow(SafetyViolationError);
      expect(() => runner.assertMutationAllowed()).toThrow(/Cannot perform mutations in dry-run mode/);
    });

    it('blocks live mutations when confirmation token is missing', () => {
      const runner = new StagingSecurityRunner({ mode: 'live' });
      runner.loadConfig(stagingEnvPath);

      expect(() => runner.assertMutationAllowed()).toThrow(SafetyViolationError);
      expect(() => runner.assertMutationAllowed()).toThrow(/Missing or invalid YATRA_STAGING_CONFIRMATION token/);
    });

    it('blocks live mutations when confirmation token is incorrect', () => {
      const runner = new StagingSecurityRunner({ mode: 'live' });
      runner.loadConfig(stagingEnvPath);

      process.env.YATRA_STAGING_CONFIRMATION = 'YES_PLEASE_CONTINUE';
      expect(() => runner.assertMutationAllowed()).toThrow(SafetyViolationError);
      expect(() => runner.assertMutationAllowed()).toThrow(/Missing or invalid YATRA_STAGING_CONFIRMATION token/);
    });

    it('permits mutation check only when mode is live and exact token is supplied', () => {
      const runner = new StagingSecurityRunner({ mode: 'live' });
      runner.loadConfig(stagingEnvPath);

      process.env.YATRA_STAGING_CONFIRMATION = 'CONFIRM_YATRA_STAGING_VERIFICATION';
      expect(() => runner.assertMutationAllowed()).not.toThrow();
    });
  });

  describe('3. Unique Identifiers & Staging Run Isolation', () => {
    it('generates unique run IDs and distinct resource UUIDs per instance', () => {
      const runner1 = new StagingSecurityRunner({ mode: 'dry-run' });
      const runner2 = new StagingSecurityRunner({ mode: 'dry-run' });

      expect(runner1.runId).not.toBe(runner2.runId);
      expect(runner1.tripId).not.toBe(runner2.tripId);
      expect(runner1.expenseId).not.toBe(runner2.expenseId);
      expect(runner1.storagePath).not.toBe(runner2.storagePath);
    });

    it('ensures storage path is isolated to user folder and never targets root', () => {
      const userUuid = '12345678-1234-4000-8000-123456789abc';
      const runner = new StagingSecurityRunner({ mode: 'dry-run', userAUuid: userUuid });

      expect(runner.storagePath.startsWith(`${userUuid}/`)).toBe(true);
      expect(runner.storagePath).toContain('audit_test_');
      expect(runner.illegalRootPath).not.toContain('/');
    });

    it('formats synthetic payloads with unique run identifier', () => {
      const runner = new StagingSecurityRunner({ mode: 'dry-run' });
      const payloads = runner.getPayloads();

      expect(payloads.tripA.id).toBe(runner.tripId);
      expect(payloads.tripA.title).toContain(runner.runId);
      expect(payloads.expenseA.trip_id).toBe(runner.tripId);
      expect(payloads.illegalExpenseB.trip_id).toBe(runner.tripId);
    });
  });

  describe('4. Dry-Run Verification Matrix (Zero Mutations)', () => {
    it('executes all 13 test cases in dry-run mode with 0 network mutations', async () => {
      const runner = new StagingSecurityRunner({ mode: 'dry-run' });
      runner.loadConfig(stagingEnvPath);

      const results = await runner.runMatrix();

      expect(results).toHaveLength(13);

      // Verify all TC-01 to TC-13 are present
      for (let i = 1; i <= 13; i++) {
        const id = `TC-${i < 10 ? '0' + i : i}`;
        const found = results.find(r => r.testId === id);
        expect(found).toBeDefined();
        expect(found!.executed).toBe(false);
        expect(found!.independentCheckDescription).toBeDefined();
        expect(found!.independentCheckDescription.length).toBeGreaterThan(10);
      }

      // Verify zero resources recorded in live ledger during dry-run
      expect(runner.ledger.createdTripIds).toHaveLength(0);
      expect(runner.ledger.createdExpenseIds).toHaveLength(0);
      expect(runner.ledger.createdStoragePaths).toHaveLength(0);
    });

    it('ensures every unauthorized test case defines an independent state verification', async () => {
      const runner = new StagingSecurityRunner({ mode: 'dry-run' });
      runner.loadConfig(stagingEnvPath);

      const results = await runner.runMatrix();

      const unauthorizedCases = ['TC-03', 'TC-04', 'TC-05', 'TC-07', 'TC-08', 'TC-10', 'TC-11', 'TC-12'];

      for (const tcId of unauthorizedCases) {
        const tc = results.find(r => r.testId === tcId);
        expect(tc).toBeDefined();
        expect(tc!.actor === 'User B' || tcId === 'TC-12').toBe(true);
        expect(tc!.independentCheckDescription.toLowerCase()).toMatch(/verify|check|query/);
      }
    });
  });

  describe('5. Separated Cleanup & Ledger Isolation', () => {
    it('refuses cleanup without explicit confirmed flag', async () => {
      const runner = new StagingSecurityRunner({ mode: 'cleanup' });
      runner.loadConfig(stagingEnvPath);
      process.env.YATRA_STAGING_CONFIRMATION = 'CONFIRM_YATRA_STAGING_VERIFICATION';

      const fakeLedgerPath = path.join(tempScratchDir, 'ledger-fake.json');
      fs.writeFileSync(
        fakeLedgerPath,
        JSON.stringify({
          runId: 'fake-run',
          timestamp: new Date().toISOString(),
          projectRef: runner.config!.projectRef,
          createdTripIds: ['trip-1'],
          createdExpenseIds: ['exp-1'],
          createdStoragePaths: ['path-1'],
        })
      );

      await expect(
        runner.executeCleanup({ ledgerPath: fakeLedgerPath, confirmed: false })
      ).rejects.toThrow(SafetyViolationError);
      await expect(
        runner.executeCleanup({ ledgerPath: fakeLedgerPath, confirmed: false })
      ).rejects.toThrow(/confirmation flag is false/);
    });

    it('refuses cleanup if ledger projectRef does not match current staging project', async () => {
      const runner = new StagingSecurityRunner({ mode: 'cleanup' });
      runner.loadConfig(stagingEnvPath);
      process.env.YATRA_STAGING_CONFIRMATION = 'CONFIRM_YATRA_STAGING_VERIFICATION';

      const mismatchLedgerPath = path.join(tempScratchDir, 'ledger-mismatch.json');
      fs.writeFileSync(
        mismatchLedgerPath,
        JSON.stringify({
          runId: 'sec_mismatch_123',
          timestamp: new Date().toISOString(),
          projectRef: 'foreign-project-ref',
          createdTripIds: ['trip-foreign'],
          createdExpenseIds: [],
          createdStoragePaths: [],
        })
      );

      await expect(
        runner.executeCleanup({ ledgerPath: mismatchLedgerPath, confirmed: true })
      ).rejects.toThrow(SafetyViolationError);
      await expect(
        runner.executeCleanup({ ledgerPath: mismatchLedgerPath, confirmed: true })
      ).rejects.toThrow(/does not match current staging project/);
    });

    it('refuses cleanup if ledger contains foreign storage paths not matching run signature', async () => {
      const runner = new StagingSecurityRunner({ mode: 'cleanup' });
      runner.loadConfig(stagingEnvPath);
      process.env.YATRA_STAGING_CONFIRMATION = 'CONFIRM_YATRA_STAGING_VERIFICATION';

      const rogueLedgerPath = path.join(tempScratchDir, 'ledger-rogue.json');
      fs.writeFileSync(
        rogueLedgerPath,
        JSON.stringify({
          runId: 'sec_valid_run_123',
          timestamp: new Date().toISOString(),
          projectRef: runner.config!.projectRef,
          createdTripIds: [],
          createdExpenseIds: [],
          createdStoragePaths: ['user-other/important_production_document.pdf'],
        })
      );

      await expect(
        runner.executeCleanup({ ledgerPath: rogueLedgerPath, confirmed: true })
      ).rejects.toThrow(SafetyViolationError);
      await expect(
        runner.executeCleanup({ ledgerPath: rogueLedgerPath, confirmed: true })
      ).rejects.toThrow(/Foreign or unregistered storage path detected in ledger/);
    });
  });

  describe('6. Session Validation & User Path Consistency Guards', () => {
    it('refuses live initialization if session tokens are missing', async () => {
      const runner = new StagingSecurityRunner({ mode: 'live' });
      runner.loadConfig(stagingEnvPath);

      await expect(
        runner.validateAndInitializeSessions({})
      ).rejects.toThrow(SafetyViolationError);
      await expect(
        runner.validateAndInitializeSessions({})
      ).rejects.toThrow(/Live execution requires authenticated session tokens/);
    });

    it('ensures User B storage test cases target the exact same object path uploaded by User A', async () => {
      const userAUuid = '00000000-aaaa-4000-8000-000000000001';
      const userBUuid = '00000000-bbbb-4000-8000-000000000002';
      const runner = new StagingSecurityRunner({ mode: 'dry-run', userAUuid, userBUuid });
      runner.loadConfig(stagingEnvPath);

      const results = await runner.runMatrix();

      const tc09 = results.find(r => r.testId === 'TC-09');
      const tc10 = results.find(r => r.testId === 'TC-10');
      const tc11 = results.find(r => r.testId === 'TC-11');

      expect(tc09).toBeDefined();
      expect(tc10).toBeDefined();
      expect(tc11).toBeDefined();

      // TC-09 uploads to User A folder
      expect(tc09!.action).toContain(runner.storagePath);
      expect(runner.storagePath.startsWith(`${userAUuid}/`)).toBe(true);

      // TC-10 and TC-11 (User B unauthorized access) must target the EXACT same path
      expect(tc10!.action).toContain(runner.storagePath);
      expect(tc11!.action).toContain(runner.storagePath);
    });

    it('refuses live runMatrix if runner still has simulation placeholder UUID', async () => {
      const runner = new StagingSecurityRunner({ mode: 'live' });
      runner.loadConfig(stagingEnvPath);
      process.env.YATRA_STAGING_CONFIRMATION = 'CONFIRM_YATRA_STAGING_VERIFICATION';

      await expect(runner.runMatrix()).rejects.toThrow(SafetyViolationError);
      await expect(runner.runMatrix()).rejects.toThrow(/simulation placeholder UUIDs/);
    });
  });
});

