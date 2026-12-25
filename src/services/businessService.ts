import { emitLocalStorageMutation } from '../utils/cloudSyncBus';

export interface BusinessPartnerShare {
  partnerId: string;
  partnerName: string;
  contributedCapital: number;
  ownershipPercent: number;
  profitSharePercent: number;
  profitAllocated: number;
  profitReceived: number;
  profitPayable: number;
}

export interface BusinessEntity {
  id: string; // e.g. BBL-BIZ-001
  nameBn: string;
  nameEn: string;
  category: string; // e.g. 'কৃষি ও ডেইরি', 'ট্রেডিং ও সাপ্লাই', 'ডিপার্টমেন্টাল ও রিটেইল', 'ফার্মেসি ও স্বাস্থ্য', 'উৎপাদন ও প্রসেসিং', 'সার্ভিস ও পরিবহন'
  businessType: string; // e.g. 'একমালিকানা', 'অংশীদারি', 'সমিতি উদ্যোগ', 'লিমিটেড'
  logo?: string;
  description: string;
  address: string;
  ownerName: string;
  ownerPhone: string;
  ownerNid?: string;
  contactPhone: string;
  contactEmail: string;
  initialCapital: number;
  currentCapital: number;
  cashBalance: number;
  bankAccount: string;
  bankBalance: number;
  assignedManager: string;
  status: 'ACTIVE' | 'INACTIVE' | 'PLANNING';
  createdAt: string;
  reservePercent: number; // default 10%
  reserveAmount: number;
  netProfit: number;
  distributableProfit: number;
  revenue: number;
  cost: number;
  expense: number;
  partners: BusinessPartnerShare[];
  shareToken: string;
  isPublicProfileEnabled: boolean;
}

export interface BusinessStaff {
  id: string; // e.g. STF-101
  businessId: string;
  name: string;
  photo?: string;
  phone: string;
  email?: string;
  loginId: string;
  password?: string;
  role: 'OWNER' | 'MANAGER' | 'SALES_STAFF' | 'ACCOUNTANT' | 'STOCK_MANAGER' | 'CUSTOM';
  roleTitle: string;
  permissions: {
    canManageProducts: boolean;
    canMakeSales: boolean;
    canManagePurchases: boolean;
    canManageCustomers: boolean;
    canRecordExpenses: boolean;
    canViewReports: boolean;
    canApproveTransactions: boolean;
  };
  status: 'ACTIVE' | 'ON_LEAVE' | 'INACTIVE';
  joinedDate: string;
}

export interface BusinessCustomer {
  id: string; // e.g. CST-1001
  businessId: string;
  name: string;
  phone: string;
  address: string;
  photo?: string;
  totalPurchased: number;
  totalPaid: number;
  outstandingDue: number;
  status: 'ACTIVE' | 'SUSPENDED';
  createdAt: string;
  notes?: string;
}

export interface BusinessSupplier {
  id: string; // e.g. SUP-101
  businessId: string;
  name: string;
  companyName: string;
  phone: string;
  address: string;
  totalSupplied: number;
  totalPaid: number;
  balanceDue: number;
  createdAt: string;
}

export interface BusinessProduct {
  id: string; // e.g. PRD-1001
  businessId: string;
  name: string;
  sku: string;
  category: string;
  unit: string; // কেজি, লিটার, পিস, প্যাকেট, বস্তা, কার্টন, মিটার
  purchasePrice: number;
  sellingPrice: number;
  stockQuantity: number;
  reorderLevel: number;
  status: 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK';
  updatedAt: string;
}

export interface SaleItem {
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  purchasePrice: number;
  totalPrice: number;
}

export interface BusinessSale {
  id: string; // e.g. INV-BBL-1001
  businessId: string;
  date: string;
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  items: SaleItem[];
  subtotal: number;
  discount: number;
  grandTotal: number;
  paidAmount: number;
  dueAmount: number;
  paymentMethod: 'CASH' | 'BANK' | 'BKASH' | 'DUE';
  salesPerson: string;
  status: 'COMPLETED' | 'RETURNED' | 'CANCELLED';
  notes?: string;
}

export interface PurchaseItem {
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
}

export interface BusinessPurchase {
  id: string; // e.g. PUR-BBL-1001
  businessId: string;
  date: string;
  supplierId?: string;
  supplierName: string;
  voucherNo: string;
  items: PurchaseItem[];
  totalAmount: number;
  paidAmount: number;
  dueAmount: number;
  paymentStatus: 'PAID' | 'PARTIAL' | 'DUE';
  paymentMethod: 'CASH' | 'BANK' | 'BKASH';
  recordedBy: string;
  status: 'COMPLETED' | 'CANCELLED';
}

export interface BusinessCustomerPayment {
  id: string; // e.g. PAY-CST-1001
  businessId: string;
  customerId: string;
  customerName: string;
  date: string;
  amount: number;
  paymentMethod: 'CASH' | 'BANK' | 'BKASH';
  receiptNo: string;
  notes: string;
  recordedBy: string;
}

export interface BusinessFinancialRecord {
  id: string; // e.g. EXP-1001, INC-1001
  businessId: string;
  date: string;
  type: 'EXPENSE' | 'INCOME' | 'CAPITAL_INJECTION' | 'REVERSAL';
  category: string;
  amount: number;
  voucherRef?: string;
  description: string;
  approvalStatus: 'PENDING' | 'APPROVED' | 'REJECTED';
  recordedBy: string;
  approvedBy?: string;
}

export interface BusinessAuditLog {
  id: string;
  businessId: string;
  timestamp: string;
  actor: string;
  action: string;
  details: string;
}

// STORAGE KEYS
const STORAGE_KEYS = {
  BUSINESSES: 'bbl_biz_enterprises_v2',
  STAFF: 'bbl_biz_staff_v2',
  CUSTOMERS: 'bbl_biz_customers_v2',
  SUPPLIERS: 'bbl_biz_suppliers_v2',
  PRODUCTS: 'bbl_biz_products_v2',
  SALES: 'bbl_biz_sales_v2',
  PURCHASES: 'bbl_biz_purchases_v2',
  PAYMENTS: 'bbl_biz_payments_v2',
  FINANCIALS: 'bbl_biz_financials_v2',
  AUDIT: 'bbl_biz_audit_v2',
  LEGACY_BUSINESSES_ALT: 'bbl_businesses_v1',
  LEGACY_BUSINESSES: 'bbl_business_center_v1',
  LEGACY_TRX: 'bbl_business_trx_v1',
};

const DEMO_BUSINESS_IDS = new Set(['BUS-01', 'BUS-02', 'DEMO-BIZ-01', 'DEMO-01']);

function isDemoBusinessEntity(b: Partial<BusinessEntity> | null | undefined): boolean {
  if (!b || !b.id) return true;
  const idUpper = String(b.id).trim().toUpperCase();
  if (DEMO_BUSINESS_IDS.has(idUpper) || /^BUS-\d+$/i.test(idUpper) || /^DEMO[-_]/i.test(idUpper)) {
    return true;
  }
  const combinedName = `${b.nameBn || ''} ${b.nameEn || ''} ${b.description || ''}`.toLowerCase();
  if (
    combinedName.includes('agro & dairy') ||
    combinedName.includes('bbl agro') ||
    combinedName.includes('বিসমিল্লাহ এগ্রো') ||
    combinedName.includes('fisheries & agro') ||
    /\bdemo\b/i.test(combinedName) ||
    /\bsample\b/i.test(combinedName) ||
    combinedName.includes('ডেমো') ||
    combinedName.includes('নমুনা')
  ) {
    return true;
  }
  return false;
}

class BusinessService {
  private businesses: BusinessEntity[] = [];
  private staff: BusinessStaff[] = [];
  private customers: BusinessCustomer[] = [];
  private suppliers: BusinessSupplier[] = [];
  private products: BusinessProduct[] = [];
  private sales: BusinessSale[] = [];
  private purchases: BusinessPurchase[] = [];
  private customerPayments: BusinessCustomerPayment[] = [];
  private financials: BusinessFinancialRecord[] = [];
  private auditLogs: BusinessAuditLog[] = [];

  constructor() {
    this.init();
    if (typeof window !== 'undefined') {
      window.addEventListener('bbl_cloud_sync_updated', () => {
        this.init();
      });
      window.addEventListener('bbl_local_storage_mutated', (ev: Event) => {
        const key = (ev as CustomEvent<{ key?: string }>)?.detail?.key;
        if (!key || key.startsWith('bbl_biz_')) {
          this.init();
        }
      });
      window.addEventListener('storage', (ev: StorageEvent) => {
        if (!ev.key || ev.key.startsWith('bbl_biz_')) {
          this.init();
        }
      });
    }
  }

  private init() {
    // 1. Always remove deprecated legacy business storage keys
    try {
      localStorage.removeItem(STORAGE_KEYS.LEGACY_BUSINESSES);
      localStorage.removeItem(STORAGE_KEYS.LEGACY_TRX);
      localStorage.removeItem(STORAGE_KEYS.LEGACY_BUSINESSES_ALT);
    } catch {}

    // 2. Load stored data with ZERO DEMO default
    try {
      const b = localStorage.getItem(STORAGE_KEYS.BUSINESSES);
      this.businesses = b ? JSON.parse(b) : [];

      const st = localStorage.getItem(STORAGE_KEYS.STAFF);
      this.staff = st ? JSON.parse(st) : [];

      const c = localStorage.getItem(STORAGE_KEYS.CUSTOMERS);
      this.customers = c ? JSON.parse(c) : [];

      const s = localStorage.getItem(STORAGE_KEYS.SUPPLIERS);
      this.suppliers = s ? JSON.parse(s) : [];

      const p = localStorage.getItem(STORAGE_KEYS.PRODUCTS);
      this.products = p ? JSON.parse(p) : [];

      const sa = localStorage.getItem(STORAGE_KEYS.SALES);
      this.sales = sa ? JSON.parse(sa) : [];

      const pu = localStorage.getItem(STORAGE_KEYS.PURCHASES);
      this.purchases = pu ? JSON.parse(pu) : [];

      const pay = localStorage.getItem(STORAGE_KEYS.PAYMENTS);
      this.customerPayments = pay ? JSON.parse(pay) : [];

      const f = localStorage.getItem(STORAGE_KEYS.FINANCIALS);
      this.financials = f ? JSON.parse(f) : [];

      const a = localStorage.getItem(STORAGE_KEYS.AUDIT);
      this.auditLogs = a ? JSON.parse(a) : [];
    } catch {
      this.businesses = [];
      this.staff = [];
      this.customers = [];
      this.suppliers = [];
      this.products = [];
      this.sales = [];
      this.purchases = [];
      this.customerPayments = [];
      this.financials = [];
      this.auditLogs = [];
    }

    // 3. Automatically purge any lingering demo enterprises and orphaned child records
    this.purgeDemoAndOrphanDataInternal(false);
  }

  private purgeDemoAndOrphanDataInternal(emitIfUnchanged = false): {
    removedBusinesses: number;
    removedOrphanRecords: number;
  } {
    const seenBizIds = new Set<string>();
    const purgedDemoIds = new Set<string>();
    const cleanBusinesses: BusinessEntity[] = [];

    for (const biz of Array.isArray(this.businesses) ? this.businesses : []) {
      if (isDemoBusinessEntity(biz)) {
        if (biz?.id) purgedDemoIds.add(String(biz.id));
        continue;
      }
      if (!seenBizIds.has(biz.id)) {
        seenBizIds.add(biz.id);
        cleanBusinesses.push(biz);
      }
    }

    const removedBusinesses = Math.max(0, this.businesses.length - cleanBusinesses.length);
    if (removedBusinesses > 0) {
      this.businesses = cleanBusinesses;
      this.saveBusinesses();
    }

    // HARD LEDGER GUARD: Never wipe child business records if the parent businesses list is empty
    // (e.g., during transient startup/hydration before cloud sync finishes).
    if (cleanBusinesses.length === 0 && purgedDemoIds.size === 0) {
      return { removedBusinesses, removedOrphanRecords: 0 };
    }

    const validBizIds = new Set(cleanBusinesses.map((b) => b.id));
    let removedOrphanRecords = 0;

    const filterByValidBiz = <T extends { businessId?: string }>(
      arr: T[],
      saver: () => void
    ): T[] => {
      const safeArr = Array.isArray(arr) ? arr : [];
      const filtered = safeArr.filter(
        (item) =>
          Boolean(item?.businessId) &&
          !purgedDemoIds.has(String(item.businessId)) &&
          (cleanBusinesses.length === 0 || validBizIds.has(String(item.businessId)))
      );
      if (filtered.length !== safeArr.length) {
        removedOrphanRecords += safeArr.length - filtered.length;
        // Delay save until assigned back
      }
      void saver;
      return filtered;
    };

    const nextStaff = filterByValidBiz(this.staff, () => this.saveStaff());
    if (nextStaff.length !== this.staff.length) {
      this.staff = nextStaff;
      this.saveStaff();
    }

    const nextCustomers = filterByValidBiz(this.customers, () => this.saveCustomers());
    if (nextCustomers.length !== this.customers.length) {
      this.customers = nextCustomers;
      this.saveCustomers();
    }

    const nextSuppliers = filterByValidBiz(this.suppliers, () => this.saveSuppliers());
    if (nextSuppliers.length !== this.suppliers.length) {
      this.suppliers = nextSuppliers;
      this.saveSuppliers();
    }

    const nextProducts = filterByValidBiz(this.products, () => this.saveProducts());
    if (nextProducts.length !== this.products.length) {
      this.products = nextProducts;
      this.saveProducts();
    }

    const nextSales = filterByValidBiz(this.sales, () => this.saveSales());
    if (nextSales.length !== this.sales.length) {
      this.sales = nextSales;
      this.saveSales();
    }

    const nextPurchases = filterByValidBiz(this.purchases, () => this.savePurchases());
    if (nextPurchases.length !== this.purchases.length) {
      this.purchases = nextPurchases;
      this.savePurchases();
    }

    const nextPayments = filterByValidBiz(this.customerPayments, () => this.savePayments());
    if (nextPayments.length !== this.customerPayments.length) {
      this.customerPayments = nextPayments;
      this.savePayments();
    }

    const nextFinancials = filterByValidBiz(this.financials, () => this.saveFinancials());
    if (nextFinancials.length !== this.financials.length) {
      this.financials = nextFinancials;
      this.saveFinancials();
    }

    const safeAudits = Array.isArray(this.auditLogs) ? this.auditLogs : [];
    const nextAudits = safeAudits.filter(
      (a) =>
        a?.businessId &&
        !purgedDemoIds.has(String(a.businessId)) &&
        (validBizIds.has(String(a.businessId)) || a.action === 'DELETE_BUSINESS')
    );
    if (nextAudits.length !== safeAudits.length) {
      removedOrphanRecords += safeAudits.length - nextAudits.length;
      this.auditLogs = nextAudits;
      this.saveAudit();
    }

    if (emitIfUnchanged && removedBusinesses === 0 && removedOrphanRecords === 0) {
      this.saveBusinesses();
    }

    return { removedBusinesses, removedOrphanRecords };
  }

  public cleanupDemoAndOrphanData(): {
    removedBusinesses: number;
    removedOrphanRecords: number;
    message: string;
  } {
    const res = this.purgeDemoAndOrphanDataInternal(false);
    const total = res.removedBusinesses + res.removedOrphanRecords;
    return {
      ...res,
      message:
        total > 0
          ? `${res.removedBusinesses}টি ডেমো ব্যবসা এবং ${res.removedOrphanRecords}টি অপ্রয়োজনীয় রেকর্ড স্থায়ীভাবে অপসারণ করা হয়েছে।`
          : 'কোনো ডেমো অ্যাকাউন্ট বা অবাঞ্ছিত ডাটা পাওয়া যায়নি — ব্যবসায়িক খাত সম্পূর্ণ পরিষ্কার রয়েছে।',
    };
  }

  // --- SAVE HELPERS ---
  private saveBusinesses() {
    try {
      localStorage.setItem(STORAGE_KEYS.BUSINESSES, JSON.stringify(this.businesses));
      emitLocalStorageMutation(STORAGE_KEYS.BUSINESSES);
    } catch {}
  }

  private saveStaff() {
    try {
      localStorage.setItem(STORAGE_KEYS.STAFF, JSON.stringify(this.staff));
      emitLocalStorageMutation(STORAGE_KEYS.STAFF);
    } catch {}
  }

  private saveCustomers() {
    try {
      localStorage.setItem(STORAGE_KEYS.CUSTOMERS, JSON.stringify(this.customers));
      emitLocalStorageMutation(STORAGE_KEYS.CUSTOMERS);
    } catch {}
  }

  private saveSuppliers() {
    try {
      localStorage.setItem(STORAGE_KEYS.SUPPLIERS, JSON.stringify(this.suppliers));
      emitLocalStorageMutation(STORAGE_KEYS.SUPPLIERS);
    } catch {}
  }

  private saveProducts() {
    try {
      localStorage.setItem(STORAGE_KEYS.PRODUCTS, JSON.stringify(this.products));
      emitLocalStorageMutation(STORAGE_KEYS.PRODUCTS);
    } catch {}
  }

  private saveSales() {
    try {
      localStorage.setItem(STORAGE_KEYS.SALES, JSON.stringify(this.sales));
      emitLocalStorageMutation(STORAGE_KEYS.SALES);
    } catch {}
  }

  private savePurchases() {
    try {
      localStorage.setItem(STORAGE_KEYS.PURCHASES, JSON.stringify(this.purchases));
      emitLocalStorageMutation(STORAGE_KEYS.PURCHASES);
    } catch {}
  }

  private savePayments() {
    try {
      localStorage.setItem(STORAGE_KEYS.PAYMENTS, JSON.stringify(this.customerPayments));
      emitLocalStorageMutation(STORAGE_KEYS.PAYMENTS);
    } catch {}
  }

  private saveFinancials() {
    try {
      localStorage.setItem(STORAGE_KEYS.FINANCIALS, JSON.stringify(this.financials));
      emitLocalStorageMutation(STORAGE_KEYS.FINANCIALS);
    } catch {}
  }

  private saveAudit() {
    try {
      localStorage.setItem(STORAGE_KEYS.AUDIT, JSON.stringify(this.auditLogs));
      emitLocalStorageMutation(STORAGE_KEYS.AUDIT);
    } catch {}
  }

  public logAudit(businessId: string, actor: string, action: string, details: string) {
    const entry: BusinessAuditLog = {
      id: `AUD-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      businessId,
      timestamp: new Date().toISOString(),
      actor,
      action,
      details,
    };
    this.auditLogs.unshift(entry);
    if (this.auditLogs.length > 300) {
      this.auditLogs = this.auditLogs.slice(0, 300);
    }
    this.saveAudit();
  }

  public getAuditLogs(businessId?: string): BusinessAuditLog[] {
    if (businessId) {
      return this.auditLogs.filter((a) => a.businessId === businessId);
    }
    return [...this.auditLogs];
  }

  // ==========================================
  // BUSINESS ENTITY MANAGEMENT
  // ==========================================
  public getAllBusinesses(): BusinessEntity[] {
    return this.businesses.map((b) => {
      const m = this.getBusinessDashboardMetrics(b.id);
      return {
        ...b,
        revenue: m.totalSales,
        cost: m.totalPurchases,
        expense: m.totalExpenses,
        netProfit: m.netProfit,
        reserveAmount: m.reserveAmount,
        distributableProfit: m.distributableProfit,
        cashBalance: m.cashBalance,
      };
    });
  }

  public getBusinessById(id: string): BusinessEntity | undefined {
    const b = this.businesses.find((biz) => biz.id === id);
    if (!b) return undefined;
    const m = this.getBusinessDashboardMetrics(b.id);
    return {
      ...b,
      revenue: m.totalSales,
      cost: m.totalPurchases,
      expense: m.totalExpenses,
      netProfit: m.netProfit,
      reserveAmount: m.reserveAmount,
      distributableProfit: m.distributableProfit,
      cashBalance: m.cashBalance,
    };
  }

  public generateNextBusinessId(): string {
    const numbers = this.businesses
      .map((b) => {
        const match = b.id.match(/\d+$/);
        return match ? parseInt(match[0], 10) : 0;
      })
      .filter((n) => !isNaN(n));

    const max = numbers.length > 0 ? Math.max(...numbers) : 0;
    const nextNum = max + 1;
    return `BBL-BIZ-${String(nextNum).padStart(3, '0')}`;
  }

  public createBusiness(data: {
    nameBn: string;
    nameEn?: string;
    category: string;
    businessType: string;
    description: string;
    address?: string;
    ownerName: string;
    ownerPhone: string;
    ownerNid?: string;
    contactPhone?: string;
    contactEmail?: string;
    initialCapital: number;
    assignedManager?: string;
    bankAccount?: string;
    reservePercent?: number;
    actor: string;
  }): { success: boolean; message: string; business?: BusinessEntity } {
    if (!data.nameBn.trim()) {
      return { success: false, message: 'ব্যবসার বাংলা নাম আবশ্যক।' };
    }

    const id = this.generateNextBusinessId();
    const initCap = Number(data.initialCapital) || 0;
    const resPercent = Number(data.reservePercent) || 10;

    const newBusiness: BusinessEntity = {
      id,
      nameBn: data.nameBn.trim(),
      nameEn: data.nameEn?.trim() || data.nameBn.trim(),
      category: data.category || 'অন্যান্য',
      businessType: data.businessType || 'সমিতি উদ্যোগ',
      description: data.description || '',
      address: data.address || '',
      ownerName: data.ownerName || 'BBL SOMITI',
      ownerPhone: data.ownerPhone || '',
      ownerNid: data.ownerNid || '',
      contactPhone: data.contactPhone || data.ownerPhone || '',
      contactEmail: data.contactEmail || '',
      initialCapital: initCap,
      currentCapital: initCap,
      cashBalance: initCap, // initial capital starts in business cash
      bankAccount: data.bankAccount || '',
      bankBalance: 0,
      assignedManager: data.assignedManager || 'নিয়োজিত নয়',
      status: 'ACTIVE',
      createdAt: new Date().toISOString().split('T')[0],
      reservePercent: resPercent,
      reserveAmount: 0,
      netProfit: 0,
      distributableProfit: 0,
      revenue: 0,
      cost: 0,
      expense: 0,
      partners: [],
      shareToken: `token-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 7)}`,
      isPublicProfileEnabled: true,
    };

    this.businesses.unshift(newBusiness);
    this.saveBusinesses();

    // Add Owner / Manager as first staff member if specified
    if (data.assignedManager && data.assignedManager.trim() && data.assignedManager !== 'নিয়োজিত নয়') {
      this.createStaff({
        businessId: id,
        name: data.assignedManager.trim(),
        phone: data.contactPhone || data.ownerPhone || '',
        role: 'MANAGER',
        roleTitle: 'ব্যবসা ব্যবস্থাপক (Manager)',
        allowNoPassword: true,
        permissions: {
          canManageProducts: true,
          canMakeSales: true,
          canManagePurchases: true,
          canManageCustomers: true,
          canRecordExpenses: true,
          canViewReports: true,
          canApproveTransactions: true,
        },
        actor: data.actor,
      });
    }

    this.logAudit(
      id,
      data.actor,
      'CREATE_BUSINESS',
      `নতুন ব্যবসা তৈরি করা হয়েছে: ${newBusiness.nameBn} (${id}), প্রাথমিক মূলধন: ৳ ${initCap.toLocaleString()}`
    );

    return {
      success: true,
      message: `ব্যবসা সফলভাবে তৈরি করা হয়েছে! Business ID: ${id}`,
      business: newBusiness,
    };
  }

  public updateBusiness(
    id: string,
    updates: Partial<BusinessEntity>,
    actor: string
  ): { success: boolean; message: string } {
    const idx = this.businesses.findIndex((b) => b.id === id);
    if (idx === -1) {
      return { success: false, message: 'ব্যবসা খুঁজে পাওয়া যায়নি।' };
    }

    const old = this.businesses[idx];
    const updated = { ...old, ...updates };
    this.businesses[idx] = updated;
    this.saveBusinesses();

    this.logAudit(id, actor, 'UPDATE_BUSINESS', `ব্যবসার তথ্য আপডেট করা হয়েছে: ${updated.nameBn}`);
    return { success: true, message: 'ব্যবসার তথ্য সফলভাবে সংরক্ষিত হয়েছে।' };
  }

  public deleteBusiness(id: string, actor: string): { success: boolean; message: string } {
    const biz = this.getBusinessById(id);
    if (!biz) return { success: false, message: 'ব্যবসা পাওয়া যায়নি।' };

    // Remove business and all isolated relations
    this.businesses = this.businesses.filter((b) => b.id !== id);
    this.staff = this.staff.filter((s) => s.businessId !== id);
    this.customers = this.customers.filter((c) => c.businessId !== id);
    this.suppliers = this.suppliers.filter((s) => s.businessId !== id);
    this.products = this.products.filter((p) => p.businessId !== id);
    this.sales = this.sales.filter((s) => s.businessId !== id);
    this.purchases = this.purchases.filter((p) => p.businessId !== id);
    this.customerPayments = this.customerPayments.filter((p) => p.businessId !== id);
    this.financials = this.financials.filter((f) => f.businessId !== id);

    this.saveBusinesses();
    this.saveStaff();
    this.saveCustomers();
    this.saveSuppliers();
    this.saveProducts();
    this.saveSales();
    this.savePurchases();
    this.savePayments();
    this.saveFinancials();

    this.logAudit(id, actor, 'DELETE_BUSINESS', `ব্যবসা এবং সংশ্লিষ্ট ডেটা অপসারিত: ${biz.nameBn} (${id})`);

    return { success: true, message: 'ব্যবসা সফলভাবে অপসারণ করা হয়েছে।' };
  }

  // ==========================================
  // DASHBOARD METRICS CALCULATION (ISOLATED PER BUSINESS)
  // ==========================================
  public getBusinessDashboardMetrics(businessId: string) {
    const biz = this.businesses.find((b) => b.id === businessId);
    const today = new Date().toISOString().split('T')[0];
    const currentYearMonth = today.substring(0, 7); // YYYY-MM

    const bizSales = this.sales.filter((s) => s.businessId === businessId && s.status === 'COMPLETED');
    const bizPurchases = this.purchases.filter((p) => p.businessId === businessId && p.status === 'COMPLETED');
    const bizExpenses = this.financials.filter((f) => f.businessId === businessId && f.type === 'EXPENSE');
    const bizPayments = this.customerPayments.filter((p) => p.businessId === businessId);
    const bizProducts = this.products.filter((p) => p.businessId === businessId);
    const bizCustomers = this.customers.filter((c) => c.businessId === businessId);
    const bizStaff = this.staff.filter((s) => s.businessId === businessId && s.status === 'ACTIVE');

    // Sales metrics
    const todaySales = bizSales
      .filter((s) => s.date === today)
      .reduce((sum, s) => sum + s.grandTotal, 0);

    const monthlySales = bizSales
      .filter((s) => s.date.startsWith(currentYearMonth))
      .reduce((sum, s) => sum + s.grandTotal, 0);

    const totalSales = bizSales.reduce((sum, s) => sum + s.grandTotal, 0);

    // Collections: sales cash paid + customer due collections
    const totalSalesCashReceived = bizSales.reduce((sum, s) => sum + s.paidAmount, 0);
    const totalDuePaymentsReceived = bizPayments.reduce((sum, p) => sum + p.amount, 0);
    const totalCollection = totalSalesCashReceived + totalDuePaymentsReceived;

    // Outstanding Due
    const outstandingDue = bizCustomers.reduce((sum, c) => sum + c.outstandingDue, 0);

    // Expenses
    const totalExpenses = bizExpenses.reduce((sum, e) => sum + e.amount, 0);

    // Stock value & inventory
    const totalStockQuantity = bizProducts.reduce((sum, p) => sum + p.stockQuantity, 0);
    const currentStockValue = bizProducts.reduce(
      (sum, p) => sum + p.stockQuantity * p.purchasePrice,
      0
    );
    const lowStockCount = bizProducts.filter(
      (p) => p.stockQuantity > 0 && p.stockQuantity <= p.reorderLevel
    ).length;
    const outOfStockCount = bizProducts.filter((p) => p.stockQuantity <= 0).length;

    // Purchases
    const totalPurchases = bizPurchases.reduce((sum, p) => sum + p.totalAmount, 0);
    const totalPurchasesPaid = bizPurchases.reduce((sum, p) => sum + p.paidAmount, 0);

    // Cost of Goods Sold (COGS) calculation for profit & loss
    const totalCOGS = bizSales.reduce((sum, s) => {
      const saleCost = s.items.reduce((itemSum, item) => itemSum + item.quantity * item.purchasePrice, 0);
      return sum + saleCost;
    }, 0);

    // Net Profit = Total Sales - Cost of Goods Sold - Total Expenses
    const grossProfit = totalSales - totalCOGS;
    const netProfit = grossProfit - totalExpenses;

    // Cash Balance = Initial Capital + Cash Inflow - Cash Outflow
    const initialCapital = biz ? biz.initialCapital : 0;
    const cashInflow = totalCollection;
    const cashOutflow = totalPurchasesPaid + totalExpenses;
    const computedCashBalance = Math.max(0, initialCapital + cashInflow - cashOutflow);

    // Distributable Profit & Reserve
    const reservePercent = biz ? biz.reservePercent || 10 : 10;
    const reserveAmount = netProfit > 0 ? (netProfit * reservePercent) / 100 : 0;
    const distributableProfit = Math.max(0, netProfit - reserveAmount);

    return {
      todaySales,
      monthlySales,
      totalSales,
      totalCollection,
      outstandingDue,
      totalExpenses,
      currentStockValue,
      totalStockQuantity,
      totalProducts: bizProducts.length,
      totalCustomers: bizCustomers.length,
      totalPurchases,
      grossProfit,
      netProfit,
      reserveAmount,
      distributableProfit,
      cashBalance: computedCashBalance,
      staffCount: bizStaff.length,
      lowStockCount,
      outOfStockCount,
    };
  }

  // ==========================================
  // PRODUCT & INVENTORY MANAGEMENT
  // ==========================================
  public getProducts(businessId: string): BusinessProduct[] {
    return this.products.filter((p) => p.businessId === businessId);
  }

  public getProductById(id: string): BusinessProduct | undefined {
    return this.products.find((p) => p.id === id);
  }

  public generateNextProductId(businessId: string): string {
    const list = this.getProducts(businessId);
    const max = list.reduce((m, p) => {
      const num = parseInt(p.id.replace(/\D/g, ''), 10);
      return isNaN(num) ? m : Math.max(m, num);
    }, 1000);
    return `PRD-${max + 1}`;
  }

  public addProduct(
    data: {
      businessId: string;
      name: string;
      sku?: string;
      category: string;
      unit: string;
      purchasePrice: number;
      sellingPrice: number;
      stockQuantity: number;
      reorderLevel?: number;
      actor: string;
    }
  ): { success: boolean; message: string; product?: BusinessProduct } {
    if (!data.name.trim()) return { success: false, message: 'পণ্যের নাম আবশ্যক।' };

    const id = this.generateNextProductId(data.businessId);
    const sku = data.sku?.trim() || `SKU-${Date.now().toString().slice(-6)}`;
    const stock = Number(data.stockQuantity) || 0;
    const reorder = Number(data.reorderLevel) || 5;

    let status: 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK' = 'IN_STOCK';
    if (stock <= 0) status = 'OUT_OF_STOCK';
    else if (stock <= reorder) status = 'LOW_STOCK';

    const newProduct: BusinessProduct = {
      id,
      businessId: data.businessId,
      name: data.name.trim(),
      sku,
      category: data.category || 'সাধারণ পণ্য',
      unit: data.unit || 'পিস',
      purchasePrice: Number(data.purchasePrice) || 0,
      sellingPrice: Number(data.sellingPrice) || 0,
      stockQuantity: stock,
      reorderLevel: reorder,
      status,
      updatedAt: new Date().toISOString().split('T')[0],
    };

    this.products.unshift(newProduct);
    this.saveProducts();

    this.logAudit(
      data.businessId,
      data.actor,
      'ADD_PRODUCT',
      `নতুন পণ্য যুক্ত: ${newProduct.name} (SKU: ${sku}, স্টক: ${stock} ${newProduct.unit})`
    );

    return { success: true, message: 'পণ্য সফলভাবে তালিকায় যুক্ত করা হয়েছে।', product: newProduct };
  }

  public updateProduct(
    id: string,
    updates: Partial<BusinessProduct>,
    actor: string
  ): { success: boolean; message: string } {
    const idx = this.products.findIndex((p) => p.id === id);
    if (idx === -1) return { success: false, message: 'পণ্য খুঁজে পাওয়া যায়নি।' };

    const old = this.products[idx];
    const updated = {
      ...old,
      ...updates,
      updatedAt: new Date().toISOString().split('T')[0],
    };

    // Update status based on quantity
    if (updated.stockQuantity <= 0) {
      updated.status = 'OUT_OF_STOCK';
    } else if (updated.stockQuantity <= updated.reorderLevel) {
      updated.status = 'LOW_STOCK';
    } else {
      updated.status = 'IN_STOCK';
    }

    this.products[idx] = updated;
    this.saveProducts();

    this.logAudit(old.businessId, actor, 'UPDATE_PRODUCT', `পণ্য আপডেট: ${updated.name}`);
    return { success: true, message: 'পণ্যের তথ্য সফলভাবে হালনাগাদ করা হয়েছে।' };
  }

  public deleteProduct(id: string, actor: string): { success: boolean; message: string } {
    const prod = this.getProductById(id);
    if (!prod) return { success: false, message: 'পণ্য পাওয়া যায়নি।' };

    this.products = this.products.filter((p) => p.id !== id);
    this.saveProducts();

    this.logAudit(prod.businessId, actor, 'DELETE_PRODUCT', `পণ্য সরানো হয়েছে: ${prod.name} (${prod.sku})`);
    return { success: true, message: 'পণ্য সফলভাবে তালিকা থেকে অপসারিত হয়েছে।' };
  }

  // ==========================================
  // SALES & POS SYSTEM (WITH AUTOMATIC INVENTORY DEDUCTION)
  // ==========================================
  public getSales(businessId: string): BusinessSale[] {
    return this.sales.filter((s) => s.businessId === businessId);
  }

  public generateNextInvoiceId(businessId: string): string {
    const list = this.getSales(businessId);
    const max = list.reduce((m, s) => {
      const match = s.id.match(/\d+$/);
      return match ? Math.max(m, parseInt(match[0], 10)) : m;
    }, 1000);
    return `INV-BBL-${max + 1}`;
  }

  public createSale(data: {
    businessId: string;
    customerId?: string;
    customerName?: string;
    customerPhone?: string;
    items: { productId: string; quantity: number; unitPrice?: number }[];
    discount?: number;
    paidAmount: number;
    paymentMethod: 'CASH' | 'BANK' | 'BKASH' | 'DUE';
    salesPerson: string;
    notes?: string;
  }): { success: boolean; message: string; sale?: BusinessSale } {
    if (!data.items || data.items.length === 0) {
      return { success: false, message: 'বিক্রয়ের জন্য অন্তত একটি পণ্য নির্বাচন করুন।' };
    }

    // Verify stock availability
    for (const item of data.items) {
      const prod = this.getProductById(item.productId);
      if (!prod) return { success: false, message: `পণ্য পাওয়া যায়নি (ID: ${item.productId})` };
      if (prod.stockQuantity < item.quantity) {
        return {
          success: false,
          message: `পর্যাপ্ত স্টক নেই! '${prod.name}'-এর বর্তমান স্টক: ${prod.stockQuantity} ${prod.unit}`,
        };
      }
    }

    // Build enriched items with purchase price & sell price
    const enrichedItems: SaleItem[] = data.items.map((item) => {
      const prod = this.getProductById(item.productId)!;
      const unitPrice = item.unitPrice !== undefined ? item.unitPrice : prod.sellingPrice;
      return {
        productId: prod.id,
        productName: prod.name,
        quantity: item.quantity,
        unitPrice,
        purchasePrice: prod.purchasePrice,
        totalPrice: unitPrice * item.quantity,
      };
    });

    const subtotal = enrichedItems.reduce((sum, i) => sum + i.totalPrice, 0);
    const discount = Number(data.discount) || 0;
    const grandTotal = Math.max(0, subtotal - discount);
    const paidAmount = Math.min(grandTotal, Number(data.paidAmount) || 0);
    const dueAmount = Math.max(0, grandTotal - paidAmount);

    const invoiceId = this.generateNextInvoiceId(data.businessId);

    // 1. Deduct Stock from inventory
    for (const item of enrichedItems) {
      const prod = this.getProductById(item.productId)!;
      prod.stockQuantity = Math.max(0, prod.stockQuantity - item.quantity);
      if (prod.stockQuantity <= 0) prod.status = 'OUT_OF_STOCK';
      else if (prod.stockQuantity <= prod.reorderLevel) prod.status = 'LOW_STOCK';
      else prod.status = 'IN_STOCK';
      prod.updatedAt = new Date().toISOString().split('T')[0];
    }
    this.saveProducts();

    // 2. Customer ledger update if registered customer selected
    let cName = data.customerName?.trim() || 'খুচরা ক্রেতা (Walk-in Customer)';
    let cPhone = data.customerPhone?.trim() || '';

    if (data.customerId) {
      const cust = this.customers.find((c) => c.id === data.customerId);
      if (cust) {
        cName = cust.name;
        cPhone = cust.phone;
        cust.totalPurchased += grandTotal;
        cust.totalPaid += paidAmount;
        cust.outstandingDue += dueAmount;
        this.saveCustomers();
      }
    }

    const newSale: BusinessSale = {
      id: invoiceId,
      businessId: data.businessId,
      date: new Date().toISOString().split('T')[0],
      customerId: data.customerId,
      customerName: cName,
      customerPhone: cPhone,
      items: enrichedItems,
      subtotal,
      discount,
      grandTotal,
      paidAmount,
      dueAmount,
      paymentMethod: data.paymentMethod,
      salesPerson: data.salesPerson || 'বিক্রয় প্রতিনিধি',
      status: 'COMPLETED',
      notes: data.notes,
    };

    this.sales.unshift(newSale);
    this.saveSales();

    this.logAudit(
      data.businessId,
      data.salesPerson,
      'CREATE_SALE',
      `বিক্রয় রশিদ তৈরি: ${invoiceId}, মোট: ৳ ${grandTotal.toLocaleString()}, পরিশোধ: ৳ ${paidAmount.toLocaleString()}, বাকি: ৳ ${dueAmount.toLocaleString()}`
    );

    return {
      success: true,
      message: `বিক্রয় সফল হয়েছে! ভাউচার নং: ${invoiceId}`,
      sale: newSale,
    };
  }

  // Reversal / Return Sale
  public reverseSale(saleId: string, actor: string, reason: string): { success: boolean; message: string } {
    const sale = this.sales.find((s) => s.id === saleId);
    if (!sale) return { success: false, message: 'বিক্রয় ইনভয়েস পাওয়া যায়নি।' };
    if (sale.status === 'RETURNED' || sale.status === 'CANCELLED') {
      return { success: false, message: 'এই ইনভয়েসটি ইতিমধ্যে বাতিল বা ফেরত নেওয়া হয়েছে।' };
    }

    // 1. Restore product inventory
    for (const item of sale.items) {
      const prod = this.getProductById(item.productId);
      if (prod) {
        prod.stockQuantity += item.quantity;
        if (prod.stockQuantity > prod.reorderLevel) prod.status = 'IN_STOCK';
        else if (prod.stockQuantity > 0) prod.status = 'LOW_STOCK';
      }
    }
    this.saveProducts();

    // 2. Adjust customer balance if registered
    if (sale.customerId) {
      const cust = this.customers.find((c) => c.id === sale.customerId);
      if (cust) {
        cust.totalPurchased = Math.max(0, cust.totalPurchased - sale.grandTotal);
        cust.totalPaid = Math.max(0, cust.totalPaid - sale.paidAmount);
        cust.outstandingDue = Math.max(0, cust.outstandingDue - sale.dueAmount);
        this.saveCustomers();
      }
    }

    sale.status = 'RETURNED';
    this.saveSales();

    this.logAudit(
      sale.businessId,
      actor,
      'REVERSE_SALE',
      `বিক্রয় বাতিল/ফেরত সমন্বয় (${sale.id}): ${reason}. স্টক এবং বাকি সমন্বয় সম্পন্ন।`
    );

    return { success: true, message: 'বিক্রয় সফলভাবে ফেরত ও স্টক পুনরুজ্জীবিত হয়েছে।' };
  }

  // ==========================================
  // PURCHASE & SUPPLIERS (STOCK IN)
  // ==========================================
  public getPurchases(businessId: string): BusinessPurchase[] {
    return this.purchases.filter((p) => p.businessId === businessId);
  }

  public getSuppliers(businessId: string): BusinessSupplier[] {
    return this.suppliers.filter((s) => s.businessId === businessId);
  }

  public generateNextPurchaseId(businessId: string): string {
    const list = this.getPurchases(businessId);
    const max = list.reduce((m, p) => {
      const match = p.id.match(/\d+$/);
      return match ? Math.max(m, parseInt(match[0], 10)) : m;
    }, 1000);
    return `PUR-BBL-${max + 1}`;
  }

  public addSupplier(data: {
    businessId: string;
    name: string;
    companyName?: string;
    phone: string;
    address?: string;
    actor: string;
  }): { success: boolean; message: string; supplier?: BusinessSupplier } {
    if (!data.name.trim()) return { success: false, message: 'সরবরাহকারীর নাম আবশ্যক।' };

    const id = `SUP-${Date.now().toString().slice(-4)}`;
    const newSupplier: BusinessSupplier = {
      id,
      businessId: data.businessId,
      name: data.name.trim(),
      companyName: data.companyName?.trim() || data.name.trim(),
      phone: data.phone || '',
      address: data.address || '',
      totalSupplied: 0,
      totalPaid: 0,
      balanceDue: 0,
      createdAt: new Date().toISOString().split('T')[0],
    };

    this.suppliers.unshift(newSupplier);
    this.saveSuppliers();

    this.logAudit(data.businessId, data.actor, 'ADD_SUPPLIER', `নতুন সরবরাহকারী যুক্ত: ${newSupplier.name}`);
    return { success: true, message: 'সরবরাহকারী সফলভাবে যোগ করা হয়েছে।', supplier: newSupplier };
  }

  public createPurchase(data: {
    businessId: string;
    supplierId?: string;
    supplierName: string;
    voucherNo?: string;
    items: { productId: string; quantity: number; unitPrice: number }[];
    paidAmount: number;
    paymentMethod: 'CASH' | 'BANK' | 'BKASH';
    recordedBy: string;
  }): { success: boolean; message: string; purchase?: BusinessPurchase } {
    if (!data.items || data.items.length === 0) {
      return { success: false, message: 'ক্রয়ের জন্য অন্তত একটি পণ্য নির্বাচন করুন।' };
    }

    const enrichedItems: PurchaseItem[] = data.items.map((item) => {
      const prod = this.getProductById(item.productId)!;
      return {
        productId: prod.id,
        productName: prod.name,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        totalPrice: item.quantity * item.unitPrice,
      };
    });

    const totalAmount = enrichedItems.reduce((sum, i) => sum + i.totalPrice, 0);
    const paidAmount = Number(data.paidAmount) || 0;
    const dueAmount = Math.max(0, totalAmount - paidAmount);
    const purchaseId = this.generateNextPurchaseId(data.businessId);

    // 1. Add Stock Quantity & update Purchase Price
    for (const item of enrichedItems) {
      const prod = this.getProductById(item.productId)!;
      prod.stockQuantity += item.quantity;
      prod.purchasePrice = item.unitPrice; // update latest purchase cost
      if (prod.stockQuantity > prod.reorderLevel) prod.status = 'IN_STOCK';
      else if (prod.stockQuantity > 0) prod.status = 'LOW_STOCK';
      prod.updatedAt = new Date().toISOString().split('T')[0];
    }
    this.saveProducts();

    // 2. Update Supplier Ledger
    if (data.supplierId) {
      const supp = this.suppliers.find((s) => s.id === data.supplierId);
      if (supp) {
        supp.totalSupplied += totalAmount;
        supp.totalPaid += paidAmount;
        supp.balanceDue += dueAmount;
        this.saveSuppliers();
      }
    }

    const newPurchase: BusinessPurchase = {
      id: purchaseId,
      businessId: data.businessId,
      date: new Date().toISOString().split('T')[0],
      supplierId: data.supplierId,
      supplierName: data.supplierName || 'সরবরাহকারী',
      voucherNo: data.voucherNo || `VOU-${Date.now().toString().slice(-6)}`,
      items: enrichedItems,
      totalAmount,
      paidAmount,
      dueAmount,
      paymentStatus: dueAmount === 0 ? 'PAID' : paidAmount === 0 ? 'DUE' : 'PARTIAL',
      paymentMethod: data.paymentMethod,
      recordedBy: data.recordedBy,
      status: 'COMPLETED',
    };

    this.purchases.unshift(newPurchase);
    this.savePurchases();

    this.logAudit(
      data.businessId,
      data.recordedBy,
      'CREATE_PURCHASE',
      `মাল ক্রয় ও স্টক ইন: ${purchaseId}, মোট: ৳ ${totalAmount.toLocaleString()}, পরিশোধ: ৳ ${paidAmount.toLocaleString()}`
    );

    return {
      success: true,
      message: `মাল ক্রয় সফলভাবে লিপিবদ্ধ ও স্টক বাড়ানো হয়েছে! ক্রয় নং: ${purchaseId}`,
      purchase: newPurchase,
    };
  }

  // ==========================================
  // CUSTOMER MANAGEMENT & DUE COLLECTION
  // ==========================================
  public getCustomers(businessId: string): BusinessCustomer[] {
    return this.customers.filter((c) => c.businessId === businessId);
  }

  public getCustomerById(id: string): BusinessCustomer | undefined {
    return this.customers.find((c) => c.id === id);
  }

  public generateNextCustomerId(businessId: string): string {
    const list = this.getCustomers(businessId);
    const max = list.reduce((m, c) => {
      const num = parseInt(c.id.replace(/\D/g, ''), 10);
      return isNaN(num) ? m : Math.max(m, num);
    }, 1000);
    return `CST-${max + 1}`;
  }

  public createCustomer(data: {
    businessId: string;
    name: string;
    phone: string;
    address?: string;
    notes?: string;
    actor: string;
  }): { success: boolean; message: string; customer?: BusinessCustomer } {
    if (!data.name.trim()) return { success: false, message: 'গ্রাহকের নাম আবশ্যক।' };

    const id = this.generateNextCustomerId(data.businessId);
    const newCustomer: BusinessCustomer = {
      id,
      businessId: data.businessId,
      name: data.name.trim(),
      phone: data.phone || '',
      address: data.address || '',
      totalPurchased: 0,
      totalPaid: 0,
      outstandingDue: 0,
      status: 'ACTIVE',
      createdAt: new Date().toISOString().split('T')[0],
      notes: data.notes,
    };

    this.customers.unshift(newCustomer);
    this.saveCustomers();

    this.logAudit(
      data.businessId,
      data.actor,
      'CREATE_CUSTOMER',
      `নতুন কাস্টমার অ্যাকাউন্ট খোলা হয়েছে: ${newCustomer.name} (${id})`
    );

    return { success: true, message: 'কাস্টমার অ্যাকাউন্ট সফলভাবে তৈরি হয়েছে।', customer: newCustomer };
  }

  public collectCustomerDuePayment(data: {
    businessId: string;
    customerId: string;
    amount: number;
    paymentMethod: 'CASH' | 'BANK' | 'BKASH';
    notes?: string;
    recordedBy: string;
  }): { success: boolean; message: string; payment?: BusinessCustomerPayment } {
    const cust = this.getCustomerById(data.customerId);
    if (!cust) return { success: false, message: 'কাস্টমার খুঁজে পাওয়া যায়নি।' };

    const amt = Number(data.amount);
    if (isNaN(amt) || amt <= 0) return { success: false, message: 'সঠিক আদায়ের পরিমাণ প্রদান করুন।' };

    if (amt > cust.outstandingDue) {
      return {
        success: false,
        message: `প্রদত্ত টাকা (${amt}) কাস্টমারের মোট বাকি (৳ ${cust.outstandingDue}) এর চেয়ে বেশি হতে পারে না!`,
      };
    }

    // 1. Deduct from customer due
    cust.outstandingDue -= amt;
    cust.totalPaid += amt;
    this.saveCustomers();

    // 2. Record payment entry
    const receiptNo = `RCT-${Date.now().toString().slice(-6)}`;
    const paymentRecord: BusinessCustomerPayment = {
      id: `PAY-${Date.now().toString().slice(-6)}`,
      businessId: data.businessId,
      customerId: cust.id,
      customerName: cust.name,
      date: new Date().toISOString().split('T')[0],
      amount: amt,
      paymentMethod: data.paymentMethod,
      receiptNo,
      notes: data.notes || 'বকেয়া কিস্তি আদায়',
      recordedBy: data.recordedBy,
    };

    this.customerPayments.unshift(paymentRecord);
    this.savePayments();

    this.logAudit(
      data.businessId,
      data.recordedBy,
      'COLLECT_DUE',
      `কাস্টমার বাকি আদায়: ${cust.name} (${cust.id}), পরিমাণ: ৳ ${amt.toLocaleString()}, রসিদ: ${receiptNo}`
    );

    return {
      success: true,
      message: `সাফল্যের সাথে ৳ ${amt.toLocaleString()} বাকি আদায় ও খতিয়ান সমন্বয় সম্পন্ন হয়েছে! রসিদ নং: ${receiptNo}`,
      payment: paymentRecord,
    };
  }

  // ==========================================
  // EXPENSE & FINANCIAL MANAGEMENT
  // ==========================================
  public getFinancialRecords(businessId: string): BusinessFinancialRecord[] {
    return this.financials.filter((f) => f.businessId === businessId);
  }

  public recordExpense(data: {
    businessId: string;
    category: string;
    amount: number;
    voucherRef?: string;
    description: string;
    recordedBy: string;
  }): { success: boolean; message: string } {
    const amt = Number(data.amount);
    if (isNaN(amt) || amt <= 0) return { success: false, message: 'সঠিক খরচের পরিমাণ প্রদান করুন।' };

    const id = `EXP-${Date.now().toString().slice(-6)}`;
    const newRecord: BusinessFinancialRecord = {
      id,
      businessId: data.businessId,
      date: new Date().toISOString().split('T')[0],
      type: 'EXPENSE',
      category: data.category || 'সাধারণ খরচ',
      amount: amt,
      voucherRef: data.voucherRef || id,
      description: data.description || 'পরিচালন ব্যয়',
      approvalStatus: 'APPROVED',
      recordedBy: data.recordedBy,
    };

    this.financials.unshift(newRecord);
    this.saveFinancials();

    this.logAudit(
      data.businessId,
      data.recordedBy,
      'RECORD_EXPENSE',
      `খরচ এন্ট্রি: ${data.category}, পরিমাণ: ৳ ${amt.toLocaleString()}, বিবরণ: ${data.description}`
    );

    return { success: true, message: 'খরচ সফলভাবে এন্ট্রি ও ব্যালেন্স সমন্বয় হয়েছে।' };
  }

  // ==========================================
  // STAFF & MANAGER MANAGEMENT
  // ==========================================
  public getStaff(businessId: string): BusinessStaff[] {
    return this.staff.filter((s) => s.businessId === businessId);
  }

  public createStaff(data: {
    businessId: string;
    name: string;
    phone: string;
    email?: string;
    loginId?: string;
    password?: string;
    role: 'OWNER' | 'MANAGER' | 'SALES_STAFF' | 'ACCOUNTANT' | 'STOCK_MANAGER' | 'CUSTOM';
    roleTitle?: string;
    allowNoPassword?: boolean;
    permissions: {
      canManageProducts: boolean;
      canMakeSales: boolean;
      canManagePurchases: boolean;
      canManageCustomers: boolean;
      canRecordExpenses: boolean;
      canViewReports: boolean;
      canApproveTransactions: boolean;
    };
    actor: string;
  }): { success: boolean; message: string; staff?: BusinessStaff } {
    if (!data.name.trim()) return { success: false, message: 'কর্মীর নাম আবশ্যক।' };
    if (!data.allowNoPassword && (!data.password || data.password.trim().length < 6)) {
      return { success: false, message: 'নিরাপত্তার জন্য কমপক্ষে ৬ অক্ষরের পাসওয়ার্ড দিন।' };
    }

    const id = `STF-${Date.now().toString().slice(-4)}-${Math.random().toString(36).substring(2, 5).toUpperCase()}`;
    const loginId = data.loginId?.trim() || `${data.name.toLowerCase().replace(/\s+/g, '')}${id.slice(-3)}`;

    const newStaff: BusinessStaff = {
      id,
      businessId: data.businessId,
      name: data.name.trim(),
      phone: data.phone || '',
      email: data.email || '',
      loginId,
      password: data.password ? data.password.trim() : '',
      role: data.role,
      roleTitle: data.roleTitle || this.getRoleTitleDefault(data.role),
      permissions: data.permissions,
      status: 'ACTIVE',
      joinedDate: new Date().toISOString().split('T')[0],
    };

    this.staff.unshift(newStaff);
    this.saveStaff();

    this.logAudit(
      data.businessId,
      data.actor,
      'ADD_STAFF',
      `নতুন কর্মী নিয়োগ: ${newStaff.name} (${newStaff.roleTitle}), Login: ${loginId}`
    );

    return { success: true, message: 'কর্মী সফলভাবে নিয়োগ করা হয়েছে।', staff: newStaff };
  }

  public updateStaffStatus(
    staffId: string,
    status: 'ACTIVE' | 'ON_LEAVE' | 'INACTIVE',
    actor: string
  ): { success: boolean; message: string } {
    const s = this.staff.find((st) => st.id === staffId);
    if (!s) return { success: false, message: 'কর্মী পাওয়া যায়নি।' };

    s.status = status;
    this.saveStaff();
    this.logAudit(s.businessId, actor, 'UPDATE_STAFF', `কর্মী স্থিতি পরিবর্তন: ${s.name} -> ${status}`);
    return { success: true, message: 'কর্মীর অবস্থা সফলভাবে হালনাগাদ করা হয়েছে।' };
  }

  private getRoleTitleDefault(role: string): string {
    switch (role) {
      case 'OWNER':
        return 'ব্যবসার স্বত্বাধিকারী (Owner)';
      case 'MANAGER':
        return 'ব্যবস্থাপক (Manager)';
      case 'SALES_STAFF':
        return 'বিক্রয় প্রতিনিধি (Sales Staff)';
      case 'ACCOUNTANT':
        return 'হিসাবরক্ষক (Accountant)';
      case 'STOCK_MANAGER':
        return 'ইনভেন্টরি ম্যানেজার (Stock Manager)';
      default:
        return 'সহকারী কর্মকর্তা';
    }
  }
}

export const businessService = new BusinessService();
