// Seed the SQLite database with realistic demo data for the academic Maersk
// prototype. Follows PRD section 9 (simulated data) and section 11 (data model).
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

const ROUTE_TYPES = ['Suez', 'Cape of Good Hope'];

const PORTS = [
  { name: 'Shanghai', country: 'China', lat: 31.23, lng: 121.47, congestion: 0.55 },
  { name: 'Qingdao', country: 'China', lat: 36.07, lng: 120.38, congestion: 0.45 },
  { name: 'Singapore', country: 'Singapore', lat: 1.29, lng: 103.85, congestion: 0.6 },
  { name: 'Jebel Ali', country: 'UAE', lat: 25.01, lng: 55.06, congestion: 0.5 },
  { name: 'Rotterdam', country: 'Netherlands', lat: 51.92, lng: 4.48, congestion: 0.65 },
  { name: 'Hamburg', country: 'Germany', lat: 53.55, lng: 9.96, congestion: 0.5 },
  { name: 'Felixstowe', country: 'UK', lat: 51.96, lng: 1.31, congestion: 0.45 },
  { name: 'Piraeus', country: 'Greece', lat: 37.94, lng: 23.64, congestion: 0.4 },
  { name: 'Colombo', country: 'Sri Lanka', lat: 6.93, lng: 79.84, congestion: 0.35 },
  { name: 'Mombasa', country: 'Kenya', lat: -4.04, lng: 39.67, congestion: 0.5 },
];

const VESSELS = [
  { name: 'Maersk Sofia', code: 'MSOF', speed: 18.5 },
  { name: 'Maersk Kim', code: 'MKIM', speed: 19.2 },
  { name: 'Emma Maersk', code: 'EMMA', speed: 20.1 },
  { name: 'Maersk Edinburgh', code: 'MEDB', speed: 18.0 },
  { name: 'Maersk Halifax', code: 'MHAX', speed: 17.5 },
  { name: 'Maersk Gateshead', code: 'MGAT', speed: 18.8 },
];

const CONTAINER_TYPES = [
  { type: 'DRY', size: '40HC' },
  { type: 'REEFER', size: '40RF' },
  { type: 'STANDARD', size: '20' },
  { type: 'STANDARD', size: '40' },
];

// helper to generate a plausible container number (ISO 6346-like)
function containerNumber(i) {
  const letters = ['MSCU', 'MAEU', 'TCLU', 'MSSS', 'MAEU'];
  const L = letters[i % letters.length];
  const digits = String(100000 + i).slice(-6);
  // checksum (approx)
  const ck = (i * 7) % 10;
  return `${L}${digits}${ck}`;
}

