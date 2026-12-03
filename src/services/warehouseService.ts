import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType, provisionStaffCredential } from '../firebase';
import {
  ADMIN_EMAIL,
  ALL_APP_MODULES,
  BLUEPRINT_LIMITS,
  makeConversationKey,
  resolveLoginEmail,
  STAFF_ASSIGNABLE_MODULES,
  STAFF_AUTH_DOMAIN,
  type AppModuleId,
  type Category,
  type ChatMessage,
  type DeliveryOrder,
  type DeliveryOrderItem,
  type Outlet,
  type OutletDispatchItem,
  type Product,
  type SlotId,
  type StockTransaction,
  type TeamMember,
  type TeamRole,
  type TransactionType,
  type UserPresence,
} from '../types';
import { sanitizePhotoUrl, sanitizeProofImageUrl } from '../utils/avatar';
import { getTodayDateKey } from '../utils/export';

export function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 60);
}

export function normalizeAllowedEmails(emails: string[]): string[] {
  const set = new Set<string>();
  set.add(ADMIN_EMAIL);
  for (const raw of emails) {
    const clean = raw.trim().toLowerCase();
    if (clean && BLUEPRINT_LIMITS.emailPattern.test(clean) && set.size < BLUEPRINT_LIMITS.maxTeamSize) {
      set.add(clean);
    }
  }
  return Array.from(set).slice(0, BLUEPRINT_LIMITS.maxTeamSize);
}

async function getLiveAllowedEmails(fallback: string[]): Promise<string[]> {
  try {
    const slot1Snap = await getDoc(doc(db, 'teamMembers', 'slot_1'));
    if (slot1Snap.exists()) {
      const data = slot1Snap.data() as Partial<TeamMember>;
      if (Array.isArray(data.allowedEmails) && data.allowedEmails.length > 0) {
        return normalizeAllowedEmails([...data.allowedEmails, ...fallback]);
      }
    }
  } catch {
    // Fall back to provided allowedEmails if slot_1 lookup fails transiently
  }
  return normalizeAllowedEmails(fallback);
}

async function upsertUserProfile(params: {
  user: User;
  email: string;
  role: TeamRole;
  fallbackName?: string;
  designation?: string;
  assignedOutletId?: string;
  assignedOutletName?: string;
}): Promise<void> {
  const userRef = doc(db, 'users', params.user.uid);
  try {
    const userSnap = await getDoc(userRef);
    const defaultName = (
      params.user.displayName ||
      params.fallbackName ||
      params.email.split('@')[0] ||
      'Warehouse User'
    )
      .trim()
      .slice(0, BLUEPRINT_LIMITS.userNameMax);
    const authPhoto = sanitizePhotoUrl(params.user.photoURL || '');
    const cleanDesignation = (params.designation || '')
      .trim()
      .slice(0, BLUEPRINT_LIMITS.designationMax);
    const cleanAssignedOutletId = (params.assignedOutletId || '').trim().slice(0, 64);
    const cleanAssignedOutletName = (params.assignedOutletName || '')
      .trim()
      .slice(0, BLUEPRINT_LIMITS.outletNameMax);

    if (!userSnap.exists()) {
      await setDoc(userRef, {
        uid: params.user.uid,
        email: params.email,
        displayName: defaultName,
        photoURL: authPhoto,
        designation: cleanDesignation || (params.email === ADMIN_EMAIL ? 'Super Admin' : 'Staff'),
        canEditStock: false,
        assignedOutletId: cleanAssignedOutletId,
        assignedOutletName: cleanAssignedOutletName,
        role: params.role,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existing = userSnap.data() as { displayName?: string; photoURL?: string };
      const nextName =
        (existing.displayName || defaultName).trim().slice(0, BLUEPRINT_LIMITS.userNameMax) ||
        defaultName;
      const nextPhoto = sanitizePhotoUrl(existing.photoURL || '') || authPhoto;
      if (nextName !== existing.displayName || nextPhoto !== (existing.photoURL || '')) {
        await updateDoc(userRef, {
          displayName: nextName,
          photoURL: nextPhoto,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${params.user.uid}`);
  }
}

export async function updateOwnProfile(params: {
  user: User;
  displayName: string;
  photoURL: string;
  role: TeamRole;
  allowedEmails: string[];
}): Promise<{ displayName: string; photoURL: string }> {
  const cleanEmail = (params.user.email || '').trim().toLowerCase();
  const cleanName = params.displayName.trim().slice(0, BLUEPRINT_LIMITS.userNameMax);
  if (!cleanName) {
    throw new Error('Display name is required.');
  }
  const cleanPhoto = sanitizePhotoUrl(params.photoURL);
  const userRef = doc(db, 'users', params.user.uid);
  const liveAllowed = await getLiveAllowedEmails(params.allowedEmails);

  try {
    const userSnap = await getDoc(userRef);
    if (!userSnap.exists()) {
      await setDoc(userRef, {
        uid: params.user.uid,
        email: cleanEmail,
        displayName: cleanName,
        photoURL: cleanPhoto,
        role: cleanEmail === ADMIN_EMAIL ? 'admin' : params.role === 'admin' ? 'operator' : params.role,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(userRef, {
        displayName: cleanName,
        photoURL: cleanPhoto,
        updatedAt: serverTimestamp(),
      });
    }

    // Also update matching teamMembers document so avatar & name appear everywhere even when offline
    const teamSnap = await getDocs(
      cleanEmail === ADMIN_EMAIL
        ? collection(db, 'teamMembers')
        : query(collection(db, 'teamMembers'), where('allowedEmails', 'array-contains', cleanEmail)),
    );
    for (const d of teamSnap.docs) {
      const m = d.data() as TeamMember;
      if (m.email.trim().toLowerCase() === cleanEmail) {
        await updateDoc(doc(db, 'teamMembers', d.id), {
          uid: params.user.uid,
          name: cleanName,
          photoURL: cleanPhoto,
          updatedAt: serverTimestamp(),
        });
        break;
      }
    }

    // Update live presence profile
    const presenceRef = doc(db, 'userPresence', params.user.uid);
    const presenceSnap = await getDoc(presenceRef);
    const safeRole: TeamRole =
      cleanEmail === ADMIN_EMAIL ? 'admin' : params.role === 'admin' ? 'operator' : params.role;
    if (!presenceSnap.exists()) {
      await setDoc(presenceRef, {
        uid: params.user.uid,
        email: cleanEmail,
        displayName: cleanName,
        photoURL: cleanPhoto,
        role: safeRole,
        online: true,
        activeOutletId: '',
        activeOutletName: '',
        activeTaskLabel: '',
        allowedEmails: liveAllowed,
        lastSeenAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(presenceRef, {
        displayName: cleanName,
        photoURL: cleanPhoto,
        lastSeenAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    return { displayName: cleanName, photoURL: cleanPhoto };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${params.user.uid}/profile`);
  }
}

export async function upsertUserPresence(params: {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  designation?: string;
  role: TeamRole;
  online: boolean;
  activeOutletId?: string;
  activeOutletName?: string;
  activeTaskLabel?: string;
  allowedEmails: string[];
}): Promise<void> {
  const cleanEmail = params.email.trim().toLowerCase();
  if (!cleanEmail || !params.uid) return;
  const cleanName =
    params.displayName.trim().slice(0, BLUEPRINT_LIMITS.userNameMax) ||
    cleanEmail.split('@')[0] ||
    'User';
  const cleanPhoto = sanitizePhotoUrl(params.photoURL || '');
  const cleanDesignation = (params.designation || '')
    .trim()
    .slice(0, BLUEPRINT_LIMITS.designationMax);
  const safeRole: TeamRole =
    cleanEmail === ADMIN_EMAIL ? 'admin' : params.role === 'admin' ? 'operator' : params.role;
  const cleanOutletId = (params.activeOutletId || '').trim().slice(0, 64);
  const cleanOutletName = (params.activeOutletName || '').trim().slice(0, BLUEPRINT_LIMITS.outletNameMax);
  const cleanTaskLabel = (params.activeTaskLabel || '').trim().slice(0, 80);

  const presenceRef = doc(db, 'userPresence', params.uid);
  try {
    const liveAllowed = await getLiveAllowedEmails(params.allowedEmails);
    const snap = await getDoc(presenceRef);
    if (!snap.exists()) {
      await setDoc(presenceRef, {
        uid: params.uid,
        email: cleanEmail,
        displayName: cleanName,
        photoURL: cleanPhoto,
        designation: cleanDesignation || (cleanEmail === ADMIN_EMAIL ? 'Super Admin' : 'Staff'),
        role: safeRole,
        online: params.online,
        activeOutletId: cleanOutletId,
        activeOutletName: cleanOutletName,
        activeTaskLabel: cleanTaskLabel,
        allowedEmails: liveAllowed,
        lastSeenAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existing = snap.data() as Partial<UserPresence>;
      await updateDoc(presenceRef, {
        displayName: cleanName || existing.displayName || 'User',
        photoURL: cleanPhoto || sanitizePhotoUrl(existing.photoURL || ''),
        designation: cleanDesignation || existing.designation || 'Staff',
        online: params.online,
        activeOutletId: cleanOutletId,
        activeOutletName: cleanOutletName,
        activeTaskLabel: cleanTaskLabel,
        allowedEmails: liveAllowed,
        lastSeenAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // Presence heartbeat failures (e.g. during rapid sign-out) are non-fatal
  }
}

export async function sendChatMessage(params: {
  senderUid: string;
  senderEmail: string;
  senderName: string;
  senderPhotoURL?: string;
  recipientEmail: string;
  recipientName: string;
  text: string;
  allowedEmails: string[];
}): Promise<string> {
  const cleanText = params.text.trim().slice(0, BLUEPRINT_LIMITS.chatTextMax);
  if (!cleanText) {
    throw new Error('Message cannot be empty.');
  }
  const cleanSenderEmail = params.senderEmail.trim().toLowerCase().slice(0, BLUEPRINT_LIMITS.emailMax);
  const cleanRecipientEmail =
    params.recipientEmail.trim().toLowerCase() === 'all'
      ? 'all'
      : params.recipientEmail.trim().toLowerCase().slice(0, BLUEPRINT_LIMITS.emailMax);
  const cleanSenderName =
    params.senderName.trim().slice(0, BLUEPRINT_LIMITS.userNameMax) || 'Staff';
  const cleanRecipientName =
    params.recipientName.trim().slice(0, BLUEPRINT_LIMITS.userNameMax) ||
    (cleanRecipientEmail === 'all' ? 'All Team' : 'User');
  const cleanPhoto = sanitizePhotoUrl(params.senderPhotoURL || '');

  const liveAllowed = await getLiveAllowedEmails(params.allowedEmails);
  const conversationKey = makeConversationKey(cleanSenderEmail, cleanRecipientEmail);
  const participants =
    cleanRecipientEmail === 'all'
      ? liveAllowed
      : Array.from(new Set([cleanSenderEmail, cleanRecipientEmail])).slice(
          0,
          BLUEPRINT_LIMITS.maxTeamSize,
        );

  const id = makeSafeId('msg');
  try {
    const payload: Omit<ChatMessage, 'createdAt'> & { createdAt: ReturnType<typeof serverTimestamp> } = {
      id,
      conversationKey,
      senderUid: params.senderUid,
      senderEmail: cleanSenderEmail,
      senderName: cleanSenderName,
      senderPhotoURL: cleanPhoto,
      recipientEmail: cleanRecipientEmail,
      recipientName: cleanRecipientName,
      text: cleanText,
      participants,
      allowedEmails: liveAllowed,
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'chatMessages', id), payload);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `chatMessages/${id}`);
  }
}

export async function syncUserAndTeamOnSignIn(user: User): Promise<{
  authorized: boolean;
  role: TeamRole;
  allowedEmails: string[];
}> {
  const email = (user.email || '').trim().toLowerCase();
  const isAdminUser = email === ADMIN_EMAIL;
  const slot1Ref = doc(db, 'teamMembers', 'slot_1');

  if (isAdminUser) {
    await upsertUserProfile({
      user,
      email,
      role: 'admin',
      fallbackName: 'Warehouse Admin',
      designation: 'Super Admin',
    });
    try {
      const slot1Snap = await getDoc(slot1Ref);
      if (!slot1Snap.exists()) {
        const displayName = (user.displayName || 'Warehouse Admin')
          .trim()
          .slice(0, BLUEPRINT_LIMITS.userNameMax);
        await setDoc(slot1Ref, {
          slotId: 'slot_1',
          userCode: 'ADMIN-01',
          email: ADMIN_EMAIL,
          name: displayName,
          designation: 'Super Admin',
          canEditStock: true,
          role: 'admin',
          active: true,
          uid: user.uid,
          allowedEmails: [ADMIN_EMAIL],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return { authorized: true, role: 'admin', allowedEmails: [ADMIN_EMAIL] };
      } else {
        const data = slot1Snap.data() as TeamMember;
        if (!data.uid || !data.userCode || !data.designation || data.canEditStock !== true) {
          await updateDoc(slot1Ref, {
            uid: data.uid || user.uid,
            userCode: data.userCode || 'ADMIN-01',
            designation: data.designation || 'Super Admin',
            canEditStock: true,
            updatedAt: serverTimestamp(),
          });
        }
        return {
          authorized: true,
          role: 'admin',
          allowedEmails: normalizeAllowedEmails(data.allowedEmails || [ADMIN_EMAIL]),
        };
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'teamMembers/slot_1');
    }
  }

  // Non-admin: check slot_1 allowedEmails & active team doc BEFORE writing /users/{uid}
  try {
    const slot1Snap = await getDoc(slot1Ref);
    if (!slot1Snap.exists()) {
      return { authorized: false, role: 'operator', allowedEmails: [ADMIN_EMAIL] };
    }
    const slot1Data = slot1Snap.data() as TeamMember;
    const allowedEmails = normalizeAllowedEmails(slot1Data.allowedEmails || [ADMIN_EMAIL]);
    if (!allowedEmails.includes(email)) {
      return { authorized: false, role: 'operator', allowedEmails };
    }

    const teamSnap = await getDocs(
      query(collection(db, 'teamMembers'), where('allowedEmails', 'array-contains', email)),
    );
    let matchedRole: TeamRole = 'operator';
    let matchedName = '';
    let matchedMember: TeamMember | null = null;
    for (const d of teamSnap.docs) {
      const member = d.data() as TeamMember;
      if (member.email === email && member.active) {
        matchedRole = member.role;
        matchedName = member.name;
        matchedMember = member;
        if (member.uid !== user.uid) {
          await updateDoc(doc(db, 'teamMembers', d.id), {
            uid: user.uid,
            updatedAt: serverTimestamp(),
          });
        }
        break;
      }
    }
    if (!matchedMember) {
      return { authorized: false, role: 'operator', allowedEmails };
    }

    await upsertUserProfile({
      user,
      email,
      role: 'operator',
      fallbackName: matchedName,
      designation: matchedMember.designation || 'Staff',
      assignedOutletId: matchedMember.assignedOutletId || '',
      assignedOutletName: matchedMember.assignedOutletName || '',
    });
    return { authorized: true, role: matchedRole, allowedEmails };
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes('permission')) {
      return { authorized: false, role: 'operator', allowedEmails: [ADMIN_EMAIL] };
    }
    handleFirestoreError(error, OperationType.GET, 'teamMembers/slot_1');
  }
}

export async function createCategory(params: {
  name: string;
  code: string;
  description: string;
  allowedEmails: string[];
  uid: string;
}): Promise<string> {
  const id = makeSafeId('cat');
  const cleanName = params.name.trim().slice(0, BLUEPRINT_LIMITS.categoryNameMax);
  const cleanCode = params.code
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, BLUEPRINT_LIMITS.categoryCodeMax);
  const cleanDesc = params.description.trim().slice(0, BLUEPRINT_LIMITS.categoryDescMax);

  if (!cleanName || cleanCode.length < 2) {
    throw new Error('Category name and a valid 2+ character code (A-Z, 0-9) are required.');
  }

  try {
    const liveAllowed = await getLiveAllowedEmails(params.allowedEmails);
    await setDoc(doc(db, 'categories', id), {
      id,
      name: cleanName,
      code: cleanCode,
      description: cleanDesc,
      allowedEmails: liveAllowed,
      createdBy: params.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `categories/${id}`);
  }
}

export async function findOrCreateCategory(params: {
  name: string;
  description?: string;
  existingCategories?: Category[];
  allowedEmails: string[];
  uid: string;
  userEmail: string;
}): Promise<Category> {
  const cleanName = params.name.trim().slice(0, BLUEPRINT_LIMITS.categoryNameMax);
  if (!cleanName) {
    throw new Error('Category name is required.');
  }
  const normalizedTarget = cleanName.toLowerCase();

  // 1. Check in-memory live list first
  const localMatch = (params.existingCategories || []).find(
    (c) => c.name.trim().toLowerCase() === normalizedTarget,
  );
  if (localMatch) {
    return localMatch;
  }

  // 2. Check Firestore directly to guarantee zero duplicate categories across devices
  const cleanUserEmail = params.userEmail.trim().toLowerCase();
  const isAdminUser = cleanUserEmail === ADMIN_EMAIL;
  try {
    const snap = await getDocs(
      isAdminUser
        ? collection(db, 'categories')
        : query(collection(db, 'categories'), where('allowedEmails', 'array-contains', cleanUserEmail)),
    );
    for (const d of snap.docs) {
      const cat = d.data() as Category;
      if (cat.name && cat.name.trim().toLowerCase() === normalizedTarget) {
        return cat;
      }
    }

    const baseCode = cleanName
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 8);
    const code =
      baseCode.length >= 2 ? baseCode : `CAT${Date.now().toString(36).toUpperCase().slice(-3)}`;

    const id = makeSafeId('cat');
    const emails = await getLiveAllowedEmails(params.allowedEmails);
    await setDoc(doc(db, 'categories', id), {
      id,
      name: cleanName,
      code,
      description: (params.description || '').trim().slice(0, BLUEPRINT_LIMITS.categoryDescMax),
      allowedEmails: emails,
      createdBy: params.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      id,
      name: cleanName,
      code,
      description: (params.description || '').trim().slice(0, BLUEPRINT_LIMITS.categoryDescMax),
      allowedEmails: emails,
      createdBy: params.uid,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'categories/find_or_create');
  }
}

export async function updateCategory(params: {
  id: string;
  name: string;
  code: string;
  description: string;
}): Promise<void> {
  const cleanName = params.name.trim().slice(0, BLUEPRINT_LIMITS.categoryNameMax);
  const cleanCode = params.code
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, BLUEPRINT_LIMITS.categoryCodeMax);
  const cleanDesc = params.description.trim().slice(0, BLUEPRINT_LIMITS.categoryDescMax);

  if (!cleanName || cleanCode.length < 2) {
    throw new Error('Category name and a valid 2+ character code are required.');
  }

  try {
    await updateDoc(doc(db, 'categories', params.id), {
      name: cleanName,
      code: cleanCode,
      description: cleanDesc,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `categories/${params.id}`);
  }
}

export async function deleteCategory(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'categories', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `categories/${id}`);
  }
}

export async function createOutlet(params: {
  name: string;
  code: string;
  location: string;
  contactPerson: string;
  active: boolean;
  allowedEmails: string[];
  uid: string;
}): Promise<string> {
  const id = makeSafeId('out');
  const cleanName = params.name.trim().slice(0, BLUEPRINT_LIMITS.outletNameMax);
  const cleanCode = params.code
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, BLUEPRINT_LIMITS.outletCodeMax);
  const cleanLocation = params.location.trim().slice(0, BLUEPRINT_LIMITS.outletLocationMax);
  const cleanContact = params.contactPerson.trim().slice(0, BLUEPRINT_LIMITS.outletContactMax);

  if (!cleanName || cleanCode.length < 2) {
    throw new Error('Outlet name and a valid 2+ character code are required.');
  }

  try {
    const liveAllowed = await getLiveAllowedEmails(params.allowedEmails);
    await setDoc(doc(db, 'outlets', id), {
      id,
      name: cleanName,
      code: cleanCode,
      location: cleanLocation,
      contactPerson: cleanContact,
      active: params.active,
      allowedEmails: liveAllowed,
      createdBy: params.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `outlets/${id}`);
  }
}

export async function updateOutlet(params: {
  id: string;
  name: string;
  code: string;
  location: string;
  contactPerson: string;
  active: boolean;
}): Promise<void> {
  const cleanName = params.name.trim().slice(0, BLUEPRINT_LIMITS.outletNameMax);
  const cleanCode = params.code
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, BLUEPRINT_LIMITS.outletCodeMax);
  const cleanLocation = params.location.trim().slice(0, BLUEPRINT_LIMITS.outletLocationMax);
  const cleanContact = params.contactPerson.trim().slice(0, BLUEPRINT_LIMITS.outletContactMax);

  if (!cleanName || cleanCode.length < 2) {
    throw new Error('Outlet name and a valid 2+ character code are required.');
  }

  try {
    await updateDoc(doc(db, 'outlets', params.id), {
      name: cleanName,
      code: cleanCode,
      location: cleanLocation,
      contactPerson: cleanContact,
      active: params.active,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `outlets/${params.id}`);
  }
}

export async function deleteOutlet(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'outlets', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `outlets/${id}`);
  }
}

export async function createProduct(params: {
  sku: string;
  name: string;
  category: Category;
  unit: string;
  currentStock: number;
  minStockThreshold: number;
  unitCost: number;
  allowedEmails: string[];
  uid: string;
}): Promise<string> {
  const id = makeSafeId('prd');
  const cleanSku = params.sku
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, BLUEPRINT_LIMITS.productSkuMax);
  const cleanName = params.name.trim().slice(0, BLUEPRINT_LIMITS.productNameMax);
  const cleanUnit = params.unit.trim().slice(0, BLUEPRINT_LIMITS.productUnitMax) || 'pcs';

  if (!cleanName || cleanSku.length < 2) {
    throw new Error('Product name and a valid 2+ character SKU are required.');
  }

  try {
    const liveAllowed = await getLiveAllowedEmails(params.allowedEmails);
    await setDoc(doc(db, 'products', id), {
      id,
      sku: cleanSku,
      name: cleanName,
      categoryId: params.category.id,
      categoryName: params.category.name.slice(0, BLUEPRINT_LIMITS.categoryNameMax),
      unit: cleanUnit,
      currentStock: Math.max(0, Number(params.currentStock) || 0),
      minStockThreshold: Math.max(0, Number(params.minStockThreshold) || 0),
      unitCost: Math.max(0, Number(params.unitCost) || 0),
      allowedEmails: liveAllowed,
      createdBy: params.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `products/${id}`);
  }
}

export async function updateProduct(params: {
  id: string;
  sku: string;
  name: string;
  category: Category;
  unit: string;
  minStockThreshold: number;
  unitCost: number;
}): Promise<void> {
  const cleanSku = params.sku
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, BLUEPRINT_LIMITS.productSkuMax);
  const cleanName = params.name.trim().slice(0, BLUEPRINT_LIMITS.productNameMax);
  const cleanUnit = params.unit.trim().slice(0, BLUEPRINT_LIMITS.productUnitMax) || 'pcs';

  if (!cleanName || cleanSku.length < 2) {
    throw new Error('Product name and a valid 2+ character SKU are required.');
  }

  try {
    await updateDoc(doc(db, 'products', params.id), {
      sku: cleanSku,
      name: cleanName,
      categoryId: params.category.id,
      categoryName: params.category.name.slice(0, BLUEPRINT_LIMITS.categoryNameMax),
      unit: cleanUnit,
      minStockThreshold: Math.max(0, Number(params.minStockThreshold) || 0),
      unitCost: Math.max(0, Number(params.unitCost) || 0),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `products/${params.id}`);
  }
}

export async function adjustStockProduct(params: {
  id: string;
  sku: string;
  name: string;
  category: Category;
  unit: string;
  currentStock: number;
  minStockThreshold?: number;
  unitCost?: number;
}): Promise<void> {
  const cleanSku = params.sku
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, BLUEPRINT_LIMITS.productSkuMax);
  const cleanName = params.name.trim().slice(0, BLUEPRINT_LIMITS.productNameMax);
  const cleanUnit = params.unit.trim().slice(0, BLUEPRINT_LIMITS.productUnitMax) || 'pcs';
  const nextStock = Math.max(0, Number(params.currentStock) || 0);

  if (!cleanName || cleanSku.length < 2) {
    throw new Error('Product name and a valid 2+ character SKU are required.');
  }

  try {
    await updateDoc(doc(db, 'products', params.id), {
      sku: cleanSku,
      name: cleanName,
      categoryId: params.category.id,
      categoryName: params.category.name.slice(0, BLUEPRINT_LIMITS.categoryNameMax),
      unit: cleanUnit,
      currentStock: nextStock,
      minStockThreshold: Math.max(0, Number(params.minStockThreshold) || 0),
      unitCost: Math.max(0, Number(params.unitCost) || 0),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `products/${params.id}`);
  }
}

export async function deleteProduct(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'products', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `products/${id}`);
  }
}

export async function ensureDefaultCategory(params: {
  uid: string;
  allowedEmails: string[];
}): Promise<Category> {
  const id = 'cat_general';
  const ref = doc(db, 'categories', id);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as Category;
    }
    const liveAllowed = await getLiveAllowedEmails(params.allowedEmails);
    const payload = {
      id,
      name: 'General',
      code: 'GEN',
      description: 'Default warehouse stock category',
      allowedEmails: liveAllowed,
      createdBy: params.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    return {
      id,
      name: 'General',
      code: 'GEN',
      description: 'Default warehouse stock category',
      allowedEmails: liveAllowed,
      createdBy: params.uid,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `categories/${id}`);
  }
}

export const FROZEN_CATEGORY_SPEC = {
  id: 'cat_frozen',
  name: 'Frozen',
  code: 'FRZ',
  description: 'Fresh Food / Frozen Food (Contena B)',
} as const;

export const FROZEN_DEFAULT_ITEMS: ReadonlyArray<{
  id: string;
  sku: string;
  name: string;
  unit: string;
  currentStock: number;
}> = [
  { id: 'prd_fr_007', sku: 'FR-007', name: 'MC CHICKEN PATTY (SHAPED)', unit: 'ctn', currentStock: 0 },
  { id: 'prd_fr_009', sku: 'FR-009', name: 'BEEF PATTY', unit: 'ctn', currentStock: 0 },
  { id: 'prd_fr_058', sku: 'FR-058', name: 'MEAT/BEEF BURGER SAUSAGE (NEW)', unit: 'ctn', currentStock: 2 },
  { id: 'prd_fr_059', sku: 'FR-059', name: 'CRISPY CHICKEN BURGER (NEW)', unit: 'ctn', currentStock: 33 },
  { id: 'prd_fr_041', sku: 'FR-041', name: "CHICKEN SAUSAGE (MAD'S SAUSAGE)", unit: 'ctn', currentStock: 25 },
  { id: 'prd_fr_019', sku: 'FR-019', name: 'NUGGET', unit: 'ctn', currentStock: 0 },
  { id: 'prd_fr_027', sku: 'FR-027', name: 'SESAME BUN', unit: 'pack', currentStock: 18 },
  { id: 'prd_fr_030', sku: 'FR-030', name: 'BUBUR', unit: 'pack', currentStock: 18 },
  { id: 'prd_fr_032', sku: 'FR-032', name: 'SAMBAL NASI LEMAK', unit: 'pack', currentStock: 0 },
  { id: 'prd_fr_033', sku: 'FR-033', name: 'SPECIAL SAUCE (BIG MAC)', unit: 'pack', currentStock: 13 },
  { id: 'prd_fr_037', sku: 'FR-037', name: 'CHEESE SLICE', unit: 'ctn', currentStock: 0 },
  { id: 'prd_fr_054', sku: 'FR-054', name: 'SAMBAL GEPUK (1 KG)', unit: 'pack', currentStock: 0 },
  { id: 'prd_fr_044', sku: 'FR-044', name: 'SAMBAL GEPUK (500G)', unit: 'pack', currentStock: 0 },
  { id: 'prd_fr_045', sku: 'FR-045', name: 'KACANG GAJUS (500G)', unit: 'pack', currentStock: 24 },
  { id: 'prd_fr_055', sku: 'FR-055', name: 'KACANG GAJUS (1 KG)', unit: 'pack', currentStock: 0 },
  { id: 'prd_fr_046', sku: 'FR-046', name: 'SUP COLAGEN (500G)', unit: 'pack', currentStock: 0 },
  { id: 'prd_fr_050', sku: 'FR-050', name: 'BRISKET STRIP (500G)', unit: 'pack', currentStock: 16 },
  { id: 'prd_fr_051', sku: 'FR-051', name: 'MC CAIN SHOESTRING (FRIES)', unit: 'ctn', currentStock: 0 },
  { id: 'prd_fr_052', sku: 'FR-052', name: 'MC CAIN WEDGES', unit: 'ctn', currentStock: 0 },
  { id: 'prd_fr_053', sku: 'FR-053', name: 'MC CAIN MASHED POTATO', unit: 'ctn', currentStock: 0 },
  { id: 'prd_fr_056', sku: 'FR-056', name: 'SPECIAL DIP SAUCE (1 KG)', unit: 'pack', currentStock: 12 },
  { id: 'prd_fr_057', sku: 'FR-057', name: 'COOKED CHICKEN POPCORN (500G)', unit: 'pack', currentStock: 0 },
];

export async function ensureFrozenCategoryAndItems(params: {
  uid: string;
  userEmail: string;
  allowedEmails: string[];
}): Promise<number> {
  const cleanEmails = normalizeAllowedEmails(params.allowedEmails);
  const cleanUserEmail = params.userEmail.trim().toLowerCase();
  const isAdminUser = cleanUserEmail === ADMIN_EMAIL;

  try {
    const catRef = doc(db, 'categories', FROZEN_CATEGORY_SPEC.id);
    const catSnap = await getDoc(catRef);
    let categoryName: string = FROZEN_CATEGORY_SPEC.name;

    if (!catSnap.exists()) {
      await setDoc(catRef, {
        id: FROZEN_CATEGORY_SPEC.id,
        name: FROZEN_CATEGORY_SPEC.name,
        code: FROZEN_CATEGORY_SPEC.code,
        description: FROZEN_CATEGORY_SPEC.description,
        allowedEmails: cleanEmails,
        createdBy: params.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const catData = catSnap.data() as Partial<Category>;
      if (typeof catData.name === 'string' && catData.name.trim()) {
        categoryName = catData.name.trim().slice(0, BLUEPRINT_LIMITS.categoryNameMax);
      }
    }

    const productsSnap = await getDocs(
      isAdminUser
        ? collection(db, 'products')
        : query(collection(db, 'products'), where('allowedEmails', 'array-contains', cleanUserEmail)),
    );

    const existingIds = new Set<string>();
    const existingSkus = new Set<string>();
    for (const d of productsSnap.docs) {
      existingIds.add(d.id);
      const data = d.data() as Partial<Product>;
      if (typeof data.sku === 'string' && data.sku.trim()) {
        existingSkus.add(data.sku.trim().toUpperCase());
      }
    }

    const missing = FROZEN_DEFAULT_ITEMS.filter(
      (item) => !existingIds.has(item.id) && !existingSkus.has(item.sku.toUpperCase()),
    );
    if (missing.length === 0) {
      return 0;
    }

    const batch = writeBatch(db);
    for (const item of missing) {
      batch.set(doc(db, 'products', item.id), {
        id: item.id,
        sku: item.sku,
        name: item.name.slice(0, BLUEPRINT_LIMITS.productNameMax),
        categoryId: FROZEN_CATEGORY_SPEC.id,
        categoryName,
        unit: item.unit,
        currentStock: item.currentStock,
        minStockThreshold: 0,
        unitCost: 0,
        allowedEmails: cleanEmails,
        createdBy: params.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return missing.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'products/frozen_defaults');
  }
}

export const AHMADS_DEFAULT_OUTLETS: ReadonlyArray<{
  id: string;
  name: string;
  code: string;
  location: string;
  contactPerson: string;
}> = [
  { id: 'out_01_cyberjaya', name: 'Cyberjaya', code: 'OUT-CYB', location: 'Cyberjaya', contactPerson: '' },
  { id: 'out_02_setiawangsa', name: 'Setiawangsa', code: 'OUT-STW', location: 'Setiawangsa', contactPerson: '' },
  { id: 'out_03_hulu_langat', name: 'Hulu Langat', code: 'OUT-HLG', location: 'Hulu Langat', contactPerson: '' },
  { id: 'out_04_kota_warisan', name: 'Kota Warisan', code: 'OUT-KTW', location: 'Kota Warisan', contactPerson: '' },
  { id: 'out_05_gombak', name: 'Gombak', code: 'OUT-GMB', location: 'Gombak', contactPerson: '' },
  {
    id: 'out_06_bandar_seri_permaisuri',
    name: 'Bandar Seri Permaisuri',
    code: 'OUT-BSP',
    location: 'Bandar Seri Permaisuri',
    contactPerson: '',
  },
  { id: 'out_07_wangsa_maju', name: 'Wangsa Maju', code: 'OUT-WGM', location: 'Wangsa Maju', contactPerson: '' },
  { id: 'out_08_tunjong', name: 'Tunjong', code: 'OUT-TNJ', location: 'Tunjong', contactPerson: '' },
  { id: 'out_09_putrajaya', name: 'Putrajaya', code: 'OUT-PTJ', location: 'Putrajaya', contactPerson: '' },
  { id: 'out_10_alam_megah', name: 'Alam Megah', code: 'OUT-AMG', location: 'Alam Megah', contactPerson: '' },
];

export async function ensureAhmadsOutlets(params: {
  uid: string;
  allowedEmails: string[];
}): Promise<number> {
  try {
    const snap = await getDocs(collection(db, 'outlets'));
    const existingIds = new Set<string>();
    const existingNames = new Set<string>();
    for (const d of snap.docs) {
      existingIds.add(d.id);
      const data = d.data() as Partial<Outlet>;
      if (typeof data.name === 'string' && data.name.trim()) {
        existingNames.add(data.name.trim().toLowerCase());
      }
    }

    const missing = AHMADS_DEFAULT_OUTLETS.filter(
      (item) => !existingIds.has(item.id) && !existingNames.has(item.name.trim().toLowerCase()),
    );
    if (missing.length === 0) {
      return 0;
    }

    const cleanEmails = normalizeAllowedEmails(params.allowedEmails);
    const batch = writeBatch(db);
    for (const item of missing) {
      batch.set(doc(db, 'outlets', item.id), {
        id: item.id,
        name: item.name,
        code: item.code,
        location: item.location,
        contactPerson: item.contactPerson,
        active: true,
        allowedEmails: cleanEmails,
        createdBy: params.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return missing.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'outlets/ahmads_defaults');
  }
}

export async function ensureDefaultOutlet(params: {
  uid: string;
  allowedEmails: string[];
}): Promise<Outlet> {
  const id = 'out_delivery';
  const ref = doc(db, 'outlets', id);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as Outlet;
    }
    const payload = {
      id,
      name: 'Delivery',
      code: 'DEL',
      location: 'Warehouse Dispatch',
      contactPerson: 'Staff',
      active: true,
      allowedEmails: normalizeAllowedEmails(params.allowedEmails),
      createdBy: params.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    return {
      id,
      name: 'Delivery',
      code: 'DEL',
      location: 'Warehouse Dispatch',
      contactPerson: 'Staff',
      active: true,
      allowedEmails: normalizeAllowedEmails(params.allowedEmails),
      createdBy: params.uid,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `outlets/${id}`);
  }
}

export async function recordStockMovement(params: {
  type: TransactionType;
  productId: string;
  quantity: number;
  outlet?: Outlet | null;
  referenceNo: string;
  note: string;
  dateKey: string;
  performedByUid: string;
  performedByName: string;
  performedByEmail: string;
  allowedEmails: string[];
}): Promise<string> {
  const qty = Number(params.quantity);
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new Error('Quantity must be greater than zero.');
  }
  if (!BLUEPRINT_LIMITS.dateKeyPattern.test(params.dateKey)) {
    throw new Error('Invalid date format (YYYY-MM-DD required).');
  }
  if (params.type === 'OUT' && !params.outlet) {
    throw new Error('Destination outlet is required for Stock Out.');
  }

  const txId = makeSafeId('tx');
  const productRef = doc(db, 'products', params.productId);
  const txRef = doc(db, 'transactions', txId);

  try {
    const liveAllowed = await getLiveAllowedEmails(params.allowedEmails);
    await runTransaction(db, async (transaction) => {
      const productSnap = await transaction.get(productRef);
      if (!productSnap.exists()) {
        throw new Error('Selected product no longer exists.');
      }
      const product = productSnap.data() as Product;
      const previousStock = Number(product.currentStock) || 0;
      const newStock = params.type === 'IN' ? previousStock + qty : previousStock - qty;

      if (newStock < 0) {
        throw new Error(`Insufficient stock: only ${previousStock} ${product.unit} available.`);
      }

      transaction.update(productRef, {
        currentStock: newStock,
        updatedAt: serverTimestamp(),
      });

      transaction.set(txRef, {
        id: txId,
        type: params.type,
        productId: product.id,
        productName: product.name.slice(0, BLUEPRINT_LIMITS.productNameMax),
        sku: product.sku.slice(0, BLUEPRINT_LIMITS.productSkuMax),
        categoryId: product.categoryId,
        categoryName: product.categoryName.slice(0, BLUEPRINT_LIMITS.categoryNameMax),
        unit: product.unit.slice(0, BLUEPRINT_LIMITS.productUnitMax),
        quantity: qty,
        previousStock,
        newStock,
        outletId: params.type === 'OUT' && params.outlet ? params.outlet.id : '',
        outletName:
          params.type === 'OUT' && params.outlet
            ? params.outlet.name.slice(0, BLUEPRINT_LIMITS.outletNameMax)
            : '',
        referenceNo: params.referenceNo.trim().slice(0, BLUEPRINT_LIMITS.txRefMax),
        note: params.note.trim().slice(0, BLUEPRINT_LIMITS.txNoteMax),
        dateKey: params.dateKey,
        performedByUid: params.performedByUid,
        performedByName: params.performedByName.trim().slice(0, BLUEPRINT_LIMITS.userNameMax) || 'Staff',
        performedByEmail: params.performedByEmail.trim().toLowerCase().slice(0, BLUEPRINT_LIMITS.emailMax),
        allowedEmails: normalizeAllowedEmails([
          ...liveAllowed,
          ...(product.allowedEmails || []),
        ]),
        createdAt: serverTimestamp(),
      });
    });
    return txId;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Insufficient stock')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `transactions/${txId}`);
  }
}

export function makeDispatchItemId(outletId: string, productId: string): string {
  const raw = `odi_${outletId}_${productId}`.replace(/[^a-zA-Z0-9_-]/g, '');
  if (raw.length <= 64) return raw;
  return `odi_${outletId.slice(0, 28)}_${productId.slice(0, 28)}`.slice(0, 64);
}

export async function upsertOutletDispatchItem(params: {
  outlet: Outlet;
  product: Product;
  defaultQty: number;
  uid: string;
  allowedEmails: string[];
}): Promise<string> {
  const qty = Math.max(0, Number(params.defaultQty) || 0);
  const id = makeDispatchItemId(params.outlet.id, params.product.id);
  const ref = doc(db, 'outletDispatchItems', id);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        outletName: params.outlet.name.slice(0, BLUEPRINT_LIMITS.outletNameMax),
        productName: params.product.name.slice(0, BLUEPRINT_LIMITS.productNameMax),
        unit: params.product.unit.slice(0, BLUEPRINT_LIMITS.productUnitMax),
        defaultQty: qty,
        updatedAt: serverTimestamp(),
      });
    } else {
      const liveAllowed = await getLiveAllowedEmails(params.allowedEmails);
      await setDoc(ref, {
        id,
        outletId: params.outlet.id,
        outletName: params.outlet.name.slice(0, BLUEPRINT_LIMITS.outletNameMax),
        productId: params.product.id,
        productName: params.product.name.slice(0, BLUEPRINT_LIMITS.productNameMax),
        unit: params.product.unit.slice(0, BLUEPRINT_LIMITS.productUnitMax),
        defaultQty: qty,
        allowedEmails: liveAllowed,
        createdBy: params.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `outletDispatchItems/${id}`);
  }
}

export async function deleteOutletDispatchItem(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'outletDispatchItems', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `outletDispatchItems/${id}`);
  }
}

export async function recordOutletBatchStockOut(params: {
  outlet: Outlet;
  items: Array<{ productId: string; quantity: number }>;
  note: string;
  dateKey: string;
  performedByUid: string;
  performedByName: string;
  performedByEmail: string;
  allowedEmails: string[];
}): Promise<number> {
  if (!BLUEPRINT_LIMITS.dateKeyPattern.test(params.dateKey)) {
    throw new Error('Invalid date format (YYYY-MM-DD required).');
  }

  // Merge duplicate productIds cleanly and keep positive quantities
  const mergedMap = new Map<string, number>();
  for (const item of params.items) {
    const qty = Number(item.quantity);
    if (!Number.isFinite(qty) || qty <= 0) continue;
    mergedMap.set(item.productId, (mergedMap.get(item.productId) || 0) + qty);
  }

  const entries = Array.from(mergedMap.entries());
  if (entries.length === 0) {
    throw new Error('Enter at least one item quantity greater than zero.');
  }

  const cleanNote = params.note.trim().slice(0, BLUEPRINT_LIMITS.txNoteMax);
  const cleanPerformerName =
    params.performedByName.trim().slice(0, BLUEPRINT_LIMITS.userNameMax) || 'Staff';
  const cleanPerformerEmail = params.performedByEmail
    .trim()
    .toLowerCase()
    .slice(0, BLUEPRINT_LIMITS.emailMax);

  try {
    const liveAllowed = await getLiveAllowedEmails(params.allowedEmails);
    await runTransaction(db, async (transaction) => {
      // Phase 1: Read all product documents before any writes
      const snapshots: Array<{
        productId: string;
        qty: number;
        product: Product;
        ref: ReturnType<typeof doc>;
      }> = [];

      for (const [productId, qty] of entries) {
        const productRef = doc(db, 'products', productId);
        const snap = await transaction.get(productRef);
        if (!snap.exists()) {
          throw new Error('One of the selected stock items no longer exists.');
        }
        const product = snap.data() as Product;
        const previousStock = Number(product.currentStock) || 0;
        if (previousStock - qty < 0) {
          throw new Error(
            `Insufficient stock for ${product.name}: only ${previousStock} ${product.unit} available.`,
          );
        }
        snapshots.push({ productId, qty, product, ref: productRef });
      }

      // Phase 2: Atomically deduct stock and write OUT ledger transactions
      for (const entry of snapshots) {
        const { qty, product, ref } = entry;
        const previousStock = Number(product.currentStock) || 0;
        const newStock = previousStock - qty;
        const txId = makeSafeId('tx');
        const txRef = doc(db, 'transactions', txId);

        transaction.update(ref, {
          currentStock: newStock,
          updatedAt: serverTimestamp(),
        });

        transaction.set(txRef, {
          id: txId,
          type: 'OUT',
          productId: product.id,
          productName: product.name.slice(0, BLUEPRINT_LIMITS.productNameMax),
          sku: product.sku.slice(0, BLUEPRINT_LIMITS.productSkuMax),
          categoryId: product.categoryId,
          categoryName: product.categoryName.slice(0, BLUEPRINT_LIMITS.categoryNameMax),
          unit: product.unit.slice(0, BLUEPRINT_LIMITS.productUnitMax),
          quantity: qty,
          previousStock,
          newStock,
          outletId: params.outlet.id,
          outletName: params.outlet.name.slice(0, BLUEPRINT_LIMITS.outletNameMax),
          referenceNo: '',
          note: cleanNote,
          dateKey: params.dateKey,
          performedByUid: params.performedByUid,
          performedByName: cleanPerformerName,
          performedByEmail: cleanPerformerEmail,
          allowedEmails: normalizeAllowedEmails([
            ...liveAllowed,
            ...(product.allowedEmails || []),
          ]),
          createdAt: serverTimestamp(),
        });
      }
    });

    return entries.length;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Insufficient stock')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `transactions/batch_${params.outlet.id}`);
  }
}

export function makeOrderItemId(orderId: string, productId: string): string {
  const raw = `doi_${orderId}_${productId}`.replace(/[^a-zA-Z0-9_-]/g, '');
  if (raw.length <= 64) return raw;
  return `doi_${orderId.slice(0, 28)}_${productId.slice(0, 28)}`.slice(0, 64);
}

export async function createDeliveryOrder(params: {
  outlet: Outlet;
  items: Array<{ productId: string; quantity: number }>;
  assignedUser: { uid: string; name: string; email: string };
  note: string;
  dateKey: string;
  performedByUid: string;
  performedByName: string;
  performedByEmail: string;
  allowedEmails: string[];
}): Promise<{ orderId: string; orderNo: string }> {
  if (!BLUEPRINT_LIMITS.dateKeyPattern.test(params.dateKey)) {
    throw new Error('Invalid date format (YYYY-MM-DD required).');
  }

  const mergedMap = new Map<string, number>();
  for (const item of params.items) {
    const qty = Number(item.quantity);
    if (!Number.isFinite(qty) || qty <= 0) continue;
    mergedMap.set(item.productId, (mergedMap.get(item.productId) || 0) + qty);
  }
  const entries = Array.from(mergedMap.entries());
  if (entries.length === 0) {
    throw new Error('Select at least one stock item with quantity greater than 0.');
  }

  const orderId = makeSafeId('ord');
  const orderNo = `DO-${params.dateKey.replace(/-/g, '')}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const cleanNote = params.note.trim().slice(0, BLUEPRINT_LIMITS.txNoteMax);
  const cleanPerformerName =
    params.performedByName.trim().slice(0, BLUEPRINT_LIMITS.userNameMax) || 'Staff';
  const cleanPerformerEmail = params.performedByEmail
    .trim()
    .toLowerCase()
    .slice(0, BLUEPRINT_LIMITS.emailMax);
  const cleanAssignedUid =
    params.assignedUser.uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) || params.performedByUid;
  const cleanAssignedName =
    params.assignedUser.name.trim().slice(0, BLUEPRINT_LIMITS.userNameMax) || cleanPerformerName;
  const cleanAssignedEmail =
    params.assignedUser.email.trim().toLowerCase().slice(0, BLUEPRINT_LIMITS.emailMax) ||
    cleanPerformerEmail;

  try {
    const liveAllowed = await getLiveAllowedEmails(params.allowedEmails);
    await runTransaction(db, async (transaction) => {
      const snapshots: Array<{
        productId: string;
        qty: number;
        product: Product;
        ref: ReturnType<typeof doc>;
      }> = [];

      let totalQty = 0;
      const allAllowedSet = new Set<string>(liveAllowed);

      for (const [productId, qty] of entries) {
        const productRef = doc(db, 'products', productId);
        const snap = await transaction.get(productRef);
        if (!snap.exists()) {
          throw new Error('One of the selected stock items no longer exists.');
        }
        const product = snap.data() as Product;
        const previousStock = Number(product.currentStock) || 0;
        if (previousStock - qty < 0) {
          throw new Error(
            `Insufficient stock for ${product.name}: only ${previousStock} ${product.unit} available.`,
          );
        }
        totalQty += qty;
        for (const em of product.allowedEmails || []) allAllowedSet.add(em);
        snapshots.push({ productId, qty, product, ref: productRef });
      }

      const orderAllowedEmails = normalizeAllowedEmails(Array.from(allAllowedSet));
      const orderRef = doc(db, 'deliveryOrders', orderId);

      transaction.set(orderRef, {
        id: orderId,
        orderNo,
        outletId: params.outlet.id,
        outletName: params.outlet.name.slice(0, BLUEPRINT_LIMITS.outletNameMax),
        dateKey: params.dateKey,
        note: cleanNote,
        totalQty,
        itemCount: snapshots.length,
        assignedUid: cleanAssignedUid,
        assignedName: cleanAssignedName,
        assignedEmail: cleanAssignedEmail,
        createdByUid: params.performedByUid,
        createdByName: cleanPerformerName,
        createdByEmail: cleanPerformerEmail,
        updatedByUid: params.performedByUid,
        updatedByName: cleanPerformerName,
        updatedByEmail: cleanPerformerEmail,
        allowedEmails: orderAllowedEmails,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      for (const entry of snapshots) {
        const { qty, product, ref } = entry;
        const previousStock = Number(product.currentStock) || 0;
        const newStock = previousStock - qty;

        transaction.update(ref, {
          currentStock: newStock,
          updatedAt: serverTimestamp(),
        });

        const lineId = makeOrderItemId(orderId, product.id);
        transaction.set(doc(db, 'deliveryOrderItems', lineId), {
          id: lineId,
          orderId,
          outletId: params.outlet.id,
          productId: product.id,
          sku: product.sku.slice(0, BLUEPRINT_LIMITS.productSkuMax),
          productName: product.name.slice(0, BLUEPRINT_LIMITS.productNameMax),
          categoryId: product.categoryId,
          categoryName: product.categoryName.slice(0, BLUEPRINT_LIMITS.categoryNameMax),
          unit: product.unit.slice(0, BLUEPRINT_LIMITS.productUnitMax),
          quantity: qty,
          isAddOn: false,
          addedByUid: params.performedByUid,
          addedByName: cleanPerformerName,
          updatedByUid: params.performedByUid,
          updatedByName: cleanPerformerName,
          allowedEmails: orderAllowedEmails,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        const txId = makeSafeId('tx');
        transaction.set(doc(db, 'transactions', txId), {
          id: txId,
          type: 'OUT',
          productId: product.id,
          productName: product.name.slice(0, BLUEPRINT_LIMITS.productNameMax),
          sku: product.sku.slice(0, BLUEPRINT_LIMITS.productSkuMax),
          categoryId: product.categoryId,
          categoryName: product.categoryName.slice(0, BLUEPRINT_LIMITS.categoryNameMax),
          unit: product.unit.slice(0, BLUEPRINT_LIMITS.productUnitMax),
          quantity: qty,
          previousStock,
          newStock,
          outletId: params.outlet.id,
          outletName: params.outlet.name.slice(0, BLUEPRINT_LIMITS.outletNameMax),
          referenceNo: orderNo,
          note: cleanNote || `Assigned: ${cleanAssignedName}`.slice(0, BLUEPRINT_LIMITS.txNoteMax),
          dateKey: params.dateKey,
          performedByUid: params.performedByUid,
          performedByName: cleanPerformerName,
          performedByEmail: cleanPerformerEmail,
          allowedEmails: orderAllowedEmails,
          createdAt: serverTimestamp(),
        });
      }
    });

    return { orderId, orderNo };
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Insufficient stock')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `deliveryOrders/${orderId}`);
  }
}

export async function updateDeliveryOrder(params: {
  order: DeliveryOrder;
  existingItems: DeliveryOrderItem[];
  updatedItems: Array<{ productId: string; quantity: number }>;
  assignedUser: { uid: string; name: string; email: string };
  note: string;
  dateKey: string;
  performedByUid: string;
  performedByName: string;
  performedByEmail: string;
  allowedEmails: string[];
}): Promise<void> {
  if (!BLUEPRINT_LIMITS.dateKeyPattern.test(params.dateKey)) {
    throw new Error('Invalid date format (YYYY-MM-DD required).');
  }

  const updatedMap = new Map<string, number>();
  for (const item of params.updatedItems) {
    const qty = Number(item.quantity);
    if (!Number.isFinite(qty) || qty <= 0) continue;
    updatedMap.set(item.productId, (updatedMap.get(item.productId) || 0) + qty);
  }

  if (updatedMap.size === 0) {
    throw new Error('Order must keep at least one item with quantity greater than 0.');
  }

  const existingMap = new Map<string, DeliveryOrderItem>();
  for (const item of params.existingItems) {
    existingMap.set(item.productId, item);
  }

  const allProductIds = Array.from(new Set([...existingMap.keys(), ...updatedMap.keys()]));

  const cleanNote = params.note.trim().slice(0, BLUEPRINT_LIMITS.txNoteMax);
  const cleanPerformerName =
    params.performedByName.trim().slice(0, BLUEPRINT_LIMITS.userNameMax) || 'Staff';
  const cleanPerformerEmail = params.performedByEmail
    .trim()
    .toLowerCase()
    .slice(0, BLUEPRINT_LIMITS.emailMax);
  const cleanAssignedUid =
    params.assignedUser.uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) || params.order.assignedUid;
  const cleanAssignedName =
    params.assignedUser.name.trim().slice(0, BLUEPRINT_LIMITS.userNameMax) ||
    params.order.assignedName;
  const cleanAssignedEmail =
    params.assignedUser.email.trim().toLowerCase().slice(0, BLUEPRINT_LIMITS.emailMax) ||
    params.order.assignedEmail;

  try {
    await runTransaction(db, async (transaction) => {
      const orderRef = doc(db, 'deliveryOrders', params.order.id);
      const orderSnap = await transaction.get(orderRef);
      if (!orderSnap.exists()) {
        throw new Error('Delivery order no longer exists.');
      }
      const liveOrder = orderSnap.data() as DeliveryOrder;

      const productSnaps = new Map<
        string,
        { product: Product; ref: ReturnType<typeof doc>; lineRef: ReturnType<typeof doc>; lineExists: boolean; oldQty: number; isAddOn: boolean }
      >();

      for (const productId of allProductIds) {
        const productRef = doc(db, 'products', productId);
        const pSnap = await transaction.get(productRef);
        if (!pSnap.exists()) {
          throw new Error('One of the stock items no longer exists.');
        }
        const product = pSnap.data() as Product;
        const lineId = existingMap.get(productId)?.id || makeOrderItemId(params.order.id, productId);
        const lineRef = doc(db, 'deliveryOrderItems', lineId);
        const lineSnap = await transaction.get(lineRef);
        const liveLine = lineSnap.exists() ? (lineSnap.data() as DeliveryOrderItem) : null;
        const oldQty = liveLine ? Number(liveLine.quantity) || 0 : 0;
        const newQty = updatedMap.get(productId) || 0;
        const delta = newQty - oldQty;

        if (delta > 0 && (Number(product.currentStock) || 0) < delta) {
          throw new Error(
            `Insufficient stock for ${product.name}: need ${delta} more, only ${product.currentStock} ${product.unit} available.`,
          );
        }

        productSnaps.set(productId, {
          product,
          ref: productRef,
          lineRef,
          lineExists: lineSnap.exists(),
          oldQty,
          isAddOn: Boolean(liveLine?.isAddOn),
        });
      }

      let totalQty = 0;
      let itemCount = 0;
      const orderAllowed = liveOrder.allowedEmails?.length
        ? liveOrder.allowedEmails
        : normalizeAllowedEmails(params.allowedEmails);

      for (const productId of allProductIds) {
        const state = productSnaps.get(productId)!;
        const newQty = updatedMap.get(productId) || 0;
        const delta = newQty - state.oldQty;

        if (newQty > 0) {
          totalQty += newQty;
          itemCount += 1;
        }

        if (delta !== 0) {
          const prevStock = Number(state.product.currentStock) || 0;
          const nextStock = prevStock - delta;
          transaction.update(state.ref, {
            currentStock: nextStock,
            updatedAt: serverTimestamp(),
          });

          const txId = makeSafeId('tx');
          if (delta > 0) {
            transaction.set(doc(db, 'transactions', txId), {
              id: txId,
              type: 'OUT',
              productId: state.product.id,
              productName: state.product.name.slice(0, BLUEPRINT_LIMITS.productNameMax),
              sku: state.product.sku.slice(0, BLUEPRINT_LIMITS.productSkuMax),
              categoryId: state.product.categoryId,
              categoryName: state.product.categoryName.slice(0, BLUEPRINT_LIMITS.categoryNameMax),
              unit: state.product.unit.slice(0, BLUEPRINT_LIMITS.productUnitMax),
              quantity: delta,
              previousStock: prevStock,
              newStock: nextStock,
              outletId: liveOrder.outletId,
              outletName: liveOrder.outletName.slice(0, BLUEPRINT_LIMITS.outletNameMax),
              referenceNo: liveOrder.orderNo,
              note: `Order edit (+${delta}) ${liveOrder.orderNo}`.slice(0, BLUEPRINT_LIMITS.txNoteMax),
              dateKey: params.dateKey,
              performedByUid: params.performedByUid,
              performedByName: cleanPerformerName,
              performedByEmail: cleanPerformerEmail,
              allowedEmails: orderAllowed,
              createdAt: serverTimestamp(),
            });
          } else {
            const returnedQty = Math.abs(delta);
            transaction.set(doc(db, 'transactions', txId), {
              id: txId,
              type: 'IN',
              productId: state.product.id,
              productName: state.product.name.slice(0, BLUEPRINT_LIMITS.productNameMax),
              sku: state.product.sku.slice(0, BLUEPRINT_LIMITS.productSkuMax),
              categoryId: state.product.categoryId,
              categoryName: state.product.categoryName.slice(0, BLUEPRINT_LIMITS.categoryNameMax),
              unit: state.product.unit.slice(0, BLUEPRINT_LIMITS.productUnitMax),
              quantity: returnedQty,
              previousStock: prevStock,
              newStock: nextStock,
              outletId: '',
              outletName: '',
              referenceNo: liveOrder.orderNo,
              note: `Edit return from ${liveOrder.outletName} (${liveOrder.orderNo})`.slice(
                0,
                BLUEPRINT_LIMITS.txNoteMax,
              ),
              dateKey: params.dateKey,
              performedByUid: params.performedByUid,
              performedByName: cleanPerformerName,
              performedByEmail: cleanPerformerEmail,
              allowedEmails: orderAllowed,
              createdAt: serverTimestamp(),
            });
          }
        }

        if (newQty <= 0 && state.lineExists) {
          transaction.delete(state.lineRef);
        } else if (newQty > 0 && state.lineExists && newQty !== state.oldQty) {
          transaction.update(state.lineRef, {
            quantity: newQty,
            isAddOn: state.isAddOn,
            updatedByUid: params.performedByUid,
            updatedByName: cleanPerformerName,
            updatedAt: serverTimestamp(),
          });
        } else if (newQty > 0 && !state.lineExists) {
          const lineId = makeOrderItemId(liveOrder.id, state.product.id);
          transaction.set(state.lineRef, {
            id: lineId,
            orderId: liveOrder.id,
            outletId: liveOrder.outletId,
            productId: state.product.id,
            sku: state.product.sku.slice(0, BLUEPRINT_LIMITS.productSkuMax),
            productName: state.product.name.slice(0, BLUEPRINT_LIMITS.productNameMax),
            categoryId: state.product.categoryId,
            categoryName: state.product.categoryName.slice(0, BLUEPRINT_LIMITS.categoryNameMax),
            unit: state.product.unit.slice(0, BLUEPRINT_LIMITS.productUnitMax),
            quantity: newQty,
            isAddOn: false,
            addedByUid: params.performedByUid,
            addedByName: cleanPerformerName,
            updatedByUid: params.performedByUid,
            updatedByName: cleanPerformerName,
            allowedEmails: orderAllowed,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }

      transaction.update(orderRef, {
        dateKey: params.dateKey,
        note: cleanNote,
        totalQty,
        itemCount,
        assignedUid: cleanAssignedUid,
        assignedName: cleanAssignedName,
        assignedEmail: cleanAssignedEmail,
        updatedByUid: params.performedByUid,
        updatedByName: cleanPerformerName,
        updatedByEmail: cleanPerformerEmail,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Insufficient stock')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `deliveryOrders/${params.order.id}`);
  }
}

export async function submitOutletOrder(params: {
  outlet: Outlet;
  items: Array<{ productId: string; quantity: number }>;
  note: string;
  dateKey: string;
  performedByUid: string;
  performedByName: string;
  performedByEmail: string;
  allowedEmails: string[];
}): Promise<{ orderId: string; orderNo: string }> {
  if (!BLUEPRINT_LIMITS.dateKeyPattern.test(params.dateKey)) {
    throw new Error('Invalid date format (YYYY-MM-DD required).');
  }

  const mergedMap = new Map<string, number>();
  for (const item of params.items) {
    const qty = Number(item.quantity);
    if (!Number.isFinite(qty) || qty <= 0) continue;
    mergedMap.set(item.productId, (mergedMap.get(item.productId) || 0) + qty);
  }
  const entries = Array.from(mergedMap.entries());
  if (entries.length === 0) {
    throw new Error('Select at least one item with quantity greater than 0.');
  }

  const orderId = makeSafeId('ord');
  const orderNo = `DO-${params.dateKey.replace(/-/g, '')}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const cleanNote = params.note.trim().slice(0, BLUEPRINT_LIMITS.txNoteMax);
  const cleanPerformerName =
    params.performedByName.trim().slice(0, BLUEPRINT_LIMITS.userNameMax) || 'Staff';
  const cleanPerformerEmail = params.performedByEmail
    .trim()
    .toLowerCase()
    .slice(0, BLUEPRINT_LIMITS.emailMax);

  try {
    const liveAllowed = await getLiveAllowedEmails(params.allowedEmails);
    await runTransaction(db, async (transaction) => {
      const snapshots: Array<{
        productId: string;
        qty: number;
        product: Product;
      }> = [];

      let totalQty = 0;
      const allAllowedSet = new Set<string>(liveAllowed);

      for (const [productId, qty] of entries) {
        const productRef = doc(db, 'products', productId);
        const snap = await transaction.get(productRef);
        if (!snap.exists()) {
          throw new Error('One of the selected stock items no longer exists.');
        }
        const product = snap.data() as Product;
        totalQty += qty;
        for (const em of product.allowedEmails || []) allAllowedSet.add(em);
        snapshots.push({ productId, qty, product });
      }

      const orderAllowedEmails = normalizeAllowedEmails(Array.from(allAllowedSet));
      const orderRef = doc(db, 'deliveryOrders', orderId);

      transaction.set(orderRef, {
        id: orderId,
        orderNo,
        outletId: params.outlet.id,
        outletName: params.outlet.name.slice(0, BLUEPRINT_LIMITS.outletNameMax),
        dateKey: params.dateKey,
        note: cleanNote,
        totalQty,
        itemCount: snapshots.length,
        status: 'pending_review',
        stockDeducted: false,
        pickedCount: 0,
        assignedUid: params.performedByUid,
        assignedName: cleanPerformerName,
        assignedEmail: cleanPerformerEmail,
        createdByUid: params.performedByUid,
        createdByName: cleanPerformerName,
        createdByEmail: cleanPerformerEmail,
        updatedByUid: params.performedByUid,
        updatedByName: cleanPerformerName,
        updatedByEmail: cleanPerformerEmail,
        allowedEmails: orderAllowedEmails,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      for (const entry of snapshots) {
        const { qty, product } = entry;
        const lineId = makeOrderItemId(orderId, product.id);
        transaction.set(doc(db, 'deliveryOrderItems', lineId), {
          id: lineId,
          orderId,
          outletId: params.outlet.id,
          productId: product.id,
          sku: product.sku.slice(0, BLUEPRINT_LIMITS.productSkuMax),
          productName: product.name.slice(0, BLUEPRINT_LIMITS.productNameMax),
          categoryId: product.categoryId,
          categoryName: product.categoryName.slice(0, BLUEPRINT_LIMITS.categoryNameMax),
          unit: product.unit.slice(0, BLUEPRINT_LIMITS.productUnitMax),
          quantity: qty,
          isAddOn: false,
          picked: false,
          pickedByName: '',
          addedByUid: params.performedByUid,
          addedByName: cleanPerformerName,
          updatedByUid: params.performedByUid,
          updatedByName: cleanPerformerName,
          allowedEmails: orderAllowedEmails,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    });

    return { orderId, orderNo };
  } catch (error) {
    if (error instanceof Error && error.message.includes('no longer exists')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `deliveryOrders/${orderId}`);
  }
}

export async function receiveOutletOrder(params: {
  orderId: string;
  performedByUid: string;
  performedByName: string;
  performedByEmail: string;
}): Promise<void> {
  const cleanName = params.performedByName.trim().slice(0, BLUEPRINT_LIMITS.userNameMax) || 'Staff';
  const cleanEmail = params.performedByEmail.trim().toLowerCase().slice(0, BLUEPRINT_LIMITS.emailMax);
  try {
    await updateDoc(doc(db, 'deliveryOrders', params.orderId), {
      status: 'received',
      receivedByUid: params.performedByUid,
      receivedByName: cleanName,
      updatedByUid: params.performedByUid,
      updatedByName: cleanName,
      updatedByEmail: cleanEmail,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `deliveryOrders/${params.orderId}`);
  }
}

export async function finalizeOrderToWarehouse(params: {
  order: DeliveryOrder;
  existingItems: DeliveryOrderItem[];
  finalItems: Array<{ productId: string; quantity: number }>;
  note: string;
  pickerUser?: { uid: string; name: string; email: string } | null;
  performedByUid: string;
  performedByName: string;
  performedByEmail: string;
  allowedEmails: string[];
}): Promise<void> {
  const roundQty = (n: number): number => Math.round(n * 10000) / 10000;

  const updatedMap = new Map<string, number>();
  for (const item of params.finalItems) {
    const qty = roundQty(Number(item.quantity));
    if (!Number.isFinite(qty) || qty <= 0) continue;
    updatedMap.set(item.productId, roundQty((updatedMap.get(item.productId) || 0) + qty));
  }
  if (updatedMap.size === 0) {
    throw new Error('Final list must include at least one item with quantity greater than 0.');
  }

  const existingMap = new Map<string, DeliveryOrderItem>();
  for (const item of params.existingItems) {
    existingMap.set(item.productId, item);
  }
  const allProductIds = Array.from(new Set([...existingMap.keys(), ...updatedMap.keys()]));

  const cleanNote = params.note.trim().slice(0, BLUEPRINT_LIMITS.txNoteMax);
  const cleanPerformerName =
    params.performedByName.trim().slice(0, BLUEPRINT_LIMITS.userNameMax) || 'Staff';
  const cleanPerformerEmail = params.performedByEmail
    .trim()
    .toLowerCase()
    .slice(0, BLUEPRINT_LIMITS.emailMax);

  try {
    await runTransaction(db, async (transaction) => {
      const orderRef = doc(db, 'deliveryOrders', params.order.id);
      const orderSnap = await transaction.get(orderRef);
      if (!orderSnap.exists()) {
        throw new Error('Order no longer exists.');
      }
      const liveOrder = orderSnap.data() as DeliveryOrder;
      const alreadyDeducted = Boolean(liveOrder.stockDeducted);
      const orderAllowed = liveOrder.allowedEmails?.length
        ? normalizeAllowedEmails(liveOrder.allowedEmails)
        : normalizeAllowedEmails(params.allowedEmails);

      const states = new Map<
        string,
        {
          product: Product | null;
          ref: ReturnType<typeof doc>;
          lineRef: ReturnType<typeof doc>;
          lineExists: boolean;
          oldQty: number;
        }
      >();

      for (const productId of allProductIds) {
        const newQty = updatedMap.get(productId) || 0;
        const lineId = existingMap.get(productId)?.id || makeOrderItemId(liveOrder.id, productId);
        const lineRef = doc(db, 'deliveryOrderItems', lineId);
        const lineSnap = await transaction.get(lineRef);
        const liveLine = lineSnap.exists() ? (lineSnap.data() as DeliveryOrderItem) : null;
        const oldQty = alreadyDeducted && liveLine ? roundQty(Number(liveLine.quantity) || 0) : 0;
        const stockDelta = roundQty(newQty - oldQty);

        const productRef = doc(db, 'products', productId);
        const pSnap = await transaction.get(productRef);
        if (!pSnap.exists()) {
          if (newQty === 0 && oldQty === 0) {
            states.set(productId, {
              product: null,
              ref: productRef,
              lineRef,
              lineExists: lineSnap.exists(),
              oldQty: 0,
            });
            continue;
          }
          throw new Error('One of the items no longer exists in Stock Now.');
        }

        const product = pSnap.data() as Product;
        const currentStock = roundQty(Number(product.currentStock) || 0);

        if (stockDelta > 0 && currentStock + 0.0001 < stockDelta) {
          throw new Error(
            `Insufficient stock for ${product.name}: need ${stockDelta}, available ${currentStock} ${product.unit}.`,
          );
        }

        states.set(productId, {
          product,
          ref: productRef,
          lineRef,
          lineExists: lineSnap.exists(),
          oldQty,
        });
      }

      let totalQty = 0;
      let itemCount = 0;

      for (const productId of allProductIds) {
        const st = states.get(productId)!;
        const newQty = updatedMap.get(productId) || 0;
        const stockDelta = roundQty(newQty - st.oldQty);

        if (newQty > 0) {
          totalQty = roundQty(totalQty + newQty);
          itemCount += 1;
        }

        if (stockDelta !== 0 && st.product) {
          const prevStock = roundQty(Number(st.product.currentStock) || 0);
          const nextStock = Math.max(0, roundQty(prevStock - stockDelta));
          transaction.update(st.ref, {
            currentStock: nextStock,
            updatedAt: serverTimestamp(),
          });

          const txId = makeSafeId('tx');
          if (stockDelta > 0) {
            transaction.set(doc(db, 'transactions', txId), {
              id: txId,
              type: 'OUT',
              productId: st.product.id,
              productName: st.product.name.slice(0, BLUEPRINT_LIMITS.productNameMax),
              sku: st.product.sku.slice(0, BLUEPRINT_LIMITS.productSkuMax),
              categoryId: st.product.categoryId,
              categoryName: st.product.categoryName.slice(0, BLUEPRINT_LIMITS.categoryNameMax),
              unit: st.product.unit.slice(0, BLUEPRINT_LIMITS.productUnitMax),
              quantity: stockDelta,
              previousStock: prevStock,
              newStock: nextStock,
              outletId: liveOrder.outletId,
              outletName: liveOrder.outletName.slice(0, BLUEPRINT_LIMITS.outletNameMax),
              referenceNo: liveOrder.orderNo,
              note: `Finalized ${liveOrder.orderNo}`.slice(0, BLUEPRINT_LIMITS.txNoteMax),
              dateKey: liveOrder.dateKey,
              performedByUid: params.performedByUid,
              performedByName: cleanPerformerName,
              performedByEmail: cleanPerformerEmail,
              allowedEmails: orderAllowed,
              createdAt: serverTimestamp(),
            });
          } else {
            const retQty = roundQty(Math.abs(stockDelta));
            transaction.set(doc(db, 'transactions', txId), {
              id: txId,
              type: 'IN',
              productId: st.product.id,
              productName: st.product.name.slice(0, BLUEPRINT_LIMITS.productNameMax),
              sku: st.product.sku.slice(0, BLUEPRINT_LIMITS.productSkuMax),
              categoryId: st.product.categoryId,
              categoryName: st.product.categoryName.slice(0, BLUEPRINT_LIMITS.categoryNameMax),
              unit: st.product.unit.slice(0, BLUEPRINT_LIMITS.productUnitMax),
              quantity: retQty,
              previousStock: prevStock,
              newStock: nextStock,
              outletId: '',
              outletName: '',
              referenceNo: liveOrder.orderNo,
              note: `Return from ${liveOrder.outletName} (${liveOrder.orderNo})`.slice(
                0,
                BLUEPRINT_LIMITS.txNoteMax,
              ),
              dateKey: liveOrder.dateKey,
              performedByUid: params.performedByUid,
              performedByName: cleanPerformerName,
              performedByEmail: cleanPerformerEmail,
              allowedEmails: orderAllowed,
              createdAt: serverTimestamp(),
            });
          }
        }

        if (newQty <= 0 && st.lineExists) {
          transaction.delete(st.lineRef);
        } else if (newQty > 0 && st.lineExists) {
          transaction.update(st.lineRef, {
            quantity: newQty,
            picked: false,
            pickedByName: '',
            updatedByUid: params.performedByUid,
            updatedByName: cleanPerformerName,
            updatedAt: serverTimestamp(),
          });
        } else if (newQty > 0 && !st.lineExists && st.product) {
          const lineId = makeOrderItemId(liveOrder.id, st.product.id);
          transaction.set(st.lineRef, {
            id: lineId,
            orderId: liveOrder.id,
            outletId: liveOrder.outletId,
            productId: st.product.id,
            sku: st.product.sku.slice(0, BLUEPRINT_LIMITS.productSkuMax),
            productName: st.product.name.slice(0, BLUEPRINT_LIMITS.productNameMax),
            categoryId: st.product.categoryId,
            categoryName: st.product.categoryName.slice(0, BLUEPRINT_LIMITS.categoryNameMax),
            unit: st.product.unit.slice(0, BLUEPRINT_LIMITS.productUnitMax),
            quantity: newQty,
            isAddOn: false,
            picked: false,
            pickedByName: '',
            addedByUid: params.performedByUid,
            addedByName: cleanPerformerName,
            updatedByUid: params.performedByUid,
            updatedByName: cleanPerformerName,
            allowedEmails: orderAllowed,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }

      const cleanPickerUid =
        params.pickerUser?.uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) || '';
      const cleanPickerName = (params.pickerUser?.name || '')
        .trim()
        .slice(0, BLUEPRINT_LIMITS.userNameMax);
      const rawPickerEmail = (params.pickerUser?.email || '')
        .trim()
        .toLowerCase()
        .slice(0, BLUEPRINT_LIMITS.emailMax);
      const cleanPickerEmail =
        rawPickerEmail.length >= 5 ? rawPickerEmail : cleanPerformerEmail;

      const pickerUpdate = params.pickerUser
        ? {
            pickerUid: cleanPickerUid || params.performedByUid,
            pickerName: cleanPickerName || cleanPerformerName,
            pickerEmail: cleanPickerEmail,
            assignedUid: cleanPickerUid || liveOrder.assignedUid || params.performedByUid,
            assignedName: cleanPickerName || liveOrder.assignedName || cleanPerformerName,
            assignedEmail: cleanPickerEmail || liveOrder.assignedEmail || cleanPerformerEmail,
          }
        : {};

      transaction.update(orderRef, {
        note: cleanNote,
        totalQty,
        itemCount,
        status: 'picking',
        stockDeducted: true,
        pickedCount: 0,
        receivedByUid: liveOrder.receivedByUid || params.performedByUid,
        receivedByName: liveOrder.receivedByName || cleanPerformerName,
        finalizedByUid: params.performedByUid,
        finalizedByName: cleanPerformerName,
        ...pickerUpdate,
        updatedByUid: params.performedByUid,
        updatedByName: cleanPerformerName,
        updatedByEmail: cleanPerformerEmail,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.startsWith('Insufficient stock') ||
        error.message.startsWith('Order no longer') ||
        error.message.startsWith('One of the items') ||
        error.message.startsWith('Final list must'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `deliveryOrders/${params.order.id}`);
  }
}

export async function assignWarehousePicker(params: {
  orderId: string;
  picker: { uid: string; name: string; email: string };
  performedByUid: string;
  performedByName: string;
  performedByEmail: string;
}): Promise<void> {
  const cleanPerformerName =
    params.performedByName.trim().slice(0, BLUEPRINT_LIMITS.userNameMax) || 'Staff';
  const cleanPerformerEmail = params.performedByEmail
    .trim()
    .toLowerCase()
    .slice(0, BLUEPRINT_LIMITS.emailMax);
  const cleanPickerUid =
    params.picker.uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) || params.performedByUid;
  const cleanPickerName =
    params.picker.name.trim().slice(0, BLUEPRINT_LIMITS.userNameMax) || cleanPerformerName;
  const rawPickerEmail = params.picker.email
    .trim()
    .toLowerCase()
    .slice(0, BLUEPRINT_LIMITS.emailMax);
  const cleanPickerEmail =
    rawPickerEmail.length >= 5 ? rawPickerEmail : cleanPerformerEmail;

  try {
    await updateDoc(doc(db, 'deliveryOrders', params.orderId), {
      pickerUid: cleanPickerUid,
      pickerName: cleanPickerName,
      pickerEmail: cleanPickerEmail,
      assignedUid: cleanPickerUid,
      assignedName: cleanPickerName,
      assignedEmail: cleanPickerEmail,
      updatedByUid: params.performedByUid,
      updatedByName: cleanPerformerName,
      updatedByEmail: cleanPerformerEmail,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `deliveryOrders/${params.orderId}`);
  }
}

export async function toggleOrderItemPicked(params: {
  orderId: string;
  lineId: string;
  allOrderLines: DeliveryOrderItem[];
  nextPicked: boolean;
  performedByUid: string;
  performedByName: string;
  performedByEmail: string;
}): Promise<void> {
  const cleanPerformerName =
    params.performedByName.trim().slice(0, BLUEPRINT_LIMITS.userNameMax) || 'Staff';
  const cleanPerformerEmail = params.performedByEmail
    .trim()
    .toLowerCase()
    .slice(0, BLUEPRINT_LIMITS.emailMax);

  const pickedCount = params.allOrderLines.reduce((count, line) => {
    const isPicked = line.id === params.lineId ? params.nextPicked : Boolean(line.picked);
    return count + (isPicked ? 1 : 0);
  }, 0);

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'deliveryOrderItems', params.lineId), {
      picked: params.nextPicked,
      pickedByName: params.nextPicked ? cleanPerformerName : '',
      updatedByUid: params.performedByUid,
      updatedByName: cleanPerformerName,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'deliveryOrders', params.orderId), {
      pickedCount,
      updatedByUid: params.performedByUid,
      updatedByName: cleanPerformerName,
      updatedByEmail: cleanPerformerEmail,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `deliveryOrderItems/${params.lineId}`);
  }
}

export async function markOrderReadyForMove(params: {
  orderId: string;
  performedByUid: string;
  performedByName: string;
  performedByEmail: string;
}): Promise<void> {
  const cleanPerformerName =
    params.performedByName.trim().slice(0, BLUEPRINT_LIMITS.userNameMax) || 'Staff';
  const cleanPerformerEmail = params.performedByEmail
    .trim()
    .toLowerCase()
    .slice(0, BLUEPRINT_LIMITS.emailMax);

  try {
    await updateDoc(doc(db, 'deliveryOrders', params.orderId), {
      status: 'ready_for_move',
      updatedByUid: params.performedByUid,
      updatedByName: cleanPerformerName,
      updatedByEmail: cleanPerformerEmail,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `deliveryOrders/${params.orderId}`);
  }
}

export async function dispatchOrderWithLalamove(params: {
  orderId: string;
  lalamoveDriver: string;
  performedByUid: string;
  performedByName: string;
  performedByEmail: string;
}): Promise<void> {
  const cleanDriver = params.lalamoveDriver.trim().slice(0, BLUEPRINT_LIMITS.lalamoveMax);
  if (!cleanDriver) {
    throw new Error('Enter Lalamove driver name, phone, or booking reference.');
  }
  const cleanPerformerName =
    params.performedByName.trim().slice(0, BLUEPRINT_LIMITS.userNameMax) || 'Staff';
  const cleanPerformerEmail = params.performedByEmail
    .trim()
    .toLowerCase()
    .slice(0, BLUEPRINT_LIMITS.emailMax);

  try {
    await updateDoc(doc(db, 'deliveryOrders', params.orderId), {
      status: 'out_for_delivery',
      lalamoveDriver: cleanDriver,
      lalamoveBookedBy: cleanPerformerName,
      dispatchedByName: cleanPerformerName,
      updatedByUid: params.performedByUid,
      updatedByName: cleanPerformerName,
      updatedByEmail: cleanPerformerEmail,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `deliveryOrders/${params.orderId}`);
  }
}

export async function completeDeliveryWithProof(params: {
  orderId: string;
  deliveryProofUrl: string;
  deliveredDateKey?: string;
  performedByUid: string;
  performedByName: string;
  performedByEmail: string;
}): Promise<void> {
  const safeProof = sanitizeProofImageUrl(params.deliveryProofUrl);
  if (!safeProof) {
    throw new Error('Please upload a valid delivery proof photo before completing.');
  }
  const dateKey =
    params.deliveredDateKey && BLUEPRINT_LIMITS.dateKeyPattern.test(params.deliveredDateKey)
      ? params.deliveredDateKey
      : getTodayDateKey();
  const cleanPerformerName =
    params.performedByName.trim().slice(0, BLUEPRINT_LIMITS.userNameMax) || 'Staff';
  const cleanPerformerEmail = params.performedByEmail
    .trim()
    .toLowerCase()
    .slice(0, BLUEPRINT_LIMITS.emailMax);

  try {
    await updateDoc(doc(db, 'deliveryOrders', params.orderId), {
      status: 'delivered',
      deliveryProofUrl: safeProof,
      deliveredByUid: params.performedByUid,
      deliveredByName: cleanPerformerName,
      deliveredDateKey: dateKey,
      updatedByUid: params.performedByUid,
      updatedByName: cleanPerformerName,
      updatedByEmail: cleanPerformerEmail,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `deliveryOrders/${params.orderId}`);
  }
}

export async function addOnToDeliveryOrder(params: {
  order: DeliveryOrder;
  existingItems: DeliveryOrderItem[];
  addOnItems: Array<{ productId: string; quantity: number }>;
  performedByUid: string;
  performedByName: string;
  performedByEmail: string;
  allowedEmails: string[];
}): Promise<void> {
  const addMap = new Map<string, number>();
  for (const item of params.addOnItems) {
    const qty = Number(item.quantity);
    if (!Number.isFinite(qty) || qty <= 0) continue;
    addMap.set(item.productId, (addMap.get(item.productId) || 0) + qty);
  }
  const entries = Array.from(addMap.entries());
  if (entries.length === 0) {
    throw new Error('Select at least one add-on item with quantity greater than 0.');
  }

  const cleanPerformerName =
    params.performedByName.trim().slice(0, BLUEPRINT_LIMITS.userNameMax) || 'Staff';
  const cleanPerformerEmail = params.performedByEmail
    .trim()
    .toLowerCase()
    .slice(0, BLUEPRINT_LIMITS.emailMax);

  const existingByProduct = new Map<string, DeliveryOrderItem>();
  for (const item of params.existingItems) {
    existingByProduct.set(item.productId, item);
  }

  try {
    await runTransaction(db, async (transaction) => {
      const orderRef = doc(db, 'deliveryOrders', params.order.id);
      const orderSnap = await transaction.get(orderRef);
      if (!orderSnap.exists()) {
        throw new Error('Delivery order no longer exists.');
      }
      const liveOrder = orderSnap.data() as DeliveryOrder;
      const orderAllowed = liveOrder.allowedEmails?.length
        ? liveOrder.allowedEmails
        : normalizeAllowedEmails(params.allowedEmails);

      const snaps: Array<{
        productId: string;
        addQty: number;
        product: Product;
        ref: ReturnType<typeof doc>;
        lineRef: ReturnType<typeof doc>;
        liveLine: DeliveryOrderItem | null;
      }> = [];

      let addedTotal = 0;
      let newLinesCount = 0;

      for (const [productId, addQty] of entries) {
        const productRef = doc(db, 'products', productId);
        const pSnap = await transaction.get(productRef);
        if (!pSnap.exists()) {
          throw new Error('One of the add-on items no longer exists.');
        }
        const product = pSnap.data() as Product;
        if ((Number(product.currentStock) || 0) < addQty) {
          throw new Error(
            `Insufficient stock for ${product.name}: only ${product.currentStock} ${product.unit} available.`,
          );
        }

        const lineId =
          existingByProduct.get(productId)?.id || makeOrderItemId(liveOrder.id, productId);
        const lineRef = doc(db, 'deliveryOrderItems', lineId);
        const lineSnap = await transaction.get(lineRef);
        const liveLine = lineSnap.exists() ? (lineSnap.data() as DeliveryOrderItem) : null;

        addedTotal += addQty;
        if (!liveLine) newLinesCount += 1;
        snaps.push({ productId, addQty, product, ref: productRef, lineRef, liveLine });
      }

      for (const s of snaps) {
        const prevStock = Number(s.product.currentStock) || 0;
        const nextStock = prevStock - s.addQty;
        transaction.update(s.ref, {
          currentStock: nextStock,
          updatedAt: serverTimestamp(),
        });

        if (s.liveLine) {
          transaction.update(s.lineRef, {
            quantity: (Number(s.liveLine.quantity) || 0) + s.addQty,
            isAddOn: true,
            updatedByUid: params.performedByUid,
            updatedByName: cleanPerformerName,
            updatedAt: serverTimestamp(),
          });
        } else {
          const lineId = makeOrderItemId(liveOrder.id, s.product.id);
          transaction.set(s.lineRef, {
            id: lineId,
            orderId: liveOrder.id,
            outletId: liveOrder.outletId,
            productId: s.product.id,
            sku: s.product.sku.slice(0, BLUEPRINT_LIMITS.productSkuMax),
            productName: s.product.name.slice(0, BLUEPRINT_LIMITS.productNameMax),
            categoryId: s.product.categoryId,
            categoryName: s.product.categoryName.slice(0, BLUEPRINT_LIMITS.categoryNameMax),
            unit: s.product.unit.slice(0, BLUEPRINT_LIMITS.productUnitMax),
            quantity: s.addQty,
            isAddOn: true,
            picked: false,
            pickedByName: '',
            addedByUid: params.performedByUid,
            addedByName: cleanPerformerName,
            updatedByUid: params.performedByUid,
            updatedByName: cleanPerformerName,
            allowedEmails: orderAllowed,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        const txId = makeSafeId('tx');
        transaction.set(doc(db, 'transactions', txId), {
          id: txId,
          type: 'OUT',
          productId: s.product.id,
          productName: s.product.name.slice(0, BLUEPRINT_LIMITS.productNameMax),
          sku: s.product.sku.slice(0, BLUEPRINT_LIMITS.productSkuMax),
          categoryId: s.product.categoryId,
          categoryName: s.product.categoryName.slice(0, BLUEPRINT_LIMITS.categoryNameMax),
          unit: s.product.unit.slice(0, BLUEPRINT_LIMITS.productUnitMax),
          quantity: s.addQty,
          previousStock: prevStock,
          newStock: nextStock,
          outletId: liveOrder.outletId,
          outletName: liveOrder.outletName.slice(0, BLUEPRINT_LIMITS.outletNameMax),
          referenceNo: liveOrder.orderNo,
          note: `Add-on to ${liveOrder.orderNo}`.slice(0, BLUEPRINT_LIMITS.txNoteMax),
          dateKey: liveOrder.dateKey,
          performedByUid: params.performedByUid,
          performedByName: cleanPerformerName,
          performedByEmail: cleanPerformerEmail,
          allowedEmails: orderAllowed,
          createdAt: serverTimestamp(),
        });
      }

      transaction.update(orderRef, {
        totalQty: (Number(liveOrder.totalQty) || 0) + addedTotal,
        itemCount: (Number(liveOrder.itemCount) || 0) + newLinesCount,
        updatedByUid: params.performedByUid,
        updatedByName: cleanPerformerName,
        updatedByEmail: cleanPerformerEmail,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Insufficient stock')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `deliveryOrders/${params.order.id}`);
  }
}

async function syncAllowedEmailsAcrossWarehouse(nextAllowedEmails: string[]): Promise<void> {
  const cleanEmails = normalizeAllowedEmails(nextAllowedEmails);
  const collectionNames = [
    'teamMembers',
    'outlets',
    'categories',
    'products',
    'deliveryOrders',
    'deliveryOrderItems',
    'outletDispatchItems',
    'transactions',
    'userPresence',
    'chatMessages',
  ] as const;

  for (const colName of collectionNames) {
    const snap = await getDocs(collection(db, colName));
    if (snap.empty) continue;

    let batch = writeBatch(db);
    let opCount = 0;

    for (const d of snap.docs) {
      if (colName === 'chatMessages') {
        const msgData = d.data() as Partial<ChatMessage>;
        batch.update(doc(db, colName, d.id), {
          allowedEmails: cleanEmails,
          ...(msgData.conversationKey === 'team_all' ? { participants: cleanEmails } : {}),
        });
      } else {
        batch.update(doc(db, colName, d.id), {
          allowedEmails: cleanEmails,
          ...(colName !== 'transactions' ? { updatedAt: serverTimestamp() } : {}),
        });
      }
      opCount++;
      if (opCount >= 400) {
        await batch.commit();
        batch = writeBatch(db);
        opCount = 0;
      }
    }

    if (opCount > 0) {
      await batch.commit();
    }
  }
}

export async function saveTeamMemberSlot(params: {
  slotId?: SlotId;
  userCode?: string;
  email: string;
  password?: string;
  name: string;
  role: TeamRole;
  designation?: string;
  canEditStock?: boolean;
  assignedOutletId?: string;
  assignedOutletName?: string;
  assignedModules?: AppModuleId[];
  active: boolean;
  existingMembers: TeamMember[];
}): Promise<string[]> {
  const cleanEmail = resolveLoginEmail(params.email).slice(0, BLUEPRINT_LIMITS.emailMax);
  const cleanName = params.name.trim().slice(0, BLUEPRINT_LIMITS.userNameMax);
  const slotId =
    params.slotId && params.slotId.trim()
      ? params.slotId.trim()
      : makeSafeId('usr');
  const existingRecord = params.existingMembers.find((m) => m.slotId === slotId);
  const isNewUser = !existingRecord;
  const isStaffPasswordAccount = cleanEmail.endsWith(`@${STAFF_AUTH_DOMAIN}`);

  const cleanDesignation = (
    params.designation ||
    (slotId === 'slot_1' ? 'Super Admin' : 'Warehouse Staff')
  )
    .trim()
    .slice(0, BLUEPRINT_LIMITS.designationMax);
  const cleanCanEditStock = slotId === 'slot_1' ? true : Boolean(params.canEditStock);
  const cleanAssignedOutletId = (params.assignedOutletId || '').trim().slice(0, 64);
  const cleanAssignedOutletName = (params.assignedOutletName || '')
    .trim()
    .slice(0, BLUEPRINT_LIMITS.outletNameMax);

  const validStaffSet = new Set<string>(STAFF_ASSIGNABLE_MODULES);
  const cleanAssignedModules: AppModuleId[] =
    slotId === 'slot_1'
      ? ALL_APP_MODULES
      : Array.from(
          new Set(
            (params.assignedModules || []).filter((m): m is AppModuleId => validStaffSet.has(m)),
          ),
        ).slice(0, 12);

  const rawCodeInput = params.userCode?.trim() || (isStaffPasswordAccount ? cleanEmail.split('@')[0] : '');
  const rawCode = rawCodeInput
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, BLUEPRINT_LIMITS.userCodeMax);
  const cleanUserCode =
    rawCode.length >= 2
      ? rawCode
      : slotId === 'slot_1'
        ? 'ADMIN-01'
        : `USR-${String(params.existingMembers.length + 1).padStart(2, '0')}`;

  if (!BLUEPRINT_LIMITS.emailPattern.test(cleanEmail) || !cleanName) {
    throw new Error('Please enter a valid User ID (at least 2 characters) and full name.');
  }

  const duplicate = params.existingMembers.find(
    (m) => m.email.toLowerCase() === cleanEmail && m.slotId !== slotId,
  );
  if (duplicate) {
    throw new Error(`This User ID is already assigned to ${duplicate.name}.`);
  }

  if (isNewUser && params.existingMembers.length >= BLUEPRINT_LIMITS.maxTeamSize) {
    throw new Error(`Maximum ${BLUEPRINT_LIMITS.maxTeamSize} team users allowed.`);
  }

  const cleanPassword = (params.password || '').trim();
  if (isNewUser && isStaffPasswordAccount && cleanPassword.length < 6) {
    throw new Error('Please set a password of at least 6 characters for this User ID.');
  }

  let provisionedUid: string | undefined;
  if (slotId !== 'slot_1' && cleanPassword.length >= 6 && (isNewUser || isStaffPasswordAccount)) {
    provisionedUid = await provisionStaffCredential({
      authEmail: cleanEmail,
      password: cleanPassword,
      displayName: cleanName,
    });
  }

  const targetUid = provisionedUid || existingRecord?.uid;
  const targetEmail = slotId === 'slot_1' ? ADMIN_EMAIL : cleanEmail;
  const targetRole: TeamRole = slotId === 'slot_1' ? 'admin' : params.role;

  const nextMap = new Map<SlotId, { email: string; active: boolean }>();
  for (const m of params.existingMembers) {
    nextMap.set(m.slotId, { email: m.email.toLowerCase(), active: m.active });
  }
  nextMap.set(slotId, {
    email: targetEmail,
    active: slotId === 'slot_1' ? true : params.active,
  });

  const activeEmails = Array.from(nextMap.values())
    .filter((entry) => entry.active)
    .map((entry) => entry.email);
  const nextAllowedEmails = normalizeAllowedEmails(activeEmails);

  const slotRef = doc(db, 'teamMembers', slotId);
  try {
    const existingSnap = await getDoc(slotRef);
    if (existingSnap.exists()) {
      await updateDoc(slotRef, {
        userCode: cleanUserCode,
        email: targetEmail,
        name: cleanName,
        role: targetRole,
        designation: cleanDesignation,
        canEditStock: cleanCanEditStock,
        assignedOutletId: cleanAssignedOutletId,
        assignedOutletName: cleanAssignedOutletName,
        assignedModules: cleanAssignedModules,
        active: slotId === 'slot_1' ? true : params.active,
        ...(targetUid ? { uid: targetUid } : {}),
        allowedEmails: nextAllowedEmails,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(slotRef, {
        slotId,
        userCode: cleanUserCode,
        email: targetEmail,
        name: cleanName,
        role: targetRole,
        designation: cleanDesignation,
        canEditStock: cleanCanEditStock,
        assignedOutletId: cleanAssignedOutletId,
        assignedOutletName: cleanAssignedOutletName,
        assignedModules: cleanAssignedModules,
        active: slotId === 'slot_1' ? true : params.active,
        ...(targetUid ? { uid: targetUid } : {}),
        allowedEmails: nextAllowedEmails,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // Sync designation, assignedModules, canEditStock, and assigned outlet to users/{uid} and userPresence/{uid}
    let resolvedUid = targetUid;
    if (!resolvedUid) {
      const userByEmailSnap = await getDocs(
        query(collection(db, 'users'), where('email', '==', targetEmail)),
      );
      if (!userByEmailSnap.empty) {
        resolvedUid = userByEmailSnap.docs[0].id;
        await updateDoc(slotRef, {
          uid: resolvedUid,
          updatedAt: serverTimestamp(),
        });
      }
    }

    if (resolvedUid) {
      const userDocRef = doc(db, 'users', resolvedUid);
      const userSnap = await getDoc(userDocRef);
      if (userSnap.exists()) {
        await updateDoc(userDocRef, {
          displayName: cleanName,
          role: targetRole,
          designation: cleanDesignation,
          canEditStock: cleanCanEditStock,
          assignedOutletId: cleanAssignedOutletId,
          assignedOutletName: cleanAssignedOutletName,
          assignedModules: cleanAssignedModules,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(userDocRef, {
          uid: resolvedUid,
          email: targetEmail,
          displayName: cleanName,
          photoURL: existingRecord?.photoURL || '',
          designation: cleanDesignation,
          canEditStock: cleanCanEditStock,
          assignedOutletId: cleanAssignedOutletId,
          assignedOutletName: cleanAssignedOutletName,
          assignedModules: cleanAssignedModules,
          role: targetRole,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      const presRef = doc(db, 'userPresence', resolvedUid);
      const presSnap = await getDoc(presRef);
      if (presSnap.exists()) {
        await updateDoc(presRef, {
          displayName: cleanName,
          role: targetRole,
          designation: cleanDesignation,
          allowedEmails: nextAllowedEmails,
          updatedAt: serverTimestamp(),
        });
      }
    }

    await syncAllowedEmailsAcrossWarehouse(nextAllowedEmails);
    return nextAllowedEmails;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `teamMembers/${slotId}`);
  }
}

export async function removeTeamMemberSlot(
  slotId: SlotId,
  existingMembers: TeamMember[],
): Promise<string[]> {
  if (slotId === 'slot_1') {
    throw new Error('Primary admin slot cannot be removed.');
  }
  const activeEmails = existingMembers
    .filter((m) => m.slotId !== slotId && m.active)
    .map((m) => m.email);
  const nextAllowedEmails = normalizeAllowedEmails(activeEmails);

  try {
    await deleteDoc(doc(db, 'teamMembers', slotId));
    await syncAllowedEmailsAcrossWarehouse(nextAllowedEmails);
    return nextAllowedEmails;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `teamMembers/${slotId}`);
  }
}

export async function seedSampleWarehouseData(params: {
  uid: string;
  userName: string;
  userEmail: string;
  allowedEmails: string[];
}): Promise<void> {
  const emails = normalizeAllowedEmails(params.allowedEmails);
  const today = getTodayDateKey();
  const yesterdayDate = new Date();
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const yesterday = `${yesterdayDate.getFullYear()}-${String(yesterdayDate.getMonth() + 1).padStart(2, '0')}-${String(yesterdayDate.getDate()).padStart(2, '0')}`;

  const categoriesData = [
    { id: 'cat_bev', name: 'Beverages', code: 'BEV', description: 'Bottled drinks, juices, and mineral water' },
    { id: 'cat_dry', name: 'Dry Goods & Staples', code: 'DRY', description: 'Rice, lentils, cooking oil, and pantry packs' },
    { id: 'cat_pkg', name: 'Packaging Supplies', code: 'PKG', description: 'Cartons, poly bags, and thermal labels' },
    { id: 'cat_per', name: 'Personal Care', code: 'PER', description: 'Soaps, shampoos, and hygiene essentials' },
  ];

  const outletsData = AHMADS_DEFAULT_OUTLETS;

  const productsData = [
    { id: 'prd_101', sku: 'BEV-WTR-500', name: 'Spring Mineral Water 500ml (24pk)', categoryId: 'cat_bev', categoryName: 'Beverages', unit: 'case', currentStock: 145, minStockThreshold: 40, unitCost: 340 },
    { id: 'prd_102', sku: 'BEV-MNG-250', name: 'Mango Nectar Tetra 250ml (24pk)', categoryId: 'cat_bev', categoryName: 'Beverages', unit: 'case', currentStock: 18, minStockThreshold: 25, unitCost: 520 },
    { id: 'prd_201', sku: 'DRY-OIL-5L', name: 'Refined Soybean Oil 5L Jar', categoryId: 'cat_dry', categoryName: 'Dry Goods & Staples', unit: 'jar', currentStock: 92, minStockThreshold: 30, unitCost: 840 },
    { id: 'prd_202', sku: 'DRY-RIC-5KG', name: 'Miniket Premium Rice 5kg', categoryId: 'cat_dry', categoryName: 'Dry Goods & Staples', unit: 'bag', currentStock: 12, minStockThreshold: 25, unitCost: 390 },
    { id: 'prd_301', sku: 'PKG-BOX-M', name: 'Corrugated Shipping Carton (Medium)', categoryId: 'cat_pkg', categoryName: 'Packaging Supplies', unit: 'pcs', currentStock: 420, minStockThreshold: 100, unitCost: 38 },
    { id: 'prd_302', sku: 'PKG-TAPE-2', name: 'Heavy-Duty Packing Tape Roll', categoryId: 'cat_pkg', categoryName: 'Packaging Supplies', unit: 'roll', currentStock: 24, minStockThreshold: 30, unitCost: 85 },
    { id: 'prd_401', sku: 'PER-SOP-120', name: 'Herbal Bath Soap 120g (12pk)', categoryId: 'cat_per', categoryName: 'Personal Care', unit: 'box', currentStock: 68, minStockThreshold: 20, unitCost: 480 },
    { id: 'prd_402', sku: 'PER-SHM-200', name: 'Daily Care Shampoo 200ml', categoryId: 'cat_per', categoryName: 'Personal Care', unit: 'bottle', currentStock: 0, minStockThreshold: 15, unitCost: 260 },
  ];

  const txsData: Array<Omit<StockTransaction, 'createdAt'>> = [
    {
      id: makeSafeId('tx_seed'),
      type: 'IN',
      productId: 'prd_101',
      productName: 'Spring Mineral Water 500ml (24pk)',
      sku: 'BEV-WTR-500',
      categoryId: 'cat_bev',
      categoryName: 'Beverages',
      unit: 'case',
      quantity: 80,
      previousStock: 65,
      newStock: 145,
      outletId: '',
      outletName: '',
      referenceNo: 'PO-2026-881',
      note: 'Morning factory batch received',
      dateKey: today,
      performedByUid: params.uid,
      performedByName: params.userName,
      performedByEmail: params.userEmail,
      allowedEmails: emails,
    },
    {
      id: makeSafeId('tx_seed'),
      type: 'OUT',
      productId: 'prd_101',
      productName: 'Spring Mineral Water 500ml (24pk)',
      sku: 'BEV-WTR-500',
      categoryId: 'cat_bev',
      categoryName: 'Beverages',
      unit: 'case',
      quantity: 25,
      previousStock: 170,
      newStock: 145,
      outletId: 'out_01_cyberjaya',
      outletName: 'Cyberjaya',
      referenceNo: 'CHL-9041',
      note: 'Morning van dispatch',
      dateKey: today,
      performedByUid: params.uid,
      performedByName: params.userName,
      performedByEmail: params.userEmail,
      allowedEmails: emails,
    },
    {
      id: makeSafeId('tx_seed'),
      type: 'OUT',
      productId: 'prd_201',
      productName: 'Refined Soybean Oil 5L Jar',
      sku: 'DRY-OIL-5L',
      categoryId: 'cat_dry',
      categoryName: 'Dry Goods & Staples',
      unit: 'jar',
      quantity: 18,
      previousStock: 110,
      newStock: 92,
      outletId: 'out_02_setiawangsa',
      outletName: 'Setiawangsa',
      referenceNo: 'CHL-9042',
      note: 'Daily replenishment',
      dateKey: today,
      performedByUid: params.uid,
      performedByName: params.userName,
      performedByEmail: params.userEmail,
      allowedEmails: emails,
    },
    {
      id: makeSafeId('tx_seed'),
      type: 'OUT',
      productId: 'prd_301',
      productName: 'Corrugated Shipping Carton (Medium)',
      sku: 'PKG-BOX-M',
      categoryId: 'cat_pkg',
      categoryName: 'Packaging Supplies',
      unit: 'pcs',
      quantity: 60,
      previousStock: 480,
      newStock: 420,
      outletId: 'out_03_hulu_langat',
      outletName: 'Hulu Langat',
      referenceNo: 'CHL-9043',
      note: 'Outlet packing stock',
      dateKey: today,
      performedByUid: params.uid,
      performedByName: params.userName,
      performedByEmail: params.userEmail,
      allowedEmails: emails,
    },
    {
      id: makeSafeId('tx_seed'),
      type: 'OUT',
      productId: 'prd_401',
      productName: 'Herbal Bath Soap 120g (12pk)',
      sku: 'PER-SOP-120',
      categoryId: 'cat_per',
      categoryName: 'Personal Care',
      unit: 'box',
      quantity: 14,
      previousStock: 82,
      newStock: 68,
      outletId: 'out_04_kota_warisan',
      outletName: 'Kota Warisan',
      referenceNo: 'CHL-9035',
      note: 'Yesterday evening delivery',
      dateKey: yesterday,
      performedByUid: params.uid,
      performedByName: params.userName,
      performedByEmail: params.userEmail,
      allowedEmails: emails,
    },
  ];

  try {
    const batch1 = writeBatch(db);
    for (const c of categoriesData) {
      batch1.set(doc(db, 'categories', c.id), {
        ...c,
        allowedEmails: emails,
        createdBy: params.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const o of outletsData) {
      batch1.set(doc(db, 'outlets', o.id), {
        ...o,
        active: true,
        allowedEmails: emails,
        createdBy: params.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch1.commit();

    const batch2 = writeBatch(db);
    for (const p of productsData) {
      batch2.set(doc(db, 'products', p.id), {
        ...p,
        allowedEmails: emails,
        createdBy: params.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch2.commit();

    const batch3 = writeBatch(db);
    for (const tx of txsData) {
      batch3.set(doc(db, 'transactions', tx.id), {
        ...tx,
        createdAt: serverTimestamp(),
      });
    }
    await batch3.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'warehouse/seed');
  }
}
