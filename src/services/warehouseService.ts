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
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  ADMIN_EMAIL,
  BLUEPRINT_LIMITS,
  type Category,
  type Outlet,
  type OutletDispatchItem,
  type Product,
  type SlotId,
  type StockTransaction,
  type TeamMember,
  type TeamRole,
  type TransactionType,
} from '../types';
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

export async function syncUserAndTeamOnSignIn(user: User): Promise<{
  authorized: boolean;
  role: TeamRole;
  allowedEmails: string[];
}> {
  const email = (user.email || '').trim().toLowerCase();
  const isAdminUser = email === ADMIN_EMAIL;

  // Ensure user profile doc exists
  const userRef = doc(db, 'users', user.uid);
  try {
    const userSnap = await getDoc(userRef);
    const displayName = (user.displayName || email.split('@')[0] || 'Warehouse User')
      .trim()
      .slice(0, BLUEPRINT_LIMITS.userNameMax);
    const photoURL = (user.photoURL || '').slice(0, 500);

    if (!userSnap.exists()) {
      await setDoc(userRef, {
        uid: user.uid,
        email,
        displayName,
        photoURL,
        role: isAdminUser ? 'admin' : 'operator',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(userRef, {
        displayName,
        photoURL,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
  }

  // Bootstrap Admin slot_1 if missing
  const slot1Ref = doc(db, 'teamMembers', 'slot_1');
  if (isAdminUser) {
    try {
      const slot1Snap = await getDoc(slot1Ref);
      if (!slot1Snap.exists()) {
        const displayName = (user.displayName || 'Warehouse Admin')
          .trim()
          .slice(0, BLUEPRINT_LIMITS.userNameMax);
        await setDoc(slot1Ref, {
          slotId: 'slot_1',
          email: ADMIN_EMAIL,
          name: displayName,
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
        if (!data.uid) {
          await updateDoc(slot1Ref, {
            uid: user.uid,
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

  // Non-admin: check slot_1 allowedEmails and link UID to matching slot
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
    for (const d of teamSnap.docs) {
      const member = d.data() as TeamMember;
      if (member.email === email && member.active) {
        matchedRole = member.role;
        if (member.uid !== user.uid) {
          await updateDoc(doc(db, 'teamMembers', d.id), {
            uid: user.uid,
            updatedAt: serverTimestamp(),
          });
        }
        break;
      }
    }
    return { authorized: true, role: matchedRole, allowedEmails };
  } catch (error) {
    // Permission denied means user is not on the 5-user team roster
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
    await setDoc(doc(db, 'categories', id), {
      id,
      name: cleanName,
      code: cleanCode,
      description: cleanDesc,
      allowedEmails: normalizeAllowedEmails(params.allowedEmails),
      createdBy: params.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `categories/${id}`);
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
    await setDoc(doc(db, 'outlets', id), {
      id,
      name: cleanName,
      code: cleanCode,
      location: cleanLocation,
      contactPerson: cleanContact,
      active: params.active,
      allowedEmails: normalizeAllowedEmails(params.allowedEmails),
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
      allowedEmails: normalizeAllowedEmails(params.allowedEmails),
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
    const payload = {
      id,
      name: 'General',
      code: 'GEN',
      description: 'Default warehouse stock category',
      allowedEmails: normalizeAllowedEmails(params.allowedEmails),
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
      allowedEmails: normalizeAllowedEmails(params.allowedEmails),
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
          ...params.allowedEmails,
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
      await setDoc(ref, {
        id,
        outletId: params.outlet.id,
        outletName: params.outlet.name.slice(0, BLUEPRINT_LIMITS.outletNameMax),
        productId: params.product.id,
        productName: params.product.name.slice(0, BLUEPRINT_LIMITS.productNameMax),
        unit: params.product.unit.slice(0, BLUEPRINT_LIMITS.productUnitMax),
        defaultQty: qty,
        allowedEmails: normalizeAllowedEmails(params.allowedEmails),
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
            ...params.allowedEmails,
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

async function syncAllowedEmailsAcrossWarehouse(nextAllowedEmails: string[]): Promise<void> {
  const cleanEmails = normalizeAllowedEmails(nextAllowedEmails);
  const collectionNames = [
    'teamMembers',
    'categories',
    'outlets',
    'products',
    'transactions',
    'outletDispatchItems',
  ] as const;

  let batch = writeBatch(db);
  let opCount = 0;

  const commitIfFull = async () => {
    if (opCount >= 400) {
      await batch.commit();
      batch = writeBatch(db);
      opCount = 0;
    }
  };

  for (const colName of collectionNames) {
    const snap = await getDocs(collection(db, colName));
    for (const d of snap.docs) {
      batch.update(doc(db, colName, d.id), {
        allowedEmails: cleanEmails,
        ...(colName !== 'transactions' ? { updatedAt: serverTimestamp() } : {}),
      });
      opCount++;
      await commitIfFull();
    }
  }

  if (opCount > 0) {
    await batch.commit();
  }
}

export async function saveTeamMemberSlot(params: {
  slotId: SlotId;
  email: string;
  name: string;
  role: TeamRole;
  active: boolean;
  existingMembers: TeamMember[];
}): Promise<string[]> {
  const cleanEmail = params.email.trim().toLowerCase().slice(0, BLUEPRINT_LIMITS.emailMax);
  const cleanName = params.name.trim().slice(0, BLUEPRINT_LIMITS.userNameMax);

  if (!BLUEPRINT_LIMITS.emailPattern.test(cleanEmail) || !cleanName) {
    throw new Error('Please enter a valid Google email and full name.');
  }

  const nextMap = new Map<SlotId, { email: string; active: boolean }>();
  for (const m of params.existingMembers) {
    nextMap.set(m.slotId, { email: m.email.toLowerCase(), active: m.active });
  }
  nextMap.set(params.slotId, { email: cleanEmail, active: params.active });

  const activeEmails = Array.from(nextMap.values())
    .filter((entry) => entry.active)
    .map((entry) => entry.email);
  const nextAllowedEmails = normalizeAllowedEmails(activeEmails);

  const slotRef = doc(db, 'teamMembers', params.slotId);
  try {
    const existingSnap = await getDoc(slotRef);
    if (existingSnap.exists()) {
      await updateDoc(slotRef, {
        email: cleanEmail,
        name: cleanName,
        role: params.slotId === 'slot_1' ? 'admin' : params.role,
        active: params.slotId === 'slot_1' ? true : params.active,
        allowedEmails: nextAllowedEmails,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(slotRef, {
        slotId: params.slotId,
        email: cleanEmail,
        name: cleanName,
        role: params.slotId === 'slot_1' ? 'admin' : params.role,
        active: params.slotId === 'slot_1' ? true : params.active,
        allowedEmails: nextAllowedEmails,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await syncAllowedEmailsAcrossWarehouse(nextAllowedEmails);
    return nextAllowedEmails;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `teamMembers/${params.slotId}`);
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