async function main() {
  // Idempotent: if demo admin already exists, skip seeding entirely.
  // Prevents wiping/re-seeding data on every Railway restart.
  const existingAdmin = await prisma.user.findUnique({
    where: { email: 'admin@maersk-demo.id' },
  });
  if (existingAdmin) {
    console.log('Database already seeded. Skipping (idempotent).');
    return;
  }

  console.log('Resetting and seeding database…');

  // Clean in dependency order
  await prisma.notification.deleteMany();
  await prisma.shipmentHistory.deleteMany();
  await prisma.prediction.deleteMany();
  await prisma.shipmentEvent.deleteMany();
  await prisma.shipment.deleteMany();
  await prisma.route.deleteMany();
  await prisma.vessel.deleteMany();
  await prisma.container.deleteMany();
  await prisma.customer.deleteMany();
  await prisma.user.deleteMany();
  await prisma.port.deleteMany();

  // ---- Users ----
  const adminHash = await bcrypt.hash('admin123', 10);
  const admin = await prisma.user.create({
    data: { name: 'Rani Operasional', email: 'admin@maersk-demo.id', passwordHash: adminHash, role: 'ADMIN' },
  });

  const custHash = await bcrypt.hash('customer123', 10);
  const customers = [];
  const cNames = [
    { company: 'PT Nusantara Global', contact: 'Budi Hartono', email: 'customer1@maersk-demo.id' },
    { company: 'Angkasa Jaya Logistik', contact: 'Siti Aminah', email: 'customer2@maersk-demo.id' },
    { company: 'Sentosa Trading Co.', contact: 'Kevin Lim', email: 'customer3@maersk-demo.id' },
    { company: 'Merdeka Ekspor', contact: 'Dewi Lestari', email: 'customer4@maersk-demo.id' },
  ];
  for (const c of cNames) {
    const u = await prisma.user.create({
      data: { name: c.contact, email: c.email, passwordHash: custHash, role: 'CUSTOMER' },
    });
    const cust = await prisma.customer.create({
      data: { userId: u.id, companyName: c.company, contactName: c.contact },
    });
    customers.push(cust);
  }

  // ---- Ports ----
  const ports = {};
  for (const p of PORTS) {
    const rec = await prisma.port.create({
      data: {
        portName: p.name,
        country: p.country,
        latitude: p.lat,
        longitude: p.lng,
        congestionIndex: p.congestion,
      },
    });
    ports[p.name] = rec;
  }

  // ---- Vessels ----
  const vessels = [];
  for (const v of VESSELS) {
    const rec = await prisma.vessel.create({ data: { vesselName: v.name, vesselCode: v.code, avgSpeed: v.speed } });
    vessels.push(rec);
  }

  // ---- Routes (origin -> destination pairs, both route types) ----
  const routeCache = {};
  const addRoute = async (o, d, type) => {
    const distKm = distance(ports[o].latitude, ports[o].longitude, ports[d].latitude, ports[d].longitude);
    const baseDuration = routeTypeFactor(type) * (distKm / 800);
    const rec = await prisma.route.create({
      data: {
        originPortId: ports[o].id,
        destinationPortId: ports[d].id,
        routeType: type,
        distanceKm: distKm,
        baseDurationDays: baseDuration,
      },
    });
    routeCache[`${o}|${d}|${type}`] = rec;
    return rec;
  };

  const routeDefs = [
    ['Shanghai', 'Rotterdam'],
    ['Shanghai', 'Hamburg'],
    ['Qingdao', 'Felixstowe'],
    ['Singapore', 'Rotterdam'],
    ['Shanghai', 'Felixstowe'],
    ['Colombo', 'Hamburg'],
    ['Jebel Ali', 'Rotterdam'],
    ['Shanghai', 'Piraeus'],
  ];
  for (const [o, d] of routeDefs) {
    for (const type of ROUTE_TYPES) {
      await addRoute(o, d, type);
    }
  }

  function routeTypeFactor(type) {
    return type === 'Cape of Good Hope' ? 1.28 : 1.0;
  }

  // ---- Containers ----
  const containers = [];
  for (let i = 0; i < 80; i++) {
    const ct = CONTAINER_TYPES[i % CONTAINER_TYPES.length];
    const rec = await prisma.container.create({
      data: { containerNumber: containerNumber(i), containerType: ct.type, size: ct.size },
    });
    containers.push(rec);
  }

  // ---- Shipments ----
  const now = Date.now();
  const day = 86400000;
  const statuses = ['IN_TRANSIT', 'ON_TIME', 'AT_RISK', 'DELAYED', 'ARRIVED'];
  const shipments = [];

  for (let i = 0; i < 60; i++) {
    const routeDef = routeDefs[i % routeDefs.length];
    const type = ROUTE_TYPES[i % 3 === 0 ? 1 : 0]; // bias toward a mix
    const route = routeCache[`${routeDef[0]}|${routeDef[1]}|${type}`];
    const customer = customers[i % customers.length];
    const container = containers[i % containers.length];
    const vessel = vessels[i % vessels.length];

    const baseMinutes = route.baseDurationDays * day;
    const departureTime = new Date(now - (i % 25) * day - (i % 3) * 4 * day);
    const originalEta = new Date(departureTime.getTime() + baseMinutes);
    const progress = (i % 10) / 10;

    // Assign a status with a realistic mix
    let status = statuses[i % statuses.length];
    // ensure some ARRIVED have proper dates
    let currentEta, arrivedAt = null;
    if (status === 'ARRIVED') {
      currentEta = new Date(originalEta.getTime() + (i % 3 === 0 ? 2 * day : 0));
      arrivedAt = currentEta;
    } else {
      const driftDays = (i % 4 === 0 ? 1 : 0) + (type === 'Cape of Good Hope' && i % 2 === 0 ? 1 : 0) + (ports[routeDef[1]].congestion > 0.6 ? 0.5 : 0);
      currentEta = new Date(originalEta.getTime() + driftDays * day);
    }

    // derive display status from status + risk naive
    const bookingNumber = `MAE-${1000 + i}`;
    const shipment = await prisma.shipment.create({
      data: {
        customerId: customer.id,
        containerId: container.id,
        vesselId: vessel.id,
        routeId: route.id,
        bookingNumber,
        originPortId: ports[routeDef[0]].id,
        destinationPortId: ports[routeDef[1]].id,
        originalEta,
        currentEta,
        status,
        progress,
        avgSpeed: vessel.avgSpeed,
        routeChangedCount: type === 'Cape of Good Hope' ? 1 : 0,
        scheduleChangeCount: status === 'DELAYED' ? 1 : 0,
        departureTime,
        arrivedAt,
      },
    });
    shipments.push(shipment);

    // ---- Events timeline ----
    const eventTypes = ['VESSEL_DEPARTED', 'IN_TRANSIT', progress > 0.5 ? 'PORT_ARRIVAL' : 'IN_TRANSIT'];
    let t = departureTime.getTime();
    for (const et of eventTypes) {
      t += (i % 4 + 1) * day;
      await prisma.shipmentEvent.create({
        data: {
          shipmentId: shipment.id,
          eventType: et,
          location: et === 'VESSEL_DEPARTED' ? routeDef[0] : et === 'PORT_ARRIVAL' ? routeDef[1] : null,
          latitude: ports[routeDef[0]].latitude + (i % 10) * 0.3,
          longitude: ports[routeDef[0]].longitude + (i % 10) * 0.3,
          eventTime: new Date(t),
          description: `${et.replace(/_/g, ' ')} — sim ${shipment.bookingNumber}`,
        },
      });
    }

    // ---- Initial prediction (heuristic so UI is populated) ----
    const destCongestion = ports[routeDef[1]].congestionIndex;
    let prob = 0.2;
    if (type === 'Cape of Good Hope') prob += 0.25;
    prob += destCongestion * 0.3;
    if (status === 'DELAYED') prob += 0.3;
    if (status === 'AT_RISK') prob += 0.15;
    if (status === 'ARRIVED') prob = 0.05;
    prob = Math.min(0.97, prob);
    const riskLevel = prob < 0.3 ? 'Low' : prob < 0.7 ? 'Medium' : 'High';
    await prisma.prediction.create({
      data: {
        shipmentId: shipment.id,
        delayProbability: Math.round(prob * 100) / 100,
        riskLevel,
        predictedDelayDays: riskLevel === 'High' ? Math.round(prob * 6 * 10) / 10 : riskLevel === 'Medium' ? 1 : null,
        predictedEta: currentEta,
        modelVersion: 'seed-initial',
        factored: JSON.stringify({ features: ['route_type', 'destination_port_congestion'], importance: {} }),
      },
    });
  }

  // ---- Sample history rows ----
  const sample = shipments.find((s) => s.routeChangedCount === 1);
  if (sample) {
    await prisma.shipmentHistory.create({
      data: {
        shipmentId: sample.id,
        userId: admin.id,
        fieldChanged: 'route',
        previousValue: 'Suez',
        newValue: 'Cape of Good Hope',
        reason: 'Rerouted due to Red Sea security advisory (simulation)',
      },
    });
    await prisma.shipmentHistory.create({
      data: {
        shipmentId: sample.id,
        userId: admin.id,
        fieldChanged: 'current eta',
        previousValue: sample.originalEta.toISOString(),
        newValue: sample.currentEta.toISOString(),
        reason: 'Extended voyage via Cape of Good Hope (simulation)',
      },
    });
  }

  console.log('Seed complete.');
  console.log(`  Users: ${1 + cNames.length}`);
  console.log(`  Ports: ${PORTS.length}`);
  console.log(`  Vessels: ${vessels.length}`);
  console.log(`  Containers: ${containers.length}`);
  console.log(`  Shipments: ${shipments.length}`);
  console.log('  Accounts:');
  console.log('    Admin   admin@maersk-demo.id / admin123');
  for (const c of cNames) console.log(`    ${c.company}  ${c.email} / customer123`);
}

// haversine distance km
function distance(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());