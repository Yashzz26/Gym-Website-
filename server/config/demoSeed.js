/**
 * config/demoSeed.js — Pre-seeded realistic portfolio gym data for dev/staging memory store
 *
 * Populates sample members, pending staff, active & expiring memberships, 7-day
 * Cash/UPI/Razorpay payments, attendance check-ins, workout & diet plans, and
 * gym settings so every dashboard, chart, and table renders complete data on load.
 */

function getIstDateOffset(daysAgo = 0) {
  const now = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);
  } catch {
    return now.toISOString().split('T')[0];
  }
}

export function seedDemoPortfolioData(getStore) {
  const usersStore = getStore('users');
  const nowIso = new Date().toISOString();

  // Additional realistic portfolio members, pending staff, and inactive member
  const extraUsers = [
    {
      uid: 'pending-staff-demo-1',
      email: 'vikram.coach@ironcore.test',
      displayName: 'Vikram Nair',
      role: 'trainer',
      approvalStatus: 'pending',
      phone: '+91 98111 22334',
      createdAt: new Date(Date.now() - 2 * 86400000).toISOString(),
      updatedAt: nowIso,
    },
    {
      uid: 'member-1-uid',
      email: 'member1@gmail.com',
      displayName: 'Aarav Sharma',
      role: 'member',
      approvalStatus: 'active',
      phone: '+91 98000 00011',
      activeMembershipId: 'demo-mem-1',
      membershipStatus: 'active',
      streakDays: 5,
      lastCheckInDate: getIstDateOffset(0),
      fitnessGoal: 'Lean Muscle & Strength',
      currentWeightKg: 74.5,
      targetWeightKg: 78,
      createdAt: new Date(Date.now() - 35 * 86400000).toISOString(),
      updatedAt: nowIso,
    },
    {
      uid: 'member-2-uid',
      email: 'member2@gmail.com',
      displayName: 'Priya Patel',
      role: 'member',
      approvalStatus: 'active',
      phone: '+91 98000 00012',
      activeMembershipId: 'demo-mem-2',
      membershipStatus: 'active',
      streakDays: 3,
      lastCheckInDate: getIstDateOffset(0),
      fitnessGoal: 'Fat Loss & Conditioning',
      currentWeightKg: 62,
      targetWeightKg: 57,
      createdAt: new Date(Date.now() - 28 * 86400000).toISOString(),
      updatedAt: nowIso,
    },
    {
      uid: 'member-3-uid',
      email: 'member3@gmail.com',
      displayName: 'Rohan Verma',
      role: 'member',
      approvalStatus: 'active',
      phone: '+91 98000 00013',
      activeMembershipId: 'demo-mem-3',
      membershipStatus: 'active',
      streakDays: 0,
      lastCheckInDate: getIstDateOffset(12),
      fitnessGoal: 'General Fitness',
      currentWeightKg: 81,
      targetWeightKg: 75,
      createdAt: new Date(Date.now() - 45 * 86400000).toISOString(),
      updatedAt: nowIso,
    },
  ];

  for (const u of extraUsers) {
    const existing = usersStore.get(u.uid) || {};
    usersStore.set(u.uid, { ...existing, ...u });
  }

  // Active & expiring-soon memberships
  const membershipsStore = getStore('memberships');
  if (membershipsStore.size === 0) {
    const dayMs = 86400000;
    membershipsStore.set('demo-mem-1', {
      membershipId: 'demo-mem-1',
      userId: 'member-1-uid',
      memberName: 'Aarav Sharma',
      memberEmail: 'member1@gmail.com',
      planId: 'plan-3-months',
      planName: '3 Months Pro',
      priceInPaise: 399900,
      status: 'active',
      startDate: new Date(Date.now() - 25 * dayMs).toISOString(),
      endDate: new Date(Date.now() + 65 * dayMs).toISOString(),
      createdAt: new Date(Date.now() - 25 * dayMs).toISOString(),
      updatedAt: nowIso,
    });
    membershipsStore.set('demo-mem-2', {
      membershipId: 'demo-mem-2',
      userId: 'member-2-uid',
      memberName: 'Priya Patel',
      memberEmail: 'member2@gmail.com',
      planId: 'plan-1-month',
      planName: '1 Month Starter',
      priceInPaise: 149900,
      status: 'active',
      startDate: new Date(Date.now() - 27 * dayMs).toISOString(),
      endDate: new Date(Date.now() + 3 * dayMs).toISOString(),
      createdAt: new Date(Date.now() - 27 * dayMs).toISOString(),
      updatedAt: nowIso,
    });
    membershipsStore.set('demo-mem-3', {
      membershipId: 'demo-mem-3',
      userId: 'member-3-uid',
      memberName: 'Rohan Verma',
      memberEmail: 'member3@gmail.com',
      planId: 'plan-6-months',
      planName: '6 Months Power',
      priceInPaise: 699900,
      status: 'active',
      startDate: new Date(Date.now() - 40 * dayMs).toISOString(),
      endDate: new Date(Date.now() + 140 * dayMs).toISOString(),
      createdAt: new Date(Date.now() - 40 * dayMs).toISOString(),
      updatedAt: nowIso,
    });
  }

  // 7-day rolling revenue payments (Cash, UPI, Razorpay Online)
  const paymentsStore = getStore('payments');
  if (paymentsStore.size === 0) {
    const samplePayments = [
      { id: 'demo-pay-0', daysAgo: 0, uid: 'member-1-uid', name: 'Aarav Sharma', plan: '3 Months Pro', amount: 399900, method: 'razorpay' },
      { id: 'demo-pay-1', daysAgo: 0, uid: 'member-2-uid', name: 'Priya Patel', plan: '1 Month Starter', amount: 149900, method: 'upi' },
      { id: 'demo-pay-2', daysAgo: 1, uid: 'member-3-uid', name: 'Rohan Verma', plan: '6 Months Power', amount: 699900, method: 'cash' },
      { id: 'demo-pay-3', daysAgo: 2, uid: 'member-4-uid', name: 'Member 4', plan: '1 Month Starter', amount: 149900, method: 'upi' },
      { id: 'demo-pay-4', daysAgo: 3, uid: 'member-1-uid', name: 'Aarav Sharma', plan: '3 Months Pro', amount: 399900, method: 'razorpay' },
      { id: 'demo-pay-5', daysAgo: 5, uid: 'member-2-uid', name: 'Priya Patel', plan: '1 Month Starter', amount: 149900, method: 'cash' },
    ];

    for (const p of samplePayments) {
      const dateStr = getIstDateOffset(p.daysAgo);
      const ts = new Date(`${dateStr}T09:30:00.000Z`).toISOString();
      paymentsStore.set(p.id, {
        paymentId: p.id,
        userId: p.uid,
        memberName: p.name,
        planName: p.plan,
        amountInPaise: p.amount,
        currency: 'INR',
        method: p.method,
        paymentMethod: p.method,
        status: 'paid',
        receiptNumber: `RCPT-${p.id.toUpperCase()}`,
        recordedBy: p.method === 'razorpay' ? 'online-checkout' : 'reception-test-uid',
        date: dateStr,
        paidAt: ts,
        createdAt: ts,
      });
    }
  }

  // 7-day rolling attendance check-ins (morning & evening)
  const attendanceStore = getStore('attendance');
  if (attendanceStore.size === 0) {
    const sampleCheckIns = [
      { id: 'demo-att-1', daysAgo: 0, uid: 'member-1-uid', name: 'Aarav Sharma', email: 'member1@gmail.com', session: 'morning', streak: 5, time: '07:15:00' },
      { id: 'demo-att-2', daysAgo: 0, uid: 'member-2-uid', name: 'Priya Patel', email: 'member2@gmail.com', session: 'evening', streak: 3, time: '18:10:00' },
      { id: 'demo-att-3', daysAgo: 1, uid: 'member-1-uid', name: 'Aarav Sharma', email: 'member1@gmail.com', session: 'morning', streak: 4, time: '07:20:00' },
      { id: 'demo-att-4', daysAgo: 2, uid: 'member-1-uid', name: 'Aarav Sharma', email: 'member1@gmail.com', session: 'morning', streak: 3, time: '07:10:00' },
      { id: 'demo-att-5', daysAgo: 3, uid: 'member-2-uid', name: 'Priya Patel', email: 'member2@gmail.com', session: 'evening', streak: 2, time: '18:25:00' },
      { id: 'demo-att-6', daysAgo: 4, uid: 'member-1-uid', name: 'Aarav Sharma', email: 'member1@gmail.com', session: 'morning', streak: 2, time: '07:05:00' },
      { id: 'demo-att-7', daysAgo: 5, uid: 'member-1-uid', name: 'Aarav Sharma', email: 'member1@gmail.com', session: 'morning', streak: 1, time: '07:30:00' },
    ];

    for (const a of sampleCheckIns) {
      const dateStr = getIstDateOffset(a.daysAgo);
      const ts = `${dateStr}T${a.time}.000Z`;
      attendanceStore.set(a.id, {
        attendanceId: a.id,
        userId: a.uid,
        memberName: a.name,
        memberEmail: a.email,
        date: dateStr,
        session: a.session,
        streakDays: a.streak,
        method: 'qr',
        checkInTime: ts,
        createdAt: ts,
      });
    }
  }

  // Trainer assignments, workout plan, and diet plan
  const assignmentsStore = getStore('trainerAssignments');
  if (assignmentsStore.size === 0) {
    assignmentsStore.set('demo-assign-1', {
      assignmentId: 'demo-assign-1',
      trainerId: 'trainer-test-uid',
      memberId: 'member-1-uid',
      fitnessGoal: 'Lean Muscle & Strength',
      status: 'active',
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    assignmentsStore.set('demo-assign-2', {
      assignmentId: 'demo-assign-2',
      trainerId: 'trainer-test-uid',
      memberId: 'member-2-uid',
      fitnessGoal: 'Fat Loss & Conditioning',
      status: 'active',
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  }

  const workoutsStore = getStore('workoutPlans');
  if (workoutsStore.size === 0) {
    workoutsStore.set('demo-workout-1', {
      planId: 'demo-workout-1',
      memberId: 'member-1-uid',
      trainerId: 'trainer-test-uid',
      weekDay: 'mon',
      title: 'Upper Body Push & Core',
      notes: 'Control eccentric tempo (2s) on compound lifts.',
      exercises: [
        { name: 'Barbell Bench Press', sets: 4, reps: '8-10', weightKg: 65, restSeconds: 90 },
        { name: 'Incline Dumbbell Press', sets: 3, reps: '10-12', weightKg: 24, restSeconds: 75 },
        { name: 'Overhead Shoulder Press', sets: 3, reps: '10', weightKg: 40, restSeconds: 75 },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  }

  const dietStore = getStore('dietPlans');
  if (dietStore.size === 0) {
    dietStore.set('demo-diet-1', {
      planId: 'demo-diet-1',
      memberId: 'member-1-uid',
      trainerId: 'trainer-test-uid',
      title: 'High-Protein Lean Recomposition',
      targetCalories: 2450,
      macros: { protein: 170, carbs: 265, fat: 72, fiber: 34 },
      waterIntakeLiters: 4,
      meals: [
        {
          name: 'Breakfast',
          time: '08:00 AM',
          targetCalories: 580,
          items: [
            { name: 'Rolled Oats & Whey Isolate', quantity: '80g oats + 1 scoop', calories: 420 },
            { name: 'Almonds & Chia', quantity: '15g', calories: 160 },
          ],
        },
        {
          name: 'Post-Workout Lunch',
          time: '01:30 PM',
          targetCalories: 780,
          items: [
            { name: 'Grilled Chicken Breast / Paneer', quantity: '200g', calories: 410 },
            { name: 'Steamed Rice & Mixed Greens', quantity: '220g', calories: 370 },
          ],
        },
      ],
      isActive: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  }

  // Gym settings
  const settingsStore = getStore('gymSettings');
  if (!settingsStore.has('fitmax-main')) {
    settingsStore.set('fitmax-main', {
      gymName: 'IRONCORE Performance Club',
      tagline: 'Strength, Conditioning & Member Operations',
      timezone: 'Asia/Kolkata',
      morningSessionStart: '06:00',
      morningSessionEnd: '12:00',
      eveningSessionStart: '16:00',
      eveningSessionEnd: '22:00',
      qrTokenExpirySeconds: 300,
      updatedAt: nowIso,
    });
  }
}
