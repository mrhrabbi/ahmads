import type { Timestamp } from 'firebase/firestore';

export type Language = 'en' | 'ms';

export type AppView =
  | 'dashboard'
  | 'stock-in'
  | 'stock-out'
  | 'inventory'
  | 'outlets'
  | 'reports'
  | 'team';

export type AppModuleId =
  | 'stock-now'
  | 'outlet-order'
  | 'order-receive'
  | 'warehouse-pick'
  | 'lalamove-dispatch'
  | 'archive'
  | 'records'
  | 'live-team'
  | 'users'
  | 'outlets-manage';

export const STAFF_ASSIGNABLE_MODULES: AppModuleId[] = [
  'outlet-order',
  'order-receive',
  'warehouse-pick',
  'lalamove-dispatch',
  'stock-now',
  'archive',
  'records',
  'live-team',
];

export const ALL_APP_MODULES: AppModuleId[] = [
  ...STAFF_ASSIGNABLE_MODULES,
  'users',
  'outlets-manage',
];

export type RolePresetKey =
  | 'outlet_manager'
  | 'order_receiver'
  | 'warehouse_worker'
  | 'lalamove_coordinator'
  | 'stock_controller'
  | 'custom';

export interface RolePresetDef {
  key: RolePresetKey;
  labelEn: string;
  labelMs: string;
  designation: string;
  teamRole: TeamRole;
  defaultModules: AppModuleId[];
  defaultCanEditStock: boolean;
  requiresOutlet: boolean;
}

export const ROLE_PRESETS: RolePresetDef[] = [
  {
    key: 'outlet_manager',
    labelEn: 'Outlet Manager',
    labelMs: 'Pengurus Outlet',
    designation: 'Outlet Manager',
    teamRole: 'manager',
    defaultModules: ['outlet-order'],
    defaultCanEditStock: false,
    requiresOutlet: true,
  },
  {
    key: 'order_receiver',
    labelEn: 'Order Receiver',
    labelMs: 'Penerima Pesanan',
    designation: 'Order Receiver',
    teamRole: 'operator',
    defaultModules: ['order-receive', 'stock-now', 'archive'],
    defaultCanEditStock: false,
    requiresOutlet: false,
  },
  {
    key: 'warehouse_worker',
    labelEn: 'Warehouse Worker',
    labelMs: 'Pekerja Gudang',
    designation: 'Warehouse Worker',
    teamRole: 'operator',
    defaultModules: ['warehouse-pick', 'lalamove-dispatch', 'stock-now'],
    defaultCanEditStock: false,
    requiresOutlet: false,
  },
  {
    key: 'lalamove_coordinator',
    labelEn: 'Lalamove Coordinator',
    labelMs: 'Penyelaras Lalamove',
    designation: 'Lalamove Coordinator',
    teamRole: 'operator',
    defaultModules: ['lalamove-dispatch', 'archive'],
    defaultCanEditStock: false,
    requiresOutlet: false,
  },
  {
    key: 'stock_controller',
    labelEn: 'Stock Controller',
    labelMs: 'Pengawal Stok',
    designation: 'Stock Controller',
    teamRole: 'manager',
    defaultModules: ['stock-now', 'records', 'archive'],
    defaultCanEditStock: true,
    requiresOutlet: false,
  },
  {
    key: 'custom',
    labelEn: 'Custom Role',
    labelMs: 'Peranan Tersuai',
    designation: 'Warehouse Staff',
    teamRole: 'operator',
    defaultModules: ['stock-now'],
    defaultCanEditStock: false,
    requiresOutlet: false,
  },
];

export function resolveUserModules(params: {
  isSuperAdmin: boolean;
  assignedModules?: string[];
  designation?: string;
  assignedOutletId?: string;
}): AppModuleId[] {
  if (params.isSuperAdmin) {
    return ALL_APP_MODULES;
  }
  const validSet = new Set<string>(STAFF_ASSIGNABLE_MODULES);
  if (Array.isArray(params.assignedModules)) {
    const cleaned = params.assignedModules.filter((m): m is AppModuleId => validSet.has(m));
    if (cleaned.length > 0) {
      return Array.from(new Set(cleaned));
    }
  }
  const desig = (params.designation || '').toLowerCase();
  if (desig.includes('outlet') || Boolean(params.assignedOutletId)) {
    return ['outlet-order'];
  }
  if (desig.includes('receiver')) {
    return ['order-receive', 'stock-now', 'archive'];
  }
  if (desig.includes('lalamove')) {
    return ['lalamove-dispatch', 'archive'];
  }
  if (desig.includes('warehouse') || desig.includes('picker')) {
    return ['warehouse-pick', 'lalamove-dispatch', 'stock-now'];
  }
  return ['stock-now'];
}

export type TeamRole = 'admin' | 'manager' | 'operator';
export type SlotId = string;

export const TEAM_SLOTS: SlotId[] = ['slot_1', 'slot_2', 'slot_3', 'slot_4', 'slot_5'];
export const ADMIN_EMAIL = 'mrhrabby24@gmail.com';
export const STAFF_AUTH_DOMAIN = 'ahmads.warehouse';

export function resolveLoginEmail(rawUserIdOrEmail: string): string {
  const clean = rawUserIdOrEmail.trim().toLowerCase();
  if (!clean) return '';
  if (clean.includes('@')) return clean;
  const idPart = clean.replace(/[^a-z0-9._-]/g, '');
  if (idPart.length < 2) return '';
  return `${idPart}@${STAFF_AUTH_DOMAIN}`;
}

export function formatDisplayLoginId(email: string): string {
  const lower = (email || '').trim().toLowerCase();
  const suffix = `@${STAFF_AUTH_DOMAIN}`;
  return lower.endsWith(suffix) ? lower.slice(0, -suffix.length) : lower;
}

