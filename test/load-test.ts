/**
 * Multi-Scenario High-Concurrency Load Testing Suite
 * Clinic Management SaaS
 */

interface MetricResult {
  scenarioName: string;
  totalRequests: number;
  successfulRequests: number;
  failedRequests: number;
  durationMs: number;
  requestsPerSecond: number;
  minLatencyMs: number;
  meanLatencyMs: number;
  p50LatencyMs: number;
  p95LatencyMs: number;
  p99LatencyMs: number;
  maxLatencyMs: number;
  errorMessages: string[];
}

function calculatePercentile(
  sortedValues: number[],
  percentile: number,
): number {
  if (sortedValues.length === 0) return 0;
  const index = Math.ceil((percentile / 100) * sortedValues.length) - 1;
  return sortedValues[Math.max(0, Math.min(index, sortedValues.length - 1))];
}

async function runBenchmark(
  name: string,
  totalRequests: number,
  concurrency: number,
  requestFn: (
    iteration: number,
  ) => Promise<{ ok: boolean; status: number; error?: string }>,
): Promise<MetricResult> {
  console.log(`\n============================================================`);
  console.log(`🚀 Starting Scenario: ${name}`);
  console.log(`   Requests: ${totalRequests} | Concurrency: ${concurrency}`);
  console.log(`============================================================`);

  const latencies: number[] = [];
  let successful = 0;
  let failed = 0;
  const errors: string[] = [];
  let currentIndex = 0;

  const startTime = Date.now();

  async function worker() {
    while (currentIndex < totalRequests) {
      const idx = currentIndex++;
      const reqStart = performance.now();
      try {
        const res = await requestFn(idx);
        const reqEnd = performance.now();
        const duration = reqEnd - reqStart;
        latencies.push(duration);

        if (res.ok) {
          successful++;
        } else {
          failed++;
          if (errors.length < 5 && res.error) {
            errors.push(`HTTP ${res.status}: ${res.error}`);
          }
        }
      } catch (err: any) {
        const reqEnd = performance.now();
        latencies.push(reqEnd - reqStart);
        failed++;
        if (errors.length < 5) {
          errors.push(err.message || 'Request network failure');
        }
      }
    }
  }

  const workers = Array.from({ length: concurrency }, () => worker());
  await Promise.all(workers);

  const totalDuration = Date.now() - startTime;
  latencies.sort((a, b) => a - b);

  const sum = latencies.reduce((acc, val) => acc + val, 0);
  const mean = latencies.length ? sum / latencies.length : 0;
  const rps = totalRequests / (totalDuration / 1000);

  const result: MetricResult = {
    scenarioName: name,
    totalRequests,
    successfulRequests: successful,
    failedRequests: failed,
    durationMs: totalDuration,
    requestsPerSecond: parseFloat(rps.toFixed(2)),
    minLatencyMs: parseFloat((latencies[0] || 0).toFixed(2)),
    meanLatencyMs: parseFloat(mean.toFixed(2)),
    p50LatencyMs: parseFloat(calculatePercentile(latencies, 50).toFixed(2)),
    p95LatencyMs: parseFloat(calculatePercentile(latencies, 95).toFixed(2)),
    p99LatencyMs: parseFloat(calculatePercentile(latencies, 99).toFixed(2)),
    maxLatencyMs: parseFloat((latencies[latencies.length - 1] || 0).toFixed(2)),
    errorMessages: errors,
  };

  console.log(`📊 Results for [${name}]:`);
  console.log(
    `   - Completed: ${result.successfulRequests}/${result.totalRequests} succeeded (${((result.successfulRequests / result.totalRequests) * 100).toFixed(1)}%)`,
  );
  console.log(`   - Throughput: ${result.requestsPerSecond} req/sec`);
  console.log(
    `   - Latencies: p50 = ${result.p50LatencyMs}ms | p95 = ${result.p95LatencyMs}ms | p99 = ${result.p99LatencyMs}ms | max = ${result.maxLatencyMs}ms`,
  );
  if (result.errorMessages.length > 0) {
    console.log(`   ⚠️ Sample Errors:`, result.errorMessages);
  }

  return result;
}

