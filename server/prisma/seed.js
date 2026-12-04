import { PrismaClient, Role, VehicleStatus, OrderStatus } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  const force = process.argv.includes('--force');
  const existingUsersCount = await prisma.user.count();

  if (existingUsersCount > 0 && !force) {
    console.log('Database already contains users. Skipping seed.');
    return;
  }

  console.log('Starting database seeding...');

  await prisma.routePoint.deleteMany();
  await prisma.route.deleteMany();
  await prisma.order.deleteMany();
  await prisma.vehicle.deleteMany();
  await prisma.user.deleteMany();

  const passwordHash = await bcrypt.hash('password123', 12);

  const admin = await prisma.user.create({
    data: {
      email: 'admin@logistics.by',
      passwordHash,
      fullName: 'Alexander Mikhalkov',
      role: Role.ADMIN,
      phone: '+375291000001',
    },
  });

  const dispatcher = await prisma.user.create({
    data: {
      email: 'dispatcher@logistics.by',
      passwordHash,
      fullName: 'Elena Smirnova',
      role: Role.DISPATCHER,
      phone: '+375292000002',
    },
  });

  const driver1 = await prisma.user.create({
    data: {
      email: 'driver@logistics.by',
      passwordHash,
      fullName: 'Ivan Ivanov',
      role: Role.DRIVER,
      phone: '+375293000003',
    },
  });

  const driver2 = await prisma.user.create({
    data: {
      email: 'driver2@logistics.by',
      passwordHash,
      fullName: 'Dmitry Kovalev',
      role: Role.DRIVER,
      phone: '+375294000004',
    },
  });

  const vehicle1 = await prisma.vehicle.create({
    data: {
      brand: 'Mercedes-Benz Sprinter',
      licensePlate: '1234-AX-7',
      capacityKg: 1500.0,
      volumeM3: 12.0,
      status: VehicleStatus.AVAILABLE,
      currentDriverId: driver1.id,
    },
  });

  const vehicle2 = await prisma.vehicle.create({
    data: {
      brand: 'Ford Transit',
      licensePlate: '5678-BX-7',
      capacityKg: 1200.0,
      volumeM3: 9.5,
      status: VehicleStatus.AVAILABLE,
      currentDriverId: driver2.id,
    },
  });

  const vehicle3 = await prisma.vehicle.create({
    data: {
      brand: 'Volkswagen Crafter',
      licensePlate: '9012-CX-7',
      capacityKg: 2000.0,
      volumeM3: 15.0,
      status: VehicleStatus.AVAILABLE,
      currentDriverId: null,
    },
  });

  const todayDate = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`);

  const ordersData = [
    {
      customerName: 'TechnoSphera LLC',
      customerPhone: '+375291110011',
      customerEmail: 'orders@technosphera.by',
      deliveryAddress: 'Minsk, Nezavisimosti Ave 4',
      latitude: 53.8961,
      longitude: 27.5503,
      weightKg: 150.0,
      volumeM3: 1.2,
      deliveryDate: todayDate,
      timeWindowStart: '09:00',
      timeWindowEnd: '12:00',
      status: OrderStatus.PENDING,
    },
    {
      customerName: 'Smirnov Retail',
      customerPhone: '+375292220022',
      customerEmail: 'retail@smirnov.by',
      deliveryAddress: 'Minsk, Nemiga St 5',
      latitude: 53.9031,
      longitude: 27.5518,
      weightKg: 280.0,
      volumeM3: 1.8,
      deliveryDate: todayDate,
      timeWindowStart: '09:00',
      timeWindowEnd: '13:00',
      status: OrderStatus.PENDING,
    },
    {
      customerName: 'Electronics Store',
      customerPhone: '+375293330033',
      customerEmail: 'sales@electronics.by',
      deliveryAddress: 'Minsk, Pritytskogo St 29',
      latitude: 53.9082,
      longitude: 27.4872,
      weightKg: 420.0,
      volumeM3: 2.5,
      deliveryDate: todayDate,
      timeWindowStart: '10:00',
      timeWindowEnd: '14:00',
      status: OrderStatus.PENDING,
    },
    {
      customerName: 'Vostok Logistics Hub',
      customerPhone: '+375294440044',
      customerEmail: 'dispatch@vostokhub.by',
      deliveryAddress: 'Minsk, Mayakovskogo St 15',
      latitude: 53.8765,
      longitude: 27.5684,
      weightKg: 210.0,
      volumeM3: 1.4,
      deliveryDate: todayDate,
      timeWindowStart: '10:00',
      timeWindowEnd: '15:00',
      status: OrderStatus.PENDING,
    },
    {
      customerName: 'Green Market Central',
      customerPhone: '+375295550055',
      customerEmail: 'info@greenmarket.by',
      deliveryAddress: 'Minsk, Kozlova St 8',
      latitude: 53.9075,
      longitude: 27.5892,
      weightKg: 310.0,
      volumeM3: 2.0,
      deliveryDate: todayDate,
      timeWindowStart: '09:30',
      timeWindowEnd: '16:00',
      status: OrderStatus.PENDING,
    },
    {
      customerName: 'Prime Cargo Point',
      customerPhone: '+375296660066',
      customerEmail: 'cargo@primepoint.by',
      deliveryAddress: 'Minsk, Dzerzhinskogo Ave 57',
      latitude: 53.8721,
      longitude: 27.4984,
      weightKg: 190.0,
      volumeM3: 1.1,
      deliveryDate: todayDate,
      timeWindowStart: '11:00',
      timeWindowEnd: '18:00',
      status: OrderStatus.PENDING,
    },
  ];

  await prisma.order.createMany({
    data: ordersData,
  });

  console.log('Database seeded successfully:');
  console.log(` * Admin: ${admin.email} / password123`);
  console.log(` * Dispatcher: ${dispatcher.email} / password123`);
  console.log(` * Driver 1: ${driver1.email} / password123 (${vehicle1.brand})`);
  console.log(` * Driver 2: ${driver2.email} / password123 (${vehicle2.brand})`);
  console.log(` * Unassigned vehicle: ${vehicle3.brand}`);
  console.log(` * Orders created: ${ordersData.length}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
  