import type { Timestamp } from 'firebase/firestore';

export type Language = 'en' | 'bn';

export type AppView =
  | 'dashboard'
  | 'stock-in'
  | 'stock-out'
  | 'inventory'
  | 'outlets'
  | 'reports'
  | 'team';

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