async function main() {
  const BASE_URL = process.env.API_URL || 'http://localhost:4000/api';
  console.log(`🎯 Target API: ${BASE_URL}`);

  // Step 1: Healthcheck
  console.log('\n🔍 Verifying server health...');
  const healthRes = await fetch(`${BASE_URL}/health`);
  if (!healthRes.ok) {
    throw new Error(
      `Server at ${BASE_URL} is not responding (Status: ${healthRes.status})`,
    );
  }
  console.log('✅ Server healthcheck passed.');

  // Step 2: Authenticate as Clinic Admin
  console.log(
    '🔑 Authenticating as Clinic Admin (clinicadmin@apexcare.org)...',
  );
  const loginRes = await fetch(`${BASE_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'clinicadmin@apexcare.org',
      password: 'password123',
    }),
  });

  if (!loginRes.ok) {
    const txt = await loginRes.text();
    throw new Error(`Login failed (${loginRes.status}): ${txt}`);
  }

  const loginData = await loginRes.json();
  const token = loginData.data?.accessToken || loginData.accessToken;
  const clinicId = loginData.data?.user?.clinicId || loginData.user?.clinicId;
  console.log(`✅ Authenticated successfully. Clinic ID: ${clinicId}`);

  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };

  // Pre-fetch a doctor & patient for write scenarios
  console.log('🔍 Fetching doctor and patient references for testing...');
  const usersRes = await fetch(`${BASE_URL}/users`, { headers: authHeaders });
  const usersData = await usersRes.json();
  const doctors = (usersData.data || usersData).filter(
    (u: any) => u.role === 'DOCTOR' || u.doctorProfile,
  );
  const testDoctorId = doctors[0]?.id;

  const patientsRes = await fetch(`${BASE_URL}/patients?limit=5`, {
    headers: authHeaders,
  });
  const patientsData = await patientsRes.json();
  const patientList = patientsData.data?.patients || patientsData.data || [];
  const testPatientId = patientList[0]?.id;

  console.log(
    `   Doctor ID: ${testDoctorId || 'None'} | Patient ID: ${testPatientId || 'None'}`,
  );

  const allResults: MetricResult[] = [];

  // ============================================================================
  // Scenario 1: Clinic Live Queue Broadcast Polling
  // High-frequency read load simulating concurrent queue workstations polling
  // ============================================================================
  const scenario1 = await runBenchmark(
    'Clinic Live Queue Polling (GET /appointments/queue/live)',
    150,
    30,
    async () => {
      const res = await fetch(`${BASE_URL}/appointments/queue/live`, {
        headers: authHeaders,
      });
      if (!res.ok) {
        const text = await res.text();
        return { ok: false, status: res.status, error: text };
      }
      return { ok: true, status: 200 };
    },
  );
  allResults.push(scenario1);

  // ============================================================================
  // Scenario 2: Patient Directory Listing & Search (Read Load)
  // ============================================================================
  const scenario2 = await runBenchmark(
    'Patient Directory & Search Query (GET /patients)',
    120,
    20,
    async (i) => {
      const page = (i % 3) + 1;
      const res = await fetch(`${BASE_URL}/patients?page=${page}&limit=10`, {
        headers: authHeaders,
      });
      if (!res.ok) {
        const text = await res.text();
        return { ok: false, status: res.status, error: text };
      }
      return { ok: true, status: 200 };
    },
  );
  allResults.push(scenario2);

  // ============================================================================
  // Scenario 3: Appointment Slot Availability Computation
  // Tests schedule calculation, break filtering, and leaves
  // ============================================================================
  if (testDoctorId) {
    const todayStr = new Date().toISOString().split('T')[0];
    const scenario3 = await runBenchmark(
      'Doctor Appointment Slot Availability (GET /appointments/availability)',
      100,
      20,
      async () => {
        const res = await fetch(
          `${BASE_URL}/appointments/availability?doctorId=${testDoctorId}&date=${todayStr}`,
          { headers: authHeaders },
        );
        if (!res.ok) {
          const text = await res.text();
          return { ok: false, status: res.status, error: text };
        }
        return { ok: true, status: 200 };
      },
    );
    allResults.push(scenario3);
  }

  // ============================================================================
  // Scenario 4: Concurrent Walk-In Patient Queue Registrations (Write Load)
  // Tests sequential token allocation, transactions, and row isolation
  // ============================================================================
  if (testDoctorId && testPatientId) {
    const scenario4 = await runBenchmark(
      'Concurrent Walk-In Token Allocation (POST /appointments/walk-in)',
      50,
      10,
      async (i) => {
        const res = await fetch(`${BASE_URL}/appointments/walk-in`, {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({
            patientId: testPatientId,
            doctorId: testDoctorId,
            notes: `Load test walk-in #${i + 1}`,
          }),
        });
        if (!res.ok) {
          const text = await res.text();
          return { ok: false, status: res.status, error: text };
        }
        return { ok: true, status: 201 };
      },
    );
    allResults.push(scenario4);
  }

  // ============================================================================
  // Scenario 5: Financial Revenue Control Audit Computation
  // Aggregates unbilled services, payment mismatches, and overdue invoices
  // ============================================================================
  const scenario5 = await runBenchmark(
    'Automated Revenue Leakage Audit (POST /revenue-control/audit/run)',
    30,
    5,
    async () => {
      const res = await fetch(`${BASE_URL}/revenue-control/audit/run`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({}),
      });
      if (!res.ok) {
        const text = await res.text();
        return { ok: false, status: res.status, error: text };
      }
      return { ok: true, status: 201 };
    },
  );
  allResults.push(scenario5);

  // Print Grand Summary Table
  console.log('\n\n');
  console.log(
    '====================================================================================================',
  );
  console.log('🏆 GRAND LOAD TESTING & BENCHMARK SUMMARY REPORT');
  console.log(
    '====================================================================================================',
  );
  console.log(
    'Scenario'.padEnd(50) +
      'Total'.padEnd(8) +
      'Success'.padEnd(10) +
      'RPS'.padEnd(10) +
      'p50 (ms)'.padEnd(12) +
      'p95 (ms)'.padEnd(12) +
      'p99 (ms)'.padEnd(12),
  );
  console.log('-'.repeat(114));

  for (const r of allResults) {
    console.log(
      r.scenarioName.slice(0, 48).padEnd(50) +
        r.totalRequests.toString().padEnd(8) +
        `${r.successfulRequests} (${((r.successfulRequests / r.totalRequests) * 100).toFixed(0)}%)`.padEnd(
          10,
        ) +
        r.requestsPerSecond.toString().padEnd(10) +
        r.p50LatencyMs.toString().padEnd(12) +
        r.p95LatencyMs.toString().padEnd(12) +
        r.p99LatencyMs.toString().padEnd(12),
    );
  }
  console.log(
    '====================================================================================================\n',
  );
}

main().catch((err) => {
  console.error('Fatal load testing error:', err);
  process.exit(1);
});
