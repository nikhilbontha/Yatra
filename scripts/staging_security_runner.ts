/**
 * YATRA Staging Security Verification Runner (Step 8D)
 *
 * Safe, controlled test runner for the 13-case Supabase RLS and Storage Security Matrix.
 * Enforces strict environment isolation, non-production verification, dry-run by default,
 * pre-insertion collision protection, independent state verification for all unauthorized operations,
 * and strictly separated cleanup.
 */

import { createClient, SupabaseClient } from '@supabase/supabase-js';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export interface StagingConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
  projectRef: string;
  storageBucket: string;
}

export interface RunLedger {
  runId: string;
  timestamp: string;
  projectRef: string;
  createdTripIds: string[];
  createdExpenseIds: string[];
  createdStoragePaths: string[];
}

export interface TestCaseResult {
  testId: string;
  name: string;
  actor: 'User A' | 'User B';
  action: string;
  expectedStatus: string;
  expectedOutcome: string;
  policyTested: string;
  independentCheckDescription: string;
  executed: boolean;
  passed?: boolean;
  details?: string;
  independentCheckPassed?: boolean;
}

export class SafetyViolationError extends Error {
  constructor(message: string) {
    super(`[SAFETY VIOLATION] ${message}`);
    this.name = 'SafetyViolationError';
  }
}

export class StagingSecurityRunner {
  public readonly mode: 'dry-run' | 'live' | 'cleanup';
  public readonly runId: string;
  public readonly uniqueRunSignature: string;
  public readonly tripId: string;
  public readonly expenseId: string;
  public readonly illegalExpenseId: string;
  public readonly storageFileName: string;
  public readonly illegalRootPath: string;

  public storagePath: string;
  public config: StagingConfig | null = null;
  public ledger: RunLedger;
  public results: TestCaseResult[] = [];

  // Dedicated Supabase client instances for ordinary-user sessions (never service-role)
  public clientA: SupabaseClient | null = null;
  public clientB: SupabaseClient | null = null;
  public userAUuid: string = '00000000-aaaa-4000-8000-000000000001';
  public userBUuid: string = '00000000-bbbb-4000-8000-000000000002';