// Synchronized verbatim with firebase-blueprint.json & firestore.rules
export const BLUEPRINT_LIMITS = {
  idPattern: /^[a-zA-Z0-9_-]+$/,
  codePattern: /^[A-Z0-9_-]+$/,
  emailPattern: /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/,
  dateKeyPattern: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  maxTeamSize: 25,
  categoryNameMax: 60,
  categoryCodeMax: 16,
  categoryDescMax: 200,
  outletNameMax: 80,
  outletCodeMax: 16,
  outletLocationMax: 120,
  outletContactMax: 80,
  productSkuMax: 32,
  productNameMax: 100,
  productUnitMax: 20,
  txRefMax: 40,
  txNoteMax: 250,
  userNameMax: 80,
  userCodeMax: 32,
  emailMax: 120,
  orderNoMax: 32,
  photoURLMax: 65000,
  proofImageMax: 220000,
  designationMax: 60,
  lalamoveMax: 120,
  chatTextMax: 1000,
} as const;

export type OrderStatus =
  | 'pending_review'
  | 'received'
  | 'picking'
  | 'ready_for_move'
  | 'out_for_delivery'
  | 'delivered';

export const PRESENCE_ONLINE_WINDOW_MS = 75_000;

export function isPresenceOnline(
  presence: UserPresence | undefined | null,
  nowMs: number = Date.now(),
): boolean {
  if (!presence || !presence.online) return false;
  const lastSeenMs = presence.lastSeenAt?.toMillis?.();
  if (!lastSeenMs) return true; // Optimistic local pending serverTimestamp
  return nowMs - lastSeenMs <= PRESENCE_ONLINE_WINDOW_MS;
}

export function makeConversationKey(emailA: string, emailB: string): string {
  const a = emailA.trim().toLowerCase();
  const b = emailB.trim().toLowerCase();
  if (!a || !b || a === 'all' || b === 'all') return 'team_all';
  return [a, b].sort().join('__').slice(0, 180);
}

export interface TeamMember {
  slotId: SlotId;
  userCode?: string;
  email: string;
  name: string;
  role: TeamRole;
  designation?: string;
  canEditStock?: boolean;
  assignedOutletId?: string;
  assignedOutletName?: string;
  assignedModules?: AppModuleId[];
  active: boolean;
  uid?: string;
  photoURL?: string;
  allowedEmails: string[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  role: TeamRole;
  designation?: string;
  canEditStock?: boolean;
  assignedOutletId?: string;
  assignedOutletName?: string;
  assignedModules?: AppModuleId[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface UserPresence {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  designation?: string;
  role: TeamRole;
  online: boolean;
  activeOutletId: string;
  activeOutletName: string;
  activeTaskLabel: string;
  allowedEmails: string[];
  lastSeenAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ChatMessage {
  id: string;
  conversationKey: string;
  senderUid: string;
  senderEmail: string;
  senderName: string;
  senderPhotoURL?: string;
  recipientEmail: string;
  recipientName: string;
  text: string;
  participants: string[];
  allowedEmails: string[];
  createdAt?: Timestamp;
}

export interface Category {
  id: string;
  name: string;
  code: string;
  description: string;
  allowedEmails: string[];
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Outlet {
  id: string;
  name: string;
  code: string;
  location: string;
  contactPerson: string;
  active: boolean;
  allowedEmails: string[];
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  categoryId: string;
  categoryName: string;
  unit: string;
  currentStock: number;
  minStockThreshold: number;
  unitCost: number;
  allowedEmails: string[];
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type TransactionType = 'IN' | 'OUT';

export interface StockTransaction {
  id: string;
  type: TransactionType;
  productId: string;
  productName: string;
  sku: string;
  categoryId: string;
  categoryName: string;
  unit: string;
  quantity: number;
  previousStock: number;
  newStock: number;
  outletId: string;
  outletName: string;
  referenceNo: string;
  note: string;
  dateKey: string;
  performedByUid: string;
  performedByName: string;
  performedByEmail: string;
  allowedEmails: string[];
  createdAt?: Timestamp;
}

export interface OutletDispatchItem {
  id: string;
  outletId: string;
  outletName: string;
  productId: string;
  productName: string;
  unit: string;
  defaultQty: number;
  allowedEmails: string[];
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface DeliveryOrder {
  id: string;
  orderNo: string;
  outletId: string;
  outletName: string;
  dateKey: string;
  note: string;
  totalQty: number;
  itemCount: number;
  status?: OrderStatus;
  stockDeducted?: boolean;
  receivedByUid?: string;
  receivedByName?: string;
  finalizedByUid?: string;
  finalizedByName?: string;
  pickerUid?: string;
  pickerName?: string;
  pickerEmail?: string;
  pickedCount?: number;
  lalamoveDriver?: string;
  lalamoveBookedBy?: string;
  dispatchedByName?: string;
  deliveryProofUrl?: string;
  deliveredByUid?: string;
  deliveredByName?: string;
  deliveredDateKey?: string;
  assignedUid: string;
  assignedName: string;
  assignedEmail: string;
  createdByUid: string;
  createdByName: string;
  createdByEmail: string;
  updatedByUid: string;
  updatedByName: string;
  updatedByEmail: string;
  allowedEmails: string[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface DeliveryOrderItem {
  id: string;
  orderId: string;
  outletId: string;
  productId: string;
  sku: string;
  productName: string;
  categoryId: string;
  categoryName: string;
  unit: string;
  quantity: number;
  isAddOn: boolean;
  picked?: boolean;
  pickedByName?: string;
  addedByUid: string;
  addedByName: string;
  updatedByUid: string;
  updatedByName: string;
  allowedEmails: string[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}
