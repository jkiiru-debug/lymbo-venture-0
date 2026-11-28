export type DispatchStage = 'Processing' | 'Dispatched' | 'Delivered';

export interface MockOrderTrackingRecord {
  orderNumber: string;
  customerName: string;
  mombasaZone: string;
  trays: number;
  stage: DispatchStage;
  etaText: string;
  driverName: string;
  vehiclePlate: string;
  updatedAt: string;
  stageNotes: Record<DispatchStage, string>;
}

const INITIAL_MOCK_ORDERS: MockOrderTrackingRecord[] = [
  {
    orderNumber: 'SO-2026-003',
    customerName: 'Amina Said',
    mombasaZone: 'Mombasa Island',
    trays: 8,
    stage: 'Processing',
    etaText: 'Scheduled today · 2:00 PM – 4:00 PM',
    driverName: 'Dispatch Team A (Cold-Room)',
    vehiclePlate: 'Pending van assignment',
    updatedAt: 'Today, 09:45 AM',
    stageNotes: {
      Processing: 'Eggs candled & cushioned in 30-egg Grade A crates at Mombasa cold room.',
      Dispatched: 'Awaiting loading onto Mombasa Island afternoon route van.',
      Delivered: 'Signed delivery note upon drop-off.',
    },
  },
  {
    orderNumber: 'SO-2026-002',
    customerName: 'Fatma Hassan',
    mombasaZone: 'Nyali',
    trays: 15,
    stage: 'Dispatched',
    etaText: 'In transit · Est. arrival 11:30 AM',
    driverName: 'Peter Kamau',
    vehiclePlate: 'KDN 412B',
    updatedAt: 'Today, 10:15 AM',
    stageNotes: {
      Processing: '15 Grade A trays inspected and sealed with invoice INV-2026-002.',
      Dispatched: 'Van KDN 412B crossed Nyali Bridge along Links Road.',
      Delivered: 'Recipient signature pending upon gate arrival.',
    },
  },
  {
    orderNumber: 'SO-2026-001',
    customerName: 'Shimo La Tewa Secondary',
    mombasaZone: 'Shimo La Tewa',
    trays: 40,
    stage: 'Delivered',
    etaText: 'Delivered · Signed LPO Note #079',
    driverName: 'Hassan Omar',
    vehiclePlate: 'KTWD 903U',
    updatedAt: '07:18 AM · Drop-off Confirmed',
    stageNotes: {
      Processing: '40 institutional trays candled and batch-numbered.',
      Dispatched: 'Morning LPO dispatch departed cold room at 06:10 AM.',
      Delivered: 'Signed off by school catering bursar with zero breakage.',
    },
  },
  {
    orderNumber: 'LV-1001',
    customerName: 'Tudor Marine Lodge',
    mombasaZone: 'Tudor',
    trays: 12,
    stage: 'Processing',
    etaText: 'Packing now · Morning Tudor dispatch',
    driverName: 'Cold-Room Grading Desk',
    vehiclePlate: 'Loading Bay 2',
    updatedAt: 'Today, 08:50 AM',
    stageNotes: {
      Processing: 'Shell strength check completed; printing delivery note.',
      Dispatched: 'Queued for Tudor Creek morning route.',
      Delivered: 'Awaiting kitchen storekeeper signature.',
    },
  },
  {
    orderNumber: 'LV-1002',
    customerName: 'Bamburi Fresh Bistro',
    mombasaZone: 'Bamburi',
    trays: 20,
    stage: 'Dispatched',
    etaText: 'En route · 35 mins from Bamburi Haller Park',
    driverName: 'Peter Kamau',
    vehiclePlate: 'KDN 412B',
    updatedAt: 'Today, 10:30 AM',
    stageNotes: {
      Processing: '20 trays graded and packed in cushioned crates.',
      Dispatched: 'Currently heading north on Mombasa-Malindi Highway.',
      Delivered: 'Pending confirmation at bistro kitchen gate.',
    },
  },
  {
    orderNumber: 'LV-1003',
    customerName: 'Mtwapa Bridge Academy',
    mombasaZone: 'Mtwapa',
    trays: 30,
    stage: 'Delivered',
    etaText: 'Delivered · Confirmed by Kitchen Admin',
    driverName: 'Hassan Omar',
    vehiclePlate: 'KTWD 903U',
    updatedAt: 'Yesterday, 12:05 PM',
    stageNotes: {
      Processing: '30 Grade A trays verified and reconciled via M-Pesa Paybill.',
      Dispatched: 'Crossed Mtwapa Creek at 11:32 AM.',
      Delivered: 'All 30 trays received intact at dining hall stores.',
    },
  },
];

const runtimeOrderStore = new Map<string, MockOrderTrackingRecord>(
  INITIAL_MOCK_ORDERS.map((order) => [order.orderNumber.toUpperCase(), order])
);

export const SAMPLE_TRACKING_NUMBERS = [
  'LV-1001',
  'LV-1002',
  'LV-1003',
  'SO-2026-002',
] as const;

export function registerMockOrderTracking(record: {
  orderNumber: string;
  customerName: string;
  mombasaZone: string;
  trays: number;
}): MockOrderTrackingRecord {
  const normalized = record.orderNumber.trim().toUpperCase();
  const created: MockOrderTrackingRecord = {
    orderNumber: normalized,
    customerName: record.customerName || 'Mombasa Client',
    mombasaZone: record.mombasaZone || 'Mombasa',
    trays: Math.max(1, record.trays || 1),
    stage: 'Processing',
    etaText: 'Queued today · Same-day Mombasa cold-room dispatch',
    driverName: 'Cold-Room Grading Desk',
    vehiclePlate: 'Assigning route van',
    updatedAt: 'Just now',
    stageNotes: {
      Processing: `Order ${normalized} confirmed and queued for Grade A tray packing.`,
      Dispatched: `Next available dispatch van for ${record.mombasaZone || 'Mombasa'}.`,
      Delivered: 'Pending signed customer drop-off.',
    },
  };
  runtimeOrderStore.set(normalized, created);
  return created;
}

export async function lookupMockOrderTracking(
  orderNumberInput: string
): Promise<MockOrderTrackingRecord | null> {
  const normalized = orderNumberInput.trim().toUpperCase();
  await new Promise((resolve) => setTimeout(resolve, 140));
  if (!normalized) return null;
  return runtimeOrderStore.get(normalized) ?? null;
}