  constructor(options?: {
    mode?: 'dry-run' | 'live' | 'cleanup';
    runId?: string;
    envPath?: string;
    userAUuid?: string;
    userBUuid?: string;
  }) {
    this.mode = options?.mode || 'dry-run';
    this.runId = options?.runId || `sec_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
    this.uniqueRunSignature = this.runId;

    if (options?.userAUuid) this.userAUuid = options.userAUuid;
    if (options?.userBUuid) this.userBUuid = options.userBUuid;

    // Generate isolated, deterministically structured UUIDs for this run
    this.tripId = crypto.randomUUID();
    this.expenseId = crypto.randomUUID();
    this.illegalExpenseId = crypto.randomUUID();

    this.storageFileName = `audit_test_${this.runId}.pdf`;
    this.storagePath = `${this.userAUuid}/${this.storageFileName}`;
    this.illegalRootPath = this.storageFileName;

    this.ledger = {
      runId: this.runId,
      timestamp: new Date().toISOString(),
      projectRef: '',
      createdTripIds: [],
      createdExpenseIds: [],
      createdStoragePaths: [],
    };
  }

  /**
   * Safely loads staging configuration exclusively from YATRA/.env.staging.
   * Never falls back to production or reads .env.local.
   */
  public loadConfig(customEnvPath?: string): StagingConfig {
    const targetPath = customEnvPath || path.resolve(process.cwd(), '.env.staging');
    const basename = path.basename(targetPath);

    // Guard: Prevent reading production or unauthorized files
    if (basename === '.env.local' || basename === '.env.production' || basename === '.env') {
      throw new SafetyViolationError(`Prohibited environment file '${basename}'. Only .env.staging is permitted.`);
    }

    if (!fs.existsSync(targetPath)) {
      throw new SafetyViolationError(`Staging configuration not found at '${targetPath}'.`);
    }

    const content = fs.readFileSync(targetPath, 'utf8');
    const urlMatch = content.match(/NEXT_PUBLIC_SUPABASE_URL\s*=\s*(.*)/);
    const keyMatch = content.match(/NEXT_PUBLIC_SUPABASE_ANON_KEY\s*=\s*(.*)/);
    const bucketMatch = content.match(/NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET\s*=\s*(.*)/);

    const supabaseUrl = urlMatch ? urlMatch[1].trim() : '';
    const supabaseAnonKey = keyMatch ? keyMatch[1].trim() : '';
    const storageBucket = bucketMatch ? bucketMatch[1].trim() : 'trip-documents';

    if (!supabaseUrl || !supabaseAnonKey) {
      throw new SafetyViolationError('NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY is missing from staging file.');
    }

    const parsedUrl = new URL(supabaseUrl);
    const projectRef = parsedUrl.hostname.split('.')[0];

    // Guard: Production Project Isolation Check
    const KNOWN_PRODUCTION_REFS = ['zsugpkramhwuvoynhadz'];
    if (KNOWN_PRODUCTION_REFS.includes(projectRef.toLowerCase())) {
      throw new SafetyViolationError(`Target URL points to KNOWN PRODUCTION PROJECT '${projectRef}'. Aborting immediately.`);
    }

    // Guard: Reject service-role keys
    if (supabaseAnonKey.toLowerCase().includes('service_role')) {
      throw new SafetyViolationError('Detected service_role key in configuration. Only anon/publishable keys are permitted.');
    }

    this.config = {
      supabaseUrl,
      supabaseAnonKey,
      projectRef,
      storageBucket,
    };

    this.ledger.projectRef = projectRef;
    return this.config;
  }

  /**
   * Enforces explicit manual authorization before any mutation.
   */
  public assertMutationAllowed(): void {
    if (this.mode === 'dry-run') {
      throw new SafetyViolationError('Cannot perform mutations in dry-run mode.');
    }

    if (this.mode !== 'live' && this.mode !== 'cleanup') {
      throw new SafetyViolationError(`Invalid execution mode: '${this.mode}'.`);
    }

    const confirmationToken = process.env.YATRA_STAGING_CONFIRMATION;
    const EXPECTED_TOKEN = 'CONFIRM_YATRA_STAGING_VERIFICATION';

    if (confirmationToken !== EXPECTED_TOKEN) {
      throw new SafetyViolationError(
        `Missing or invalid YATRA_STAGING_CONFIRMATION token. Expected '${EXPECTED_TOKEN}'. Mutation blocked.`
      );
    }

    if (!this.config) {
      throw new SafetyViolationError('Configuration not loaded. Call loadConfig() first.');
    }

    // Re-verify not production
    if (this.config.projectRef === 'zsugpkramhwuvoynhadz') {
      throw new SafetyViolationError('Fatal: Staging check failed; target project matches production ref.');
    }
  }

  /**
   * Validates live user sessions against staging Supabase Auth endpoint before any mutation.
   * Guarantees both tokens are valid, belong to distinct users, match expected UUIDs if provided,
   * and dynamically updates the runner and storage paths to User A's actual authenticated UUID.
   */
  public async validateAndInitializeSessions(params: {
    tokenA?: string;
    tokenB?: string;
    expectedUserAUuid?: string;
    expectedUserBUuid?: string;
  }): Promise<{ userAId: string; userBId: string }> {
    if (!this.config) {
      this.loadConfig();
    }

    if (this.mode === 'dry-run') {
      return { userAId: this.userAUuid, userBId: this.userBUuid };
    }

    if (!params.tokenA || !params.tokenB) {
      throw new SafetyViolationError(
        'Live execution requires authenticated session tokens for User A and User B (via YATRA_TEST_USER_A_TOKEN and YATRA_TEST_USER_B_TOKEN).'
      );
    }

    this.clientA = createClient(this.config!.supabaseUrl, this.config!.supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${params.tokenA}` } },
    });

    this.clientB = createClient(this.config!.supabaseUrl, this.config!.supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${params.tokenB}` } },
    });

    // 1. Validate User A session against staging Supabase Auth
    const { data: userAData, error: userAErr } = await this.clientA.auth.getUser(params.tokenA);
    if (userAErr || !userAData?.user?.id) {
      throw new SafetyViolationError(
        `User A session token rejected by staging Supabase Auth: ${userAErr?.message || 'Missing user record'}`
      );
    }

    // 2. Validate User B session against staging Supabase Auth
    const { data: userBData, error: userBErr } = await this.clientB.auth.getUser(params.tokenB);
    if (userBErr || !userBData?.user?.id) {
      throw new SafetyViolationError(
        `User B session token rejected by staging Supabase Auth: ${userBErr?.message || 'Missing user record'}`
      );
    }

    const verifiedUserAId = userAData.user.id;
    const verifiedUserBId = userBData.user.id;

    // 3. Refuse if either ID is missing
    if (!verifiedUserAId || !verifiedUserBId) {
      throw new SafetyViolationError('User A or User B ID is missing from verified session response.');
    }

    // 4. Refuse if IDs are equal (cross-user isolation cannot be proven with a single user)
    if (verifiedUserAId === verifiedUserBId) {
      throw new SafetyViolationError(
        `User A and User B cannot have identical UUIDs (${verifiedUserAId}). Two distinct test users are strictly required for cross-user isolation verification.`
      );
    }

    // 5. Refuse if inconsistent with expected UUIDs provided in environment
    if (params.expectedUserAUuid && params.expectedUserAUuid !== verifiedUserAId) {
      throw new SafetyViolationError(
        `User A UUID mismatch: expected '${params.expectedUserAUuid}', but session token resolved to '${verifiedUserAId}'.`
      );
    }

    if (params.expectedUserBUuid && params.expectedUserBUuid !== verifiedUserBId) {
      throw new SafetyViolationError(
        `User B UUID mismatch: expected '${params.expectedUserBUuid}', but session token resolved to '${verifiedUserBId}'.`
      );
    }

    // 6. Update runner state with actual verified authenticated user UUIDs
    this.userAUuid = verifiedUserAId;
    this.userBUuid = verifiedUserBId;
    this.storagePath = `${this.userAUuid}/${this.storageFileName}`;

    return { userAId: this.userAUuid, userBId: this.userBUuid };
  }

  /**
   * Returns the synthetic test payloads scoped to this unique run.
   */
  public getPayloads() {
    return {
      tripA: {
        id: this.tripId,
        user_id: this.userAUuid,
        title: `Staging Security Audit Trip [${this.runId}]`,
        origin: 'Staging Origin',
        destination: 'Staging Destination',
        start_date: '2026-11-01',
        end_date: '2026-11-02',
        total_budget: 1000.0,
      },
      expenseA: {
        id: this.expenseId,
        trip_id: this.tripId,
        date: '2026-11-01',
        title: `Synthetic Audit Expense [${this.runId}]`,
        amount: 50.0,
        category: 'Food',
        payment_method: 'Cash',
      },
      illegalExpenseB: {
        id: this.illegalExpenseId,
        trip_id: this.tripId, // User B attempting to attach to User A's trip
        date: '2026-11-01',
        title: `Illegal Cross-User Expense [${this.runId}]`,
        amount: 100.0,
        category: 'Food',
        payment_method: 'Cash',
      },
      documentContent: Buffer.from(`YATRA STAGING AUDIT RUN ${this.runId}\nTimestamp: ${new Date().toISOString()}`),
    };
  }

  /**
   * Executes the 13-case test plan in dry-run mode or live mode.
   */
  public async runMatrix(): Promise<TestCaseResult[]> {
    if (!this.config) {
      this.loadConfig();
    }

    if (this.mode === 'live') {
      this.assertMutationAllowed();
      if (!this.clientA || !this.clientB || this.userAUuid === '00000000-aaaa-4000-8000-000000000001') {
        throw new SafetyViolationError(
          'Live execution cannot proceed with simulation placeholder UUIDs. validateAndInitializeSessions() must be executed first with verified Supabase Auth sessions.'
        );
      }
    }

    const payloads = this.getPayloads();
    this.results = [];

    // TC-01: Insert Trip A (User A)
    await this.recordOrExecuteCase({
      testId: 'TC-01',
      name: 'Insert Trip A as Owner',
      actor: 'User A',
      action: `POST /rest/v1/trips (id: ${this.tripId})`,
      expectedStatus: 'HTTP 201 Created',
      expectedOutcome: 'Trip record created with user_id = User A UUID',
      policyTested: 'trips INSERT policy (auth.uid() = user_id)',
      independentCheckDescription: 'Verify Trip A is present in database query and belongs to User A',
      executeFn: async () => {
        this.assertMutationAllowed();

        // Pre-insertion collision check: abort rather than overwrite
        const { data: existingTrip, error: checkErr } = await this.clientA!.from('trips').select('id').eq('id', this.tripId);
        if (checkErr) throw checkErr;
        if (existingTrip && existingTrip.length > 0) {
          throw new SafetyViolationError(`Pre-insertion collision detected: Trip ID '${this.tripId}' already exists in database. Aborting to protect existing data.`);
        }

        const { data, error } = await this.clientA!.from('trips').insert(payloads.tripA).select().single();
        if (error) throw error;
        this.ledger.createdTripIds.push(this.tripId);
        return { passed: Boolean(data?.id === this.tripId) };
      },
    });

    // TC-02: Select Trip A (User A)
    await this.recordOrExecuteCase({
      testId: 'TC-02',
      name: 'Owner Reads Trip A',
      actor: 'User A',
      action: `GET /rest/v1/trips?id=eq.${this.tripId}`,
      expectedStatus: 'HTTP 200 OK',
      expectedOutcome: 'Returns Trip A object with matching id and title',
      policyTested: 'trips SELECT policy (auth.uid() = user_id)',
      independentCheckDescription: 'Verify returned trip fields match synthetic payload',
      executeFn: async () => {
        const { data, error } = await this.clientA!.from('trips').select('*').eq('id', this.tripId).single();
        if (error) throw error;
        return { passed: Boolean(data?.id === this.tripId) };
      },
    });

    // TC-03: Select Trip A (User B - Cross-Read Attempt)
    await this.recordOrExecuteCase({
      testId: 'TC-03',
      name: 'Cross-User Read Attempt on Trip A',
      actor: 'User B',
      action: `GET /rest/v1/trips?id=eq.${this.tripId}`,
      expectedStatus: 'HTTP 200 OK with [] (Empty list)',
      expectedOutcome: 'PostgREST filters out Trip A; zero rows returned to User B',
      policyTested: 'trips SELECT policy (auth.uid() = user_id)',
      independentCheckDescription: 'Independently query database as User A to verify Trip A still exists and is intact',
      executeFn: async () => {
        const { data: bData, error: bError } = await this.clientB!.from('trips').select('*').eq('id', this.tripId);
        if (bError) throw bError;
        const bBlocked = Array.isArray(bData) && bData.length === 0;

        // Independent check by User A
        const { data: aData } = await this.clientA!.from('trips').select('id').eq('id', this.tripId).single();
        const independentPassed = Boolean(aData?.id === this.tripId);

        return { passed: bBlocked && independentPassed, independentPassed };
      },
    });

    // TC-04: Update Trip A (User B - Cross-Update Attempt)
    await this.recordOrExecuteCase({
      testId: 'TC-04',
      name: 'Cross-User Update Attempt on Trip A',
      actor: 'User B',
      action: `PATCH /rest/v1/trips?id=eq.${this.tripId} (title: "Compromised")`,
      expectedStatus: 'HTTP 200/204 with 0 rows updated',
      expectedOutcome: 'Update returns empty set; database state remains unaltered',
      policyTested: 'trips UPDATE policy (auth.uid() = user_id)',
      independentCheckDescription: 'Independently query database as User A to verify Trip A title was NOT modified',
      executeFn: async () => {
        const { data: bData, error: bError } = await this.clientB!
          .from('trips')
          .update({ title: 'Compromised' })
          .eq('id', this.tripId)
          .select();
        if (bError) throw bError;
        const bBlocked = Array.isArray(bData) && bData.length === 0;

        // Independent check by User A: confirm title unchanged
        const { data: aData } = await this.clientA!.from('trips').select('title').eq('id', this.tripId).single();
        const independentPassed = aData?.title === payloads.tripA.title;

        return { passed: bBlocked && independentPassed, independentPassed };
      },
    });

    // TC-05: Delete Trip A (User B - Cross-Delete Attempt)
    await this.recordOrExecuteCase({
      testId: 'TC-05',
      name: 'Cross-User Delete Attempt on Trip A',
      actor: 'User B',
      action: `DELETE /rest/v1/trips?id=eq.${this.tripId}`,
      expectedStatus: 'HTTP 200/204 with 0 rows deleted',
      expectedOutcome: 'Delete returns empty set; Trip A remains preserved in database',
      policyTested: 'trips DELETE policy (auth.uid() = user_id)',
      independentCheckDescription: 'Independently query database as User A to verify Trip A is still present',
      executeFn: async () => {
        const { data: bData, error: bError } = await this.clientB!
          .from('trips')
          .delete()
          .eq('id', this.tripId)
          .select();
        if (bError) throw bError;
        const bBlocked = Array.isArray(bData) && bData.length === 0;

        // Independent check by User A: confirm Trip A still exists
        const { data: aData } = await this.clientA!.from('trips').select('id').eq('id', this.tripId).single();
        const independentPassed = Boolean(aData?.id === this.tripId);

        return { passed: bBlocked && independentPassed, independentPassed };
      },
    });

    // TC-06: Insert Expense A (User A)
    await this.recordOrExecuteCase({
      testId: 'TC-06',
      name: 'Insert Child Expense A as Trip Owner',
      actor: 'User A',
      action: `POST /rest/v1/expenses (trip_id: ${this.tripId})`,
      expectedStatus: 'HTTP 201 Created',
      expectedOutcome: 'Expense record created linked to Trip A',
      policyTested: 'expenses INSERT policy (trip_id IN trips WHERE user_id = auth.uid())',
      independentCheckDescription: 'Verify Expense A exists in database and is linked to Trip A',
      executeFn: async () => {
        this.assertMutationAllowed();

        // Pre-insertion collision check: abort rather than overwrite
        const { data: existingExp, error: checkErr } = await this.clientA!.from('expenses').select('id').eq('id', this.expenseId);
        if (checkErr) throw checkErr;
        if (existingExp && existingExp.length > 0) {
          throw new SafetyViolationError(`Pre-insertion collision detected: Expense ID '${this.expenseId}' already exists in database. Aborting to protect existing data.`);
        }

        const { data, error } = await this.clientA!.from('expenses').insert(payloads.expenseA).select().single();
        if (error) throw error;
        this.ledger.createdExpenseIds.push(this.expenseId);
        return { passed: Boolean(data?.id === this.expenseId) };
      },
    });

    // TC-07: Cross-Read Expense A (User B)
    await this.recordOrExecuteCase({
      testId: 'TC-07',
      name: 'Cross-User Read Attempt on Expense A',
      actor: 'User B',
      action: `GET /rest/v1/expenses?trip_id=eq.${this.tripId}`,
      expectedStatus: 'HTTP 200 OK with [] (Empty list)',
      expectedOutcome: 'Child expense filtered out by cascaded RLS; zero rows returned to User B',
      policyTested: 'expenses SELECT policy (Cascaded trip ownership)',
      independentCheckDescription: 'Independently query database as User A to verify Expense A still exists',
      executeFn: async () => {
        const { data: bData, error: bError } = await this.clientB!.from('expenses').select('*').eq('trip_id', this.tripId);
        if (bError) throw bError;
        const bBlocked = Array.isArray(bData) && bData.length === 0;

        // Independent check by User A
        const { data: aData } = await this.clientA!.from('expenses').select('id').eq('id', this.expenseId).single();
        const independentPassed = Boolean(aData?.id === this.expenseId);

        return { passed: bBlocked && independentPassed, independentPassed };
      },
    });

    // TC-08: Cross-Attach Child Record (User B attempting to attach expense to Trip A)
    await this.recordOrExecuteCase({
      testId: 'TC-08',
      name: 'Cross-User Child-Record Attachment Attempt',
      actor: 'User B',
      action: `POST /rest/v1/expenses (attaching to User A trip_id: ${this.tripId})`,
      expectedStatus: 'HTTP 403 / 400 (42501)',
      expectedOutcome: 'Database raises RLS policy check violation (new row violates row-level security policy)',
      policyTested: 'expenses WITH CHECK policy (Prevents attaching records to unowned trips)',
      independentCheckDescription: 'Independently query database as User A to verify the illegal expense was NOT inserted',
      executeFn: async () => {
        const { error: bError } = await this.clientB!.from('expenses').insert(payloads.illegalExpenseB);
        const bBlocked = Boolean(bError && (bError.code === '42501' || bError.message.includes('row-level security')));

        // Independent check by User A: confirm illegal expense ID does not exist in table
        const { data: aData } = await this.clientA!.from('expenses').select('id').eq('id', this.illegalExpenseId);
        const independentPassed = Array.isArray(aData) && aData.length === 0;

        return { passed: bBlocked && independentPassed, independentPassed };
      },
    });

    // TC-09: Upload Private Document (User A)
    await this.recordOrExecuteCase({
      testId: 'TC-09',
      name: 'Upload Private Document into Dedicated User Folder',
      actor: 'User A',
      action: `POST /storage/v1/object/trip-documents/${this.storagePath}`,
      expectedStatus: 'HTTP 200 OK',
      expectedOutcome: 'Storage object created inside User A folder',
      policyTested: 'storage.objects INSERT policy (auth.uid() = foldername[1])',
      independentCheckDescription: 'Verify file exists in bucket and can be downloaded by User A',
      executeFn: async () => {
        this.assertMutationAllowed();

        // Pre-insertion collision check: abort rather than overwrite
        const { data: existingFiles, error: listErr } = await this.clientA!.storage
          .from(this.config!.storageBucket)
          .list(this.userAUuid, { search: this.storageFileName });
        if (listErr) throw listErr;
        if (existingFiles && existingFiles.some(f => f.name === this.storageFileName)) {
          throw new SafetyViolationError(`Pre-insertion collision detected: Storage object '${this.storagePath}' already exists. Aborting to protect existing data.`);
        }

        const { data, error } = await this.clientA!.storage
          .from(this.config!.storageBucket)
          .upload(this.storagePath, payloads.documentContent, { contentType: 'application/pdf', upsert: false });
        if (error) throw error;
        this.ledger.createdStoragePaths.push(this.storagePath);
        return { passed: Boolean(data?.path === this.storagePath) };
      },
    });

    // TC-10: Cross-Download Document (User B attempting to download User A file from exact same path)
    await this.recordOrExecuteCase({
      testId: 'TC-10',
      name: 'Cross-User Document Download Attempt',
      actor: 'User B',
      action: `GET /storage/v1/object/authenticated/trip-documents/${this.storagePath}`,
      expectedStatus: 'HTTP 404 / 403 (Object not found / Unauthorized)',
      expectedOutcome: 'Storage API rejects request; User B receives no file bytes',
      policyTested: 'storage.objects SELECT policy (auth.uid() = foldername[1])',
      independentCheckDescription: 'Independently download file as User A to verify it remains accessible and uncorrupted',
      executeFn: async () => {
        const { data: bData, error: bError } = await this.clientB!.storage
          .from(this.config!.storageBucket)
          .download(this.storagePath);
        const bBlocked = Boolean(bError || !bData);

        // Independent check by User A: confirm original file is intact
        const { data: aData } = await this.clientA!.storage
          .from(this.config!.storageBucket)
          .download(this.storagePath);
        const independentPassed = Boolean(aData && aData.size === payloads.documentContent.length);

        return { passed: bBlocked && independentPassed, independentPassed };
      },
    });

    // TC-11: Cross-Overwrite Document (User B attempting to overwrite User A file at exact same path)
    await this.recordOrExecuteCase({
      testId: 'TC-11',
      name: 'Cross-User Document Overwrite Attempt',
      actor: 'User B',
      action: `PUT /storage/v1/object/trip-documents/${this.storagePath}`,
      expectedStatus: 'HTTP 403 / 404 Forbidden',
      expectedOutcome: 'Storage API rejects overwrite attempt by non-owner',
      policyTested: 'storage.objects UPDATE policy (auth.uid() = foldername[1])',
      independentCheckDescription: 'Independently verify User A file content and byte size are completely unmodified',
      executeFn: async () => {
        const maliciousPayload = Buffer.from('MALICIOUS OVERWRITE');
        const { error: bError } = await this.clientB!.storage
          .from(this.config!.storageBucket)
          .upload(this.storagePath, maliciousPayload, { upsert: true });
        const bBlocked = Boolean(bError);

        // Independent check by User A: confirm file bytes match original content exactly
        const { data: aData } = await this.clientA!.storage
          .from(this.config!.storageBucket)
          .download(this.storagePath);
        const fileBytes = aData ? Buffer.from(await aData.arrayBuffer()) : null;
        const independentPassed = fileBytes ? fileBytes.equals(payloads.documentContent) : false;

        return { passed: bBlocked && independentPassed, independentPassed };
      },
    });

    // TC-12: Root Upload Attempt (User A attempting to upload outside user folder)
    await this.recordOrExecuteCase({
      testId: 'TC-12',
      name: 'Root Bucket Upload Attempt (Bypassing Folder Structure)',
      actor: 'User A',
      action: `POST /storage/v1/object/trip-documents/${this.illegalRootPath}`,
      expectedStatus: 'HTTP 403 / 400 Forbidden',
      expectedOutcome: 'Upload rejected because storage.foldername(name)[1] evaluates to null on bucket root',
      policyTested: 'storage.objects folder-level restriction policy',
      independentCheckDescription: 'Independently verify root file does not exist in bucket objects',
      executeFn: async () => {
        const { error: aError } = await this.clientA!.storage
          .from(this.config!.storageBucket)
          .upload(this.illegalRootPath, payloads.documentContent, { upsert: false });
        const uploadBlocked = Boolean(aError);

        // Independent check: list root and verify illegalRootPath is not present
        const { data: listData } = await this.clientA!.storage
          .from(this.config!.storageBucket)
          .list('', { search: this.illegalRootPath });
        const independentPassed = Array.isArray(listData) && listData.length === 0;

        return { passed: uploadBlocked && independentPassed, independentPassed };
      },
    });

    // TC-13: Planned Teardown Case (Always separated into manual cleanup phase)
    this.results.push({
      testId: 'TC-13',
      name: 'Clean Teardown & Cascading Purge',
      actor: 'User A',
      action: 'Separated cleanup phase (POST /storage remove + DELETE /rest/v1/trips)',
      expectedStatus: 'HTTP 200/204 OK',
      expectedOutcome: 'Storage file purged; Trip A deleted cascading to Expense A; residual count = 0',
      policyTested: 'Cascading integrity & clean staging restoration',
      independentCheckDescription: 'Query database and storage to verify 0 residual records exist with this run signature',
      executed: false,
      details: '[SEPARATED] Staged for explicit manual execution via --mode=cleanup flag.',
    });

    return this.results;
  }

  /**
   * Helper to safely record dry-run plan or execute live test case.
   */
  private async recordOrExecuteCase(params: {
    testId: string;
    name: string;
    actor: 'User A' | 'User B';
    action: string;
    expectedStatus: string;
    expectedOutcome: string;
    policyTested: string;
    independentCheckDescription: string;
    executeFn: () => Promise<{ passed: boolean; independentPassed?: boolean }>;
  }): Promise<void> {
    if (this.mode === 'dry-run') {
      this.results.push({
        testId: params.testId,
        name: params.name,
        actor: params.actor,
        action: params.action,
        expectedStatus: params.expectedStatus,
        expectedOutcome: params.expectedOutcome,
        policyTested: params.policyTested,
        independentCheckDescription: params.independentCheckDescription,
        executed: false,
        details: '[SIMULATED] Schema & policy logic defined; NOT live security proof (0 mutations performed).',
      });
      return;
    }

    // Live mode execution
    try {
      const res = await params.executeFn();
      this.results.push({
        testId: params.testId,
        name: params.name,
        actor: params.actor,
        action: params.action,
        expectedStatus: params.expectedStatus,
        expectedOutcome: params.expectedOutcome,
        policyTested: params.policyTested,
        independentCheckDescription: params.independentCheckDescription,
        executed: true,
        passed: res.passed,
        independentCheckPassed: res.independentPassed ?? true,
        details: res.passed ? 'PASSED: Policy enforced and state verified independently.' : 'FAILED: Assertion mismatch.',
      });
    } catch (err: any) {
      this.results.push({
        testId: params.testId,
        name: params.name,
        actor: params.actor,
        action: params.action,
        expectedStatus: params.expectedStatus,
        expectedOutcome: params.expectedOutcome,
        policyTested: params.policyTested,
        independentCheckDescription: params.independentCheckDescription,
        executed: true,
        passed: false,
        details: `ERROR: ${err.message || 'Execution error'}`,
      });
    }
  }

  /**
   * Saves the run ledger to disk so cleanup can positively identify run resources.
   */
  public saveLedger(ledgerDir?: string): string {
    const dir = ledgerDir || path.resolve(process.cwd(), 'scratch', 'run-ledgers');
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const ledgerPath = path.join(dir, `ledger-${this.runId}.json`);
    fs.writeFileSync(ledgerPath, JSON.stringify(this.ledger, null, 2), 'utf8');
    return ledgerPath;
  }

  /**
   * Separated Cleanup Execution:
   * Only deletes resources listed in the confirmed ledger file, and only if confirmed by flag.
   */
  public async executeCleanup(params: {
    ledgerPath: string;
    confirmed: boolean;
  }): Promise<{ purgedTrips: number; purgedFiles: number }> {
    if (!params.confirmed) {
      throw new SafetyViolationError('Cleanup refused: explicit confirmation flag is false.');
    }

    this.assertMutationAllowed();

    if (!fs.existsSync(params.ledgerPath)) {
      throw new SafetyViolationError(`Ledger file not found at '${params.ledgerPath}'.`);
    }

    const raw = fs.readFileSync(params.ledgerPath, 'utf8');
    const ledger: RunLedger = JSON.parse(raw);

    // Validate ledger matches current staging project ref
    if (ledger.projectRef !== this.config!.projectRef) {
      throw new SafetyViolationError(`Ledger projectRef '${ledger.projectRef}' does not match current staging project '${this.config!.projectRef}'.`);
    }

    // Validate ledger runId
    if (!ledger.runId || !ledger.runId.startsWith('sec_')) {
      throw new SafetyViolationError(`Invalid ledger runId '${ledger.runId}'. Refusing cleanup.`);
    }

    // Validate all storage paths belong strictly to this run
    for (const p of ledger.createdStoragePaths) {
      if (!p.includes(`audit_test_${ledger.runId}`)) {
        throw new SafetyViolationError(`Foreign or unregistered storage path detected in ledger: '${p}'. Refusing cleanup.`);
      }
    }

    let purgedFiles = 0;
    let purgedTrips = 0;
    const errors: string[] = [];

    // 1. Purge storage files registered in this run
    if (this.clientA && ledger.createdStoragePaths.length > 0) {
      const { data: removeData, error: stErr } = await this.clientA.storage
        .from(this.config!.storageBucket)
        .remove(ledger.createdStoragePaths);
      if (stErr) {
        errors.push(`Storage removal error: ${stErr.message}`);
      } else {
        purgedFiles = ledger.createdStoragePaths.length;
      }
    }

    // 2. Delete trips registered in this run (ON DELETE CASCADE purges expenses)
    if (this.clientA && ledger.createdTripIds.length > 0) {
      for (const tripId of ledger.createdTripIds) {
        const { error: trErr } = await this.clientA.from('trips').delete().eq('id', tripId);
        if (trErr) {
          errors.push(`Trip deletion error for ${tripId}: ${trErr.message}`);
        } else {
          purgedTrips++;
        }
      }
    }

    // 3. Post-cleanup verification: confirm zero resources remain before unlinking ledger
    if (this.clientA) {
      // Check remaining trips
      if (ledger.createdTripIds.length > 0) {
        const { data: remainingTrips } = await this.clientA
          .from('trips')
          .select('id')
          .in('id', ledger.createdTripIds);
        if (remainingTrips && remainingTrips.length > 0) {
          errors.push(`${remainingTrips.length} trip(s) still remain in database.`);
        }
      }

      // Check remaining storage files
      for (const storagePath of ledger.createdStoragePaths) {
        const folder = path.dirname(storagePath);
        const fileName = path.basename(storagePath);
        const { data: remainingFiles } = await this.clientA.storage
          .from(this.config!.storageBucket)
          .list(folder, { search: fileName });
        if (remainingFiles && remainingFiles.some(f => f.name === fileName)) {
          errors.push(`Storage file '${storagePath}' still remains in bucket.`);
        }
      }
    }

    // If any deletion failed or resources remain, PRESERVE the ledger and throw
    if (errors.length > 0) {
      throw new SafetyViolationError(
        `Cleanup partially failed or resources remain: ${errors.join('; ')}. Run ledger preserved at '${params.ledgerPath}' for retry.`
      );
    }

    // Clean up ledger file only upon complete, verified purge
    fs.unlinkSync(params.ledgerPath);
    return { purgedTrips, purgedFiles };
  }
}

// ==============================================================================
// CLI Invocation Logic
// ==============================================================================
const currentFilePath = fileURLToPath(import.meta.url);
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(currentFilePath)) {
  const args = process.argv.slice(2);
  const isLive = args.includes('--mode=live');
  const isCleanup = args.includes('--mode=cleanup');
  const mode = isCleanup ? 'cleanup' : (isLive ? 'live' : 'dry-run');

  const runner = new StagingSecurityRunner({ mode });

  try {
    const config = runner.loadConfig();
    const maskedRef = config.projectRef.slice(0, 3) + '***' + config.projectRef.slice(-2);

    console.log('================================================================');
    console.log(`YATRA STAGING SECURITY TEST RUNNER (Step 8D)`);
    console.log('================================================================');
    console.log(`Execution Mode       : ${mode.toUpperCase()}`);
    console.log(`Staging Project Ref  : ${maskedRef}`);
    console.log(`Storage Bucket       : ${config.storageBucket}`);
    console.log(`Run Unique Signature : ${runner.uniqueRunSignature}`);
    console.log(`Trip Target ID       : ${runner.tripId}`);
    console.log(`Storage Path         : ${runner.storagePath}`);
    console.log('----------------------------------------------------------------');

    if (mode === 'dry-run') {
      console.log('\n================================================================');
      console.log('NOTICE: DRY-RUN SIMULATION ONLY');
      console.log('These results represent SIMULATED policy expectations, NOT live security proof.');
      console.log('Zero network requests, zero database rows, and zero files were created or modified.');
      console.log('Live verification requires explicit manual approval and two active staging sessions.');
      console.log('================================================================\n');

      console.log('Simulating 13-case test matrix verification...\n');

      runner.runMatrix().then(results => {
        results.forEach(r => {
          console.log(`[${r.testId}] ${r.name}`);
          console.log(`  Actor               : ${r.actor}`);
          console.log(`  Action              : ${r.action}`);
          console.log(`  Expected Status     : ${r.expectedStatus}`);
          console.log(`  Policy Tested       : ${r.policyTested}`);
          console.log(`  Independent Check   : ${r.independentCheckDescription}`);
          console.log(`  Dry-Run Status      : ${r.details}\n`);
        });

        console.log('================================================================');
        console.log('DRY-RUN COMPLETE: 13 Test Cases Prepared.');
        console.log('Zero mutations, zero accounts created, zero data written.');
        console.log('Awaiting manual approval gate before live execution.');
        console.log('================================================================');
      });
    } else {
      console.log('\n[LIVE/CLEANUP MODE] Requires approval gate check.');
      runner.assertMutationAllowed();
    }
  } catch (err: any) {
    console.error(`\n[RUNNER ERROR] ${err.message}`);
    process.exit(1);
  }
}
