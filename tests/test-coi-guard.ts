import { checkConflictOfInterest, validateReviewerAssignments } from '@/lib/rbac/coiGuard';

async function testCoiGuard() {
  console.log('🛡️ Memulai Pengujian Conflict of Interest (COI) Guard...\n');

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string) {
    if (condition) {
      console.log(`✅ [PASS] ${testName}`);
      passed++;
    } else {
      console.error(`❌ [FAIL] ${testName}`);
      failed++;
    }
  }

  // Uji validasi input kosong/default deny
  const emptyCheck = await checkConflictOfInterest('', '');
  assert(emptyCheck.hasConflict === true, 'COI Guard menolak masukan kosong (Default Deny)');

  // Uji validasi jumlah pereviu wajib tepat 3 orang
  const lessThanThree = await validateReviewerAssignments(
    'dummy-prop-id',
    [{ reviewerId: 'rev-uuid-1', reviewerSlot: 1 }],
    'actor-kapus'
  );
  assert(
    !lessThanThree.isValid && lessThanThree.errors.some((e) => e.includes('tepat 3')),
    'Penunjukan kurang dari 3 pereviu ditolak sesuai SOP 28/PS/09/2026'
  );

  // Uji validasi reviewer assignments (slot range 1-3 & duplikasi)
  const invalidSlotTest = await validateReviewerAssignments(
    'dummy-prop-id',
    [
      { reviewerId: 'rev-uuid-1', reviewerSlot: 1 },
      { reviewerId: 'rev-uuid-2', reviewerSlot: 2 },
      { reviewerId: 'rev-uuid-3', reviewerSlot: 4 }, // slot 4 > 3
    ],
    'actor-kapus'
  );
  assert(
    !invalidSlotTest.isValid && invalidSlotTest.errors.some((e) => e.toLowerCase().includes('slot')),
    'Slot > 3 ditolak'
  );

  const duplicateSlotTest = await validateReviewerAssignments(
    'dummy-prop-id',
    [
      { reviewerId: 'rev-uuid-1', reviewerSlot: 1 },
      { reviewerId: 'rev-uuid-2', reviewerSlot: 1 }, // duplikat slot 1
      { reviewerId: 'rev-uuid-3', reviewerSlot: 3 },
    ],
    'actor-kapus'
  );
  assert(
    !duplicateSlotTest.isValid && duplicateSlotTest.errors.some((e) => e.includes('terduplikasi')),
    'Duplikasi slot pereviu ditolak'
  );

  const duplicateReviewerTest = await validateReviewerAssignments(
    'dummy-prop-id',
    [
      { reviewerId: 'rev-uuid-same', reviewerSlot: 1 },
      { reviewerId: 'rev-uuid-same', reviewerSlot: 2 }, // pereviu sama di dua slot
      { reviewerId: 'rev-uuid-3', reviewerSlot: 3 },
    ],
    'actor-kapus'
  );
  assert(
    !duplicateReviewerTest.isValid &&
      duplicateReviewerTest.errors.some((e) => e.includes('lebih dari satu slot')),
    'Pereviu yang sama pada multiple slot ditolak'
  );

  console.log(`\n========================================`);
  console.log(`Hasil Pengujian COI Guard: ${passed} Passed, ${failed} Failed`);
  console.log(`========================================`);

  if (failed > 0) {
    process.exit(1);
  }
}

testCoiGuard().catch(console.error);
