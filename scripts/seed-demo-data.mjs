#!/usr/bin/env node
// One-off demo-data seeder for the smoke-rest-co tenant, run through the real gateway API
// (not raw SQL) so every write goes through the same validation/business logic and event
// emission a real client would trigger. Safe to re-run: it skips anything that already
// exists by name/code/plate where the backend doesn't already enforce uniqueness itself.

const API = 'http://localhost:4000/api/v1';
const TENANT_SLUG = 'smoke-rest-co';
const OWNER_EMAIL = 'smoke-rest@example.com';
const OWNER_PASSWORD = 'BusOSDemo123!';

let token;

async function call(method, path, body, authToken = token) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(authToken ? { authorization: `Bearer ${authToken}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const json = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const err = new Error(`${method} ${path} -> ${res.status}: ${json?.error?.message ?? text}`);
    err.body = json;
    throw err;
  }
  return json;
}

async function ensure(list, predicate, create, label) {
  const existing = list.find(predicate);
  if (existing) return existing;
  const created = await create();
  console.log(`  + ${label}`);
  return created;
}

async function main() {
  const login = await call('POST', '/auth/login', { identifier: OWNER_EMAIL, password: OWNER_PASSWORD, tenantSlug: TENANT_SLUG }, null);
  token = login.accessToken;
  console.log(`Logged in as ${login.user.fullName} (${TENANT_SLUG})`);

  // ---- Branches ----
  console.log('Branches...');
  const existingBranches = await call('GET', '/branches');
  const branches = [];
  for (const b of [
    { name: 'Addis Ababa HQ', code: 'HQ-ADD', city: 'Addis Ababa' },
    { name: 'Bahir Dar Depot', code: 'DEP-BDR', city: 'Bahir Dar' },
  ]) {
    branches.push(await ensure(existingBranches, (x) => x.code === b.code, () => call('POST', '/branches', b), b.name));
  }

  // ---- Stops ----
  console.log('Stops...');
  const existingStops = await call('GET', '/stops');
  const newStopDefs = [
    { name: 'Hawassa Terminal', city: 'Hawassa' },
    { name: 'Dire Dawa Terminal', city: 'Dire Dawa' },
    { name: 'Mekelle Terminal', city: 'Mekelle' },
    { name: 'Gondar Terminal', city: 'Gondar' },
  ];
  const stops = [...existingStops];
  for (const s of newStopDefs) {
    stops.push(await ensure(stops, (x) => x.name === s.name, () => call('POST', '/stops', s), s.name));
  }
  const stopByName = (name) => stops.find((s) => s.name === name);

  // ---- Routes ----
  console.log('Routes...');
  const existingRoutes = await call('GET', '/routes');
  const routeDefs = [
    { name: 'Addis - Hawassa', code: 'ADD-HAW', legs: [['Addis Bus Terminal', 0, 0], ['Hawassa Terminal', 275, 240]] },
    { name: 'Addis - Dire Dawa', code: 'ADD-DIR', legs: [['Addis Bus Terminal', 0, 0], ['Dire Dawa Terminal', 445, 420]] },
    { name: 'Addis - Mekelle', code: 'ADD-MEK', legs: [['Addis Bus Terminal', 0, 0], ['Mekelle Terminal', 780, 660]] },
    { name: 'Bahir Dar - Gondar', code: 'BDR-GON', legs: [['Bahir Dar Terminal', 0, 0], ['Gondar Terminal', 180, 150]] },
  ];
  const routes = [...existingRoutes];
  for (const r of routeDefs) {
    const created = await ensure(
      routes,
      (x) => x.code === r.code,
      () =>
        call('POST', '/routes', {
          name: r.name,
          code: r.code,
          stops: r.legs.map(([name, distanceFromOriginKm, offsetMinutes]) => ({
            stopId: stopByName(name).id,
            distanceFromOriginKm,
            offsetMinutes,
          })),
        }),
      r.name,
    );
    if (!routes.includes(created)) routes.push(created);
  }

  // ---- Vehicles ----
  console.log('Vehicles...');
  const existingVehicles = await call('GET', '/vehicles');
  const vehicles = [...existingVehicles];
  for (const v of [
    { plateNumber: 'AA-22222', rows: 11, columns: 4 },
    { plateNumber: 'AA-33333', rows: 10, columns: 4 },
    { plateNumber: 'AA-44444', rows: 8, columns: 4 },
  ]) {
    const created = await ensure(
      vehicles,
      (x) => x.plateNumber === v.plateNumber,
      async () => {
        const seatMap = await call('POST', '/seat-maps', { name: `${v.plateNumber} seat map`, rows: v.rows, columns: v.columns });
        return call('POST', '/vehicles', { plateNumber: v.plateNumber, capacity: v.rows * v.columns, seatMapId: seatMap.id });
      },
      v.plateNumber,
    );
    if (!vehicles.includes(created)) vehicles.push(created);
  }

  // ---- Crew ----
  console.log('Crew...');
  const existingCrew = await call('GET', '/crew');
  const crewDefs = [
    { fullName: 'Dawit Bekele', role: 'DRIVER', phone: '0911000001', licenseNumber: 'DL-001' },
    { fullName: 'Mulugeta Tesfaye', role: 'DRIVER', phone: '0911000002', licenseNumber: 'DL-002' },
    { fullName: 'Selamawit Haile', role: 'DRIVER', phone: '0911000003', licenseNumber: 'DL-003' },
    { fullName: 'Yared Girma', role: 'CONDUCTOR', phone: '0911000004' },
    { fullName: 'Bethlehem Assefa', role: 'CONDUCTOR', phone: '0911000005' },
    { fullName: 'Tewodros Mekonnen', role: 'CONDUCTOR', phone: '0911000006' },
  ];
  const crew = [...existingCrew];
  for (const c of crewDefs) {
    const created = await ensure(crew, (x) => x.fullName === c.fullName, () => call('POST', '/crew', c), c.fullName);
    if (!crew.includes(created)) crew.push(created);
  }
  const drivers = crew.filter((c) => c.role === 'DRIVER');
  const conductors = crew.filter((c) => c.role === 'CONDUCTOR');

  // ---- Fare rules ----
  console.log('Fare rules...');
  const existingFareRules = await call('GET', '/fare-rules');
  for (const r of routes) {
    if (existingFareRules.some((f) => f.routeId === r.id)) continue;
    await call('POST', '/fare-rules', { routeId: r.id, baseFareCents: 35000, perKmCents: 50 });
    console.log(`  + fare rule for ${r.name}`);
  }

  // ---- Promo codes ----
  console.log('Promo codes...');
  const existingPromos = await call('GET', '/promo-codes');
  for (const p of [
    { code: 'HOLIDAY15', discountBps: 1500 },
    { code: 'FLASH500', discountCents: 50000, maxRedemptions: 100 },
  ]) {
    if (existingPromos.some((x) => x.code === p.code)) continue;
    await call('POST', '/promo-codes', p);
    console.log(`  + promo ${p.code}`);
  }

  // ---- Brokers ----
  console.log('Brokers...');
  const existingBrokers = await call('GET', '/brokers');
  for (const b of [
    { name: 'Addis Travel Agents', commissionBps: 500 },
    { name: 'Horizon Tours', commissionBps: 750 },
  ]) {
    if (existingBrokers.some((x) => x.name === b.name)) continue;
    await call('POST', '/brokers', b);
    console.log(`  + broker ${b.name}`);
  }

  // ---- Trips ----
  console.log('Trips...');
  const trips = [];
  const now = Date.now();
  let i = 0;
  for (const route of routes) {
    for (let k = 0; k < 2; k++) {
      const vehicle = vehicles[i % vehicles.length];
      const departureAt = new Date(now + (i + 1) * 6 * 3600 * 1000).toISOString();
      const trip = await call('POST', '/trips', { routeId: route.id, vehicleId: vehicle.id, departureAt, basePriceCents: 40000 + i * 2000 });
      if (drivers.length && conductors.length) {
        await call('PATCH', `/trips/${trip.id}/assign-crew`, {
          driverId: drivers[i % drivers.length].id,
          conductorId: conductors[i % conductors.length].id,
        });
      }
      trips.push({ trip, route });
      i++;
    }
  }
  console.log(`  + ${trips.length} trips`);
  if (trips[0]) {
    await call('PATCH', `/trips/${trips[0].trip.id}/status`, { status: 'BOARDING' });
    console.log(`  trip ${trips[0].trip.id} marked BOARDING`);
  }

  // ---- Passenger bookings (guest), to populate manifests/occupancy ----
  console.log('Guest bookings...');
  const guestSession = await call('POST', '/auth/guest-session', { tenantSlug: TENANT_SLUG }, null);
  const guestToken = guestSession.accessToken;
  const passengers = [
    { name: 'Abebe Kebede', phone: '0922111111' },
    { name: 'Tigist Alemu', phone: '0922111112' },
    { name: 'Samuel Girma', phone: '0922111113' },
  ];
  let bookingCount = 0;
  for (const { trip, route } of trips.slice(0, 4)) {
    const fromStopId = route.stops[0].stopId;
    const toStopId = route.stops[route.stops.length - 1].stopId;
    const availability = await call('GET', `/trips/${trip.id}/availability?fromStopId=${fromStopId}&toStopId=${toStopId}`, undefined, guestToken);
    const freeSeats = availability.filter((s) => s.available).slice(0, 2);
    for (const seat of freeSeats) {
      const passenger = passengers[bookingCount % passengers.length];
      const hold = await call(
        'POST',
        `/trips/${trip.id}/seat-holds`,
        { fromStopId, toStopId, seatIds: [seat.seatId], channel: 'ONLINE', passengerName: passenger.name, passengerPhone: passenger.phone },
        guestToken,
      );
      await call('POST', `/bookings/${hold.id}/confirm`, { passengerName: passenger.name, passengerPhone: passenger.phone, paymentMethod: 'CASH' }, guestToken);
      bookingCount++;
    }
  }
  console.log(`  + ${bookingCount} bookings`);

  // ---- Finance ----
  console.log('Finance...');
  const existingSessions = await call('GET', '/cashier-sessions');
  if (branches[0] && !existingSessions.some((s) => s.status === 'OPEN')) {
    await call('POST', '/cashier-sessions/open', { branchId: branches[0].id, openingFloatCents: 500000 });
    console.log('  + cashier session opened');
  }

  // ---- Platform billing ----
  console.log('Billing...');
  const existingInvoices = await call('GET', '/billing/invoices');
  if (existingInvoices.length === 0) {
    await call('POST', '/billing/invoices', {
      periodStart: new Date(now - 30 * 86400000).toISOString(),
      periodEnd: new Date(now).toISOString(),
      amountCents: 1250000,
    });
    console.log('  + tenant invoice');
  }

  // ---- Parcels ----
  console.log('Parcels...');
  const existingParcels = await call('GET', '/parcels');
  if (existingParcels.length === 0 && trips[0]) {
    const { trip, route } = trips[0];
    await call('POST', '/parcels', {
      tripId: trip.id,
      senderName: 'Kebede Store',
      senderPhone: '0933111111',
      receiverName: 'Almaz Traders',
      receiverPhone: '0933111112',
      fromStopId: route.stops[0].stopId,
      toStopId: route.stops[route.stops.length - 1].stopId,
      weightKg: 12.5,
    });
    console.log('  + parcel booked');
  }

  // ---- Support tickets ----
  console.log('Support tickets...');
  const existingTickets = await call('GET', '/tickets');
  for (const t of [
    { subject: 'Seat not reclining', description: 'Seat 14 on AA-22222 does not recline', category: 'VEHICLE', priority: 'LOW' },
    { subject: 'Driver was late', description: 'Trip departed 40 minutes late', category: 'BOOKING', priority: 'MEDIUM' },
  ]) {
    if (existingTickets.some((x) => x.subject === t.subject)) continue;
    await call('POST', '/tickets', t);
    console.log(`  + ticket "${t.subject}"`);
  }

  // ---- KYC subjects ----
  console.log('KYC subjects...');
  const existingSubjects = await call('GET', '/subjects');
  for (const c of crew.slice(0, 3)) {
    if (existingSubjects.some((x) => x.subjectRefId === c.id)) continue;
    await call('POST', '/subjects', { subjectType: 'CREW', subjectRefId: c.id, displayName: c.fullName });
    console.log(`  + KYC subject for ${c.fullName}`);
  }

  console.log('\nSeeding complete.');
}

main().catch((err) => {
  console.error('\nSeeding failed:', err.message);
  if (err.body) console.error(JSON.stringify(err.body, null, 2));
  process.exit(1);
});
