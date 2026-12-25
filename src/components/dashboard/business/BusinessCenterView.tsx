import React, { useState, useMemo, useEffect } from 'react';
import {
  businessService,
  BusinessEntity,
  BusinessProduct,
  BusinessSale,
  BusinessPurchase,
  BusinessCustomer,
  BusinessSupplier,
  BusinessStaff,
  BusinessFinancialRecord,
  BusinessAuditLog,
} from '../../../services/businessService';
import { Language } from '../../../types/dashboard';
import { formatCurrency } from '../../../utils/formatters';
import { BusinessPublicProfileModal } from './BusinessPublicProfileModal';
import { ModalPortal } from '../../common/ModalPortal';
import {
  Building2,
  TrendingUp,
  Coins,
  PlusCircle,
  Package,
  ShoppingCart,
  Truck,
  Users,
  CreditCard,
  FileText,
  ShieldCheck,
  Search,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Printer,
  ChevronDown,
  UserPlus,
  ArrowRight,
  Eye,
  Share2,
  X,
  Plus,
  Trash2,
  Briefcase,
  HelpCircle,
  Clock,
  Layers,
  ArrowUpRight,
  ArrowDownRight,
  Filter,
} from 'lucide-react';

interface BusinessCenterViewProps {
  lang: Language;
}

type BusinessTab =
  | 'overview'
  | 'products'
  | 'sales'
  | 'purchases'
  | 'customers'
  | 'expenses'
  | 'staff'
  | 'profile'
  | 'reports'
  | 'all_businesses';

export const BusinessCenterView: React.FC<BusinessCenterViewProps> = ({ lang }) => {
  const isBn = lang === 'bn';

  // State
  const [businesses, setBusinesses] = useState<BusinessEntity[]>(() =>
    businessService.getAllBusinesses()
  );
  const [selectedBizId, setSelectedBizId] = useState<string>(() =>
    businesses.length > 0 ? businesses[0].id : ''
  );
  const [activeTab, setActiveTab] = useState<BusinessTab>('overview');

  // Modals
  const [showCreateBizModal, setShowCreateBizModal] = useState(false);
  const [showAddProductModal, setShowAddProductModal] = useState(false);
  const [showCreateSaleModal, setShowCreateSaleModal] = useState(false);
  const [showCreatePurchaseModal, setShowCreatePurchaseModal] = useState(false);
  const [showAddCustomerModal, setShowAddCustomerModal] = useState(false);
  const [showAddSupplierModal, setShowAddSupplierModal] = useState(false);
  const [showAddExpenseModal, setShowAddExpenseModal] = useState(false);
  const [showAddStaffModal, setShowAddStaffModal] = useState(false);
  const [showCollectDueModal, setShowCollectDueModal] = useState(false);
  const [showPublicProfileModal, setShowPublicProfileModal] = useState(false);
  const [viewInvoice, setViewInvoice] = useState<BusinessSale | null>(null);
  const [toastFeedback, setToastFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [confirmReverseSaleId, setConfirmReverseSaleId] = useState<string | null>(null);
  const [confirmDeleteProductId, setConfirmDeleteProductId] = useState<string | null>(null);
  const [confirmDeleteBusinessId, setConfirmDeleteBusinessId] = useState<string | null>(null);
  const [salePaidCustomized, setSalePaidCustomized] = useState(false);

  const showToastFeedback = (text: string, type: 'success' | 'error' = 'success') => {
    setToastFeedback({ type, text });
    setTimeout(() => setToastFeedback(null), 3500);
  };

  // Search & Filter
  const [productSearch, setProductSearch] = useState('');
  const [productCategoryFilter, setProductCategoryFilter] = useState('ALL');
  const [customerSearch, setCustomerSearch] = useState('');

  // Forms State
  const [newBizForm, setNewBizForm] = useState({
    nameBn: '',
    nameEn: '',
    category: 'ডিপার্টমেন্টাল ও রিটেইল',
    businessType: 'সমিতি উদ্যোগ',
    description: '',
    address: '',
    ownerName: 'BBL SOMITI',
    ownerPhone: '',
    ownerNid: '',
    contactPhone: '',
    contactEmail: '',
    initialCapital: 0,
    assignedManager: '',
    bankAccount: '',
    reservePercent: 10,
  });

  const [productForm, setProductForm] = useState({
    name: '',
    sku: '',
    category: 'সাধারণ খাদ্যসামগ্রী',
    unit: 'পিস',
    purchasePrice: 100,
    sellingPrice: 130,
    stockQuantity: 50,
    reorderLevel: 10,
  });

  // POS Sale State
  const [saleForm, setSaleForm] = useState<{
    customerId: string;
    customerName: string;
    customerPhone: string;
    items: { productId: string; quantity: number; unitPrice: number }[];
    discount: number;
    paidAmount: number;
    paymentMethod: 'CASH' | 'BANK' | 'BKASH' | 'DUE';
    salesPerson: string;
    notes: string;
  }>({
    customerId: '',
    customerName: '',
    customerPhone: '',
    items: [],
    discount: 0,
    paidAmount: 0,
    paymentMethod: 'CASH',
    salesPerson: 'ম্যানেজার',
    notes: '',
  });

  // Purchase State
  const [purchaseForm, setPurchaseForm] = useState<{
    supplierId: string;
    supplierName: string;
    voucherNo: string;
    items: { productId: string; quantity: number; unitPrice: number }[];
    paidAmount: number;
    paymentMethod: 'CASH' | 'BANK' | 'BKASH';
  }>({
    supplierId: '',
    supplierName: '',
    voucherNo: '',
    items: [],
    paidAmount: 0,
    paymentMethod: 'CASH',
  });

  // Customer Form
  const [customerForm, setCustomerForm] = useState({
    name: '',
    phone: '',
    address: '',
    notes: '',
  });

  // Supplier Form
  const [supplierForm, setSupplierForm] = useState({
    name: '',
    companyName: '',
    phone: '',
    address: '',
  });

  // Expense Form
  const [expenseForm, setExpenseForm] = useState({
    category: 'দোকান/গোডাউন ভাড়া',
    amount: 0,
    voucherRef: '',
    description: '',
  });

  // Staff Form
  const [staffForm, setStaffForm] = useState<{
    name: string;
    phone: string;
    loginId: string;
    password: string;
    role: 'OWNER' | 'MANAGER' | 'SALES_STAFF' | 'ACCOUNTANT' | 'STOCK_MANAGER' | 'CUSTOM';
    permissions: {
      canManageProducts: boolean;
      canMakeSales: boolean;
      canManagePurchases: boolean;
      canManageCustomers: boolean;
      canRecordExpenses: boolean;
      canViewReports: boolean;
      canApproveTransactions: boolean;
    };
  }>({
    name: '',
    phone: '',
    loginId: '',
    password: '',
    role: 'SALES_STAFF',
    permissions: {
      canManageProducts: false,
      canMakeSales: true,
      canManagePurchases: false,
      canManageCustomers: true,
      canRecordExpenses: false,
      canViewReports: false,
      canApproveTransactions: false,
    },
  });

  // Collect Due Form
  const [dueCollectForm, setDueCollectForm] = useState<{
    customerId: string;
    amount: number;
    paymentMethod: 'CASH' | 'BANK' | 'BKASH';
    notes: string;
  }>({
    customerId: '',
    amount: 0,
    paymentMethod: 'CASH',
    notes: 'বকেয়া কিস্তি পরিশোধ',
  });

  const refreshAll = () => {
    const list = businessService.getAllBusinesses();
    setBusinesses(list);
    if (!list.some((b) => b.id === selectedBizId)) {
      setSelectedBizId(list.length > 0 ? list[0].id : '');
    }
  };

  useEffect(() => {
    const handleSync = () => {
      const list = businessService.getAllBusinesses();
      setBusinesses(list);
      setSelectedBizId((prev) => (list.some((b) => b.id === prev) ? prev : list.length > 0 ? list[0].id : ''));
    };
    window.addEventListener('bbl_cloud_sync_updated', handleSync);
    return () => window.removeEventListener('bbl_cloud_sync_updated', handleSync);
  }, []);

  const selectedBiz = useMemo(() => {
    return businesses.find((b) => b.id === selectedBizId);
  }, [businesses, selectedBizId]);

  // Derived Business Data (strictly isolated)
  const metrics = useMemo(() => {
    if (!selectedBiz) return null;
    return businessService.getBusinessDashboardMetrics(selectedBiz.id);
  }, [selectedBiz, businesses]);

  const products = useMemo(() => {
    if (!selectedBiz) return [];
    return businessService.getProducts(selectedBiz.id);
  }, [selectedBiz, businesses]);

  const sales = useMemo(() => {
    if (!selectedBiz) return [];
    return businessService.getSales(selectedBiz.id);
  }, [selectedBiz, businesses]);

  const purchases = useMemo(() => {
    if (!selectedBiz) return [];
    return businessService.getPurchases(selectedBiz.id);
  }, [selectedBiz, businesses]);

  const customers = useMemo(() => {
    if (!selectedBiz) return [];
    return businessService.getCustomers(selectedBiz.id);
  }, [selectedBiz, businesses]);

  const suppliers = useMemo(() => {
    if (!selectedBiz) return [];
    return businessService.getSuppliers(selectedBiz.id);
  }, [selectedBiz, businesses]);

  const staffList = useMemo(() => {
    if (!selectedBiz) return [];
    return businessService.getStaff(selectedBiz.id);
  }, [selectedBiz, businesses]);

  const expenses = useMemo(() => {
    if (!selectedBiz) return [];
    return businessService.getFinancialRecords(selectedBiz.id);
  }, [selectedBiz, businesses]);

  const auditLogs = useMemo(() => {
    if (!selectedBiz) return [];
    return businessService.getAuditLogs(selectedBiz.id);
  }, [selectedBiz, businesses]);

  // Filtered Products
  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const matchSearch =
        p.name.toLowerCase().includes(productSearch.toLowerCase()) ||
        p.sku.toLowerCase().includes(productSearch.toLowerCase()) ||
        p.category.toLowerCase().includes(productSearch.toLowerCase());
      const matchCategory =
        productCategoryFilter === 'ALL' || p.category === productCategoryFilter;
      return matchSearch && matchCategory;
    });
  }, [products, productSearch, productCategoryFilter]);

  const productCategories = useMemo(() => {
    const set = new Set(products.map((p) => p.category));
    return Array.from(set);
  }, [products]);

  // Filtered Customers
  const filteredCustomers = useMemo(() => {
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(customerSearch.toLowerCase()) ||
        c.phone.includes(customerSearch) ||
        c.id.toLowerCase().includes(customerSearch.toLowerCase())
    );
  }, [customers, customerSearch]);

  // Handlers
  const handleCreateBusiness = (e: React.FormEvent) => {
    e.preventDefault();
    const res = businessService.createBusiness({
      ...newBizForm,
      actor: 'সমিতি কর্তৃপক্ষ',
    });
    if (res.success && res.business) {
      showToastFeedback(res.message, 'success');
      refreshAll();
      setSelectedBizId(res.business.id);
      setShowCreateBizModal(false);
      setActiveTab('overview');
      setNewBizForm({
        nameBn: '',
        nameEn: '',
        category: 'ডিপার্টমেন্টাল ও রিটেইল',
        businessType: 'সমিতি উদ্যোগ',
        description: '',
        address: '',
        ownerName: 'BBL SOMITI',
        ownerPhone: '',
        ownerNid: '',
        contactPhone: '',
        contactEmail: '',
        initialCapital: 0,
        assignedManager: '',
        bankAccount: '',
        reservePercent: 10,
      });
    } else {
      showToastFeedback(res.message, 'error');
    }
  };

  const handleCleanupDemoBusinesses = () => {
    const res = businessService.cleanupDemoAndOrphanData();
    refreshAll();
    showToastFeedback(res.message, 'success');
  };

  const executeDeleteBusiness = () => {
    if (!confirmDeleteBusinessId) return;
    const res = businessService.deleteBusiness(
      confirmDeleteBusinessId,
      'সমিতি কর্তৃপক্ষ'
    );
    setConfirmDeleteBusinessId(null);
    showToastFeedback(res.message, res.success ? 'success' : 'error');
    if (res.success) {
      refreshAll();
      setActiveTab('all_businesses');
    }
  };

  const handleAddProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBiz) return;
    const res = businessService.addProduct({
      businessId: selectedBiz.id,
      ...productForm,
      actor: 'ম্যানেজার',
    });
    if (res.success) {
      showToastFeedback(res.message, 'success');
      refreshAll();
      setShowAddProductModal(false);
      setProductForm({
        name: '',
        sku: '',
        category: 'সাধারণ খাদ্যসামগ্রী',
        unit: 'পিস',
        purchasePrice: 100,
        sellingPrice: 130,
        stockQuantity: 50,
        reorderLevel: 10,
      });
    } else {
      showToastFeedback(res.message, 'error');
    }
  };

  const handleCreateSale = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBiz) return;
    if (saleForm.items.length === 0) {
      showToastFeedback(isBn ? 'অন্তত একটি পণ্য তালিকায় যোগ করুন' : 'Add at least one item', 'error');
      return;
    }
    const res = businessService.createSale({
      businessId: selectedBiz.id,
      ...saleForm,
      salesPerson: saleForm.salesPerson || 'ম্যানেজার / সেলস স্টাফ',
    });
    if (res.success && res.sale) {
      showToastFeedback(res.message, 'success');
      refreshAll();
      setViewInvoice(res.sale);
      setShowCreateSaleModal(false);
      setSalePaidCustomized(false);
      setSaleForm({
        customerId: '',
        customerName: '',
        customerPhone: '',
        items: [],
        discount: 0,
        paidAmount: 0,
        paymentMethod: 'CASH',
        salesPerson: 'ম্যানেজার',
        notes: '',
      });
    } else {
      showToastFeedback(res.message, 'error');
    }
  };

  const handleCreatePurchase = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBiz) return;
    if (purchaseForm.items.length === 0) {
      showToastFeedback(isBn ? 'অন্তত একটি পণ্য নির্বাচন করুন' : 'Add at least one item', 'error');
      return;
    }
    const res = businessService.createPurchase({
      businessId: selectedBiz.id,
      ...purchaseForm,
      recordedBy: 'ম্যানেজার / স্টক ইনচার্জ',
    });
    if (res.success) {
      showToastFeedback(res.message, 'success');
      refreshAll();
      setShowCreatePurchaseModal(false);
      setPurchaseForm({
        supplierId: '',
        supplierName: '',
        voucherNo: '',
        items: [],
        paidAmount: 0,
        paymentMethod: 'CASH',
      });
    } else {
      showToastFeedback(res.message, 'error');
    }
  };

  const handleAddCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBiz) return;
    const res = businessService.createCustomer({
      businessId: selectedBiz.id,
      ...customerForm,
      actor: 'ম্যানেজার',
    });
    if (res.success) {
      showToastFeedback(res.message, 'success');
      refreshAll();
      setShowAddCustomerModal(false);
      setCustomerForm({ name: '', phone: '', address: '', notes: '' });
    } else {
      showToastFeedback(res.message, 'error');
    }
  };

  const handleAddSupplier = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBiz) return;
    const res = businessService.addSupplier({
      businessId: selectedBiz.id,
      ...supplierForm,
      actor: 'ম্যানেজার',
    });
    if (res.success) {
      showToastFeedback(res.message, 'success');
      refreshAll();
      setShowAddSupplierModal(false);
      setSupplierForm({ name: '', companyName: '', phone: '', address: '' });
    } else {
      showToastFeedback(res.message, 'error');
    }
  };

  const handleCollectDue = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBiz) return;
    const res = businessService.collectCustomerDuePayment({
      businessId: selectedBiz.id,
      ...dueCollectForm,
      recordedBy: 'ম্যানেজার (ক্যাশিয়ার)',
    });
    if (res.success) {
      showToastFeedback(res.message, 'success');
      refreshAll();
      setShowCollectDueModal(false);
      setDueCollectForm({ customerId: '', amount: 0, paymentMethod: 'CASH', notes: '' });
    } else {
      showToastFeedback(res.message, 'error');
    }
  };

  const handleAddExpense = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBiz) return;
    const res = businessService.recordExpense({
      businessId: selectedBiz.id,
      ...expenseForm,
      recordedBy: 'ম্যানেজার',
    });
    if (res.success) {
      showToastFeedback(res.message, 'success');
      refreshAll();
      setShowAddExpenseModal(false);
      setExpenseForm({
        category: 'দোকান/গোডাউন ভাড়া',
        amount: 0,
        voucherRef: '',
        description: '',
      });
    } else {
      showToastFeedback(res.message, 'error');
    }
  };

  const handleAddStaff = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBiz) return;
    const res = businessService.createStaff({
      businessId: selectedBiz.id,
      ...staffForm,
      actor: 'সমিতি কর্তৃপক্ষ',
    });
    if (res.success) {
      showToastFeedback(res.message, 'success');
      refreshAll();
      setShowAddStaffModal(false);
      setStaffForm({
        name: '',
        phone: '',
        loginId: '',
        password: '',
        role: 'SALES_STAFF',
        permissions: {
          canManageProducts: false,
          canMakeSales: true,
          canManagePurchases: false,
          canManageCustomers: true,
          canRecordExpenses: false,
          canViewReports: false,
          canApproveTransactions: false,
        },
      });
    } else {
      showToastFeedback(res.message, 'error');
    }
  };

  const handleReverseSale = (saleId: string) => {
    setConfirmReverseSaleId(saleId);
  };

  const executeReverseSale = () => {
    if (!confirmReverseSaleId) return;
    const res = businessService.reverseSale(
      confirmReverseSaleId,
      'সমিতি কর্তৃপক্ষ',
      'কাস্টমার রিটার্ন / ভুল ভাউচার বাতিল'
    );
    setConfirmReverseSaleId(null);
    showToastFeedback(res.message, res.success ? 'success' : 'error');
    if (res.success) {
      refreshAll();
    }
  };

  // Helper for adding sale line item
  const computeSaleGrandTotal = (
    items: { productId: string; quantity: number; unitPrice: number }[],
    discount: number
  ) => {
    const sub = items.reduce((sum, item) => {
      const p = products.find((pr) => pr.id === item.productId);
      const price = item.unitPrice !== undefined ? item.unitPrice : p?.sellingPrice || 0;
      return sum + price * item.quantity;
    }, 0);
    return Math.max(0, sub - (Number(discount) || 0));
  };

  const handleAddSaleLineItem = (productId: string) => {
    const prod = products.find((p) => p.id === productId);
    if (!prod) return;
    const existingIndex = saleForm.items.findIndex((i) => i.productId === productId);
    let nextItems: { productId: string; quantity: number; unitPrice: number }[];
    if (existingIndex >= 0) {
      nextItems = [...saleForm.items];
      nextItems[existingIndex] = {
        ...nextItems[existingIndex],
        quantity: Math.min(prod.stockQuantity, nextItems[existingIndex].quantity + 1),
      };
    } else {
      nextItems = [
        ...saleForm.items,
        { productId: prod.id, quantity: 1, unitPrice: prod.sellingPrice },
      ];
    }
    const nextGrand = computeSaleGrandTotal(nextItems, saleForm.discount);
    setSaleForm({
      ...saleForm,
      items: nextItems,
      paidAmount:
        saleForm.paymentMethod === 'DUE'
          ? 0
          : salePaidCustomized
          ? Math.min(saleForm.paidAmount, nextGrand)
          : nextGrand,
    });
  };

  const handleAddPurchaseLineItem = (productId: string) => {
    const prod = products.find((p) => p.id === productId);
    if (!prod) return;
    const existingIndex = purchaseForm.items.findIndex((i) => i.productId === productId);
    if (existingIndex >= 0) {
      const updated = [...purchaseForm.items];
      updated[existingIndex].quantity += 10;
      setPurchaseForm({ ...purchaseForm, items: updated });
    } else {
      setPurchaseForm({
        ...purchaseForm,
        items: [
          ...purchaseForm.items,
          { productId: prod.id, quantity: 10, unitPrice: prod.purchasePrice },
        ],
      });
    }
  };

  // Sale Subtotal & Total
  const saleSubtotal = saleForm.items.reduce((sum, item) => {
    const p = products.find((pr) => pr.id === item.productId);
    const price = item.unitPrice !== undefined ? item.unitPrice : p?.sellingPrice || 0;
    return sum + price * item.quantity;
  }, 0);
  const saleGrandTotal = Math.max(0, saleSubtotal - (Number(saleForm.discount) || 0));

  // Purchase Subtotal
  const purchaseSubtotal = purchaseForm.items.reduce((sum, item) => {
    return sum + item.quantity * item.unitPrice;
  }, 0);

  // -------------------------------------------------------------
  // RENDER: ZERO BUSINESSES EMPTY STATE
  // -------------------------------------------------------------
  if (businesses.length === 0) {
    return (
      <div className="space-y-6 animate-fadeIn pb-12">
        {/* Header */}
        <div className="p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <span className="text-xs font-mono text-blue-700 font-bold uppercase tracking-widest block">
              BBL SOMITI BUSINESS & PROFILE ENTERPRISE SYSTEM
            </span>
            <h2 className="text-xl sm:text-2xl font-black text-slate-900 font-display mt-0.5">
              {isBn ? 'ব্যবসা ও প্রোফাইল ব্যবস্থাপনা কেন্দ্র' : 'Business & Profile Management System'}
            </h2>
            <p className="text-xs text-slate-500 font-bengali mt-0.5">
              {isBn
                ? 'স্বতন্ত্র বাণিজ্যিক উদ্যোগ, দোকান, প্রজেক্ট, ইনভেন্টরি, সেলস ও কর্মী ব্যবস্থাপনা'
                : 'Independent multi-enterprise management, products, sales, customers & staff'}
            </p>
          </div>

          <button
            onClick={() => setShowCreateBizModal(true)}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-blue-700 to-emerald-600 hover:from-blue-800 hover:to-emerald-700 text-white font-bold text-xs flex items-center gap-2 font-bengali transition-all cursor-pointer shadow-md hover:shadow-lg"
          >
            <PlusCircle className="w-4 h-4" />
            <span>{isBn ? '+ নতুন ব্যবসা তৈরি করুন' : '+ Create New Business'}</span>
          </button>
        </div>

        {/* Empty State Card */}
        <div className="p-10 sm:p-14 rounded-3xl bg-white border border-dashed border-slate-300 text-center max-w-3xl mx-auto space-y-5 shadow-xs">
          <div className="w-20 h-20 rounded-3xl bg-blue-50 border border-blue-100 flex items-center justify-center mx-auto text-blue-700 shadow-inner">
            <Building2 className="w-10 h-10" />
          </div>

          <div className="space-y-2">
            <h3 className="text-xl font-extrabold text-slate-900 font-display">
              {isBn ? 'এখনো কোনো বাণিজ্যিক ব্যবসা তৈরি করা হয়নি' : 'No Business Enterprise Created Yet'}
            </h3>
            <p className="text-xs text-slate-600 font-bengali max-w-lg mx-auto leading-relaxed">
              {isBn
                ? 'BBL SOMITI-এর যেকোনো ব্যবসায়িক প্রতিষ্ঠান, দোকান, কৃষি প্রকল্প, ফার্মেসি বা ট্রেডিং উদ্যোগের আলাদা বিজনেস আইডি, ড্যাশবোর্ড, ইনভেন্টরি, ক্যাশ খতিয়ান ও কর্মী পরিচালনা করতে একটি নতুন ব্যবসা নিবন্ধন করুন।'
                : 'Register an independent enterprise with its own Business ID, profile, products, sales, inventory, customers, and staff.'}
            </p>
          </div>

          <div className="pt-2">
            <button
              onClick={() => setShowCreateBizModal(true)}
              className="px-6 py-3 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold font-bengali shadow-md transition-all cursor-pointer inline-flex items-center gap-2"
            >
              <PlusCircle className="w-5 h-5" />
              <span>{isBn ? '+ প্রথম ব্যবসা তৈরি করে কার্যক্রম শুরু করুন' : '+ Create First Business Enterprise'}</span>
            </button>
          </div>
        </div>

        {/* Create Business Modal */}
        {showCreateBizModal && renderCreateBusinessModal()}
        {toastFeedback && (
          <div
            className={`fixed bottom-6 right-6 z-50 px-5 py-3 rounded-2xl text-white font-bold text-xs shadow-2xl border flex items-center gap-2.5 max-w-md ${
              toastFeedback.type === 'error' ? 'bg-rose-900 border-rose-700' : 'bg-slate-900 border-slate-700'
            }`}
          >
            {toastFeedback.type === 'error' ? (
              <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            )}
            <span>{toastFeedback.text}</span>
          </div>
        )}
      </div>
    );
  }

  // -------------------------------------------------------------
  // RENDER: ACTIVE BUSINESS MANAGEMENT WORKSPACE
  // -------------------------------------------------------------
  return (
    <div className="space-y-6 animate-fadeIn pb-14 font-sans">
      {/* 1. TOP HEADER & BUSINESS SWITCHER */}
      <div className="p-5 sm:p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        {/* Left: Current Active Enterprise Info & Switcher */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3.5">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#0E244D] via-[#103066] to-[#0A1835] text-white flex items-center justify-center font-extrabold text-xl shadow-md border border-blue-900 shrink-0">
            {selectedBiz ? selectedBiz.nameBn.charAt(0) : <Building2 className="w-6 h-6" />}
          </div>

          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-mono px-2 py-0.5 rounded-md bg-blue-100 text-blue-900 font-bold">
                {selectedBiz?.id}
              </span>
              <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 font-bengali border border-emerald-200/70">
                {selectedBiz?.category}
              </span>
              <span className="text-xs font-mono text-slate-500 font-bold">
                {selectedBiz?.businessType}
              </span>
            </div>

            <div className="flex items-center gap-2 mt-1">
              <h2 className="text-xl sm:text-2xl font-black text-slate-900 font-display">
                {selectedBiz?.nameBn}
              </h2>
            </div>
            <p className="text-xs text-slate-500 font-bengali">
              {isBn
                ? `ম্যানেজার: ${selectedBiz?.assignedManager} · শুরু: ${selectedBiz?.createdAt}`
                : `Manager: ${selectedBiz?.assignedManager} · Started: ${selectedBiz?.createdAt}`}
            </p>
          </div>
        </div>

        {/* Right: Switcher Dropdown & Main Actions */}
        <div className="flex items-center gap-2.5 flex-wrap">
          {/* Business Switcher Dropdown */}
          <div className="relative">
            <select
              value={selectedBizId}
              onChange={(e) => {
                setSelectedBizId(e.target.value);
                if (activeTab === 'all_businesses') setActiveTab('overview');
              }}
              className="px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-300 text-xs font-bold text-slate-800 font-bengali cursor-pointer focus:ring-2 focus:ring-blue-500"
            >
              {businesses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.id} — {b.nameBn}
                </option>
              ))}
            </select>
          </div>

          <button
            onClick={() => setShowPublicProfileModal(true)}
            className="px-3.5 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-900 font-bold text-xs flex items-center gap-1.5 font-bengali transition-colors cursor-pointer border border-blue-200"
            title={isBn ? 'পাবলিক প্রোফাইল ও ক্যাটালগ শেয়ার লিংক' : 'Share Public Profile'}
          >
            <Share2 className="w-3.5 h-3.5 text-blue-700" />
            <span>{isBn ? 'শেয়ার প্রোফাইল' : 'Share Profile'}</span>
          </button>

          <button
            onClick={() => setShowCreateBizModal(true)}
            className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs flex items-center gap-1.5 font-bengali transition-all cursor-pointer shadow-xs"
          >
            <PlusCircle className="w-4 h-4" />
            <span>{isBn ? '+ নতুন ব্যবসা' : '+ New Business'}</span>
          </button>
        </div>
      </div>

      {/* 2. NAVIGATION SUB-TABS */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-slate-200 text-xs font-bengali">
        {[
          { id: 'overview' as BusinessTab, labelBn: 'ড্যাশবোর্ড', labelEn: 'Dashboard', icon: TrendingUp },
          { id: 'products' as BusinessTab, labelBn: 'পণ্য ও স্টক', labelEn: 'Products & Stock', icon: Package, badge: products.length },
          { id: 'sales' as BusinessTab, labelBn: 'বিক্রয় ও পিওএস', labelEn: 'Sales & POS', icon: ShoppingCart, badge: sales.length },
          { id: 'purchases' as BusinessTab, labelBn: 'ক্রয় ও সরবরাহ', labelEn: 'Purchases', icon: Truck, badge: purchases.length },
          { id: 'customers' as BusinessTab, labelBn: 'কাস্টমার খতিয়ান', labelEn: 'Customers & Due', icon: Users, badge: customers.length },
          { id: 'expenses' as BusinessTab, labelBn: 'ব্যয় ও আয় হিসাব', labelEn: 'Expenses', icon: CreditCard },
          { id: 'staff' as BusinessTab, labelBn: 'স্টাফ ও ম্যানেজার', labelEn: 'Staff & Roles', icon: Briefcase, badge: staffList.length },
          { id: 'profile' as BusinessTab, labelBn: 'ব্যবসা প্রোফাইল', labelEn: 'Business Profile', icon: Building2 },
          { id: 'reports' as BusinessTab, labelBn: 'রিপোর্ট ও অডিট', labelEn: 'Reports & Audit', icon: FileText },
          { id: 'all_businesses' as BusinessTab, labelBn: 'সকল ব্যবসা', labelEn: 'All Businesses', icon: Layers, badge: businesses.length },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-2 rounded-xl font-bold flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-blue-700 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white'
              }`}
            >
              <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-slate-400'}`} />
              <span>{isBn ? tab.labelBn : tab.labelEn}</span>
              {tab.badge !== undefined && (
                <span
                  className={`px-1.5 py-0.2 text-xs font-mono rounded-full font-bold ${
                    isActive ? 'bg-white text-blue-900' : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* 3. TAB CONTENT ROUTING */}
      {activeTab === 'overview' && renderOverviewTab()}
      {activeTab === 'products' && renderProductsTab()}
      {activeTab === 'sales' && renderSalesTab()}
      {activeTab === 'purchases' && renderPurchasesTab()}
      {activeTab === 'customers' && renderCustomersTab()}
      {activeTab === 'expenses' && renderExpensesTab()}
      {activeTab === 'staff' && renderStaffTab()}
      {activeTab === 'profile' && renderProfileTab()}
      {activeTab === 'reports' && renderReportsTab()}
      {activeTab === 'all_businesses' && renderAllBusinessesTab()}

      {/* MODALS */}
      {showCreateBizModal && renderCreateBusinessModal()}
      {showAddProductModal && renderAddProductModal()}
      {showCreateSaleModal && renderCreateSaleModal()}
      {showCreatePurchaseModal && renderCreatePurchaseModal()}
      {showAddCustomerModal && renderAddCustomerModal()}
      {showAddSupplierModal && renderAddSupplierModal()}
      {showCollectDueModal && renderCollectDueModal()}
      {showAddExpenseModal && renderAddExpenseModal()}
      {showAddStaffModal && renderAddStaffModal()}
      {showPublicProfileModal && selectedBiz && (
        <BusinessPublicProfileModal
          business={selectedBiz}
          products={products}
          lang={lang}
          onClose={() => setShowPublicProfileModal(false)}
        />
      )}
      {viewInvoice && renderInvoiceModal(viewInvoice)}

      {/* Confirm Reverse Sale Modal */}
      {confirmReverseSaleId && (
        <ModalPortal>
        <div className="fixed inset-0 z-[90] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto font-bengali">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-md w-full p-4 sm:p-6 shadow-2xl border border-rose-200 space-y-4 max-h-[93dvh] overflow-y-auto">
            <h3 className="text-sm sm:text-base font-black text-rose-900">
              {isBn ? 'বিক্রয় ভাউচার বাতিল নিশ্চিত করুন' : 'Confirm Sale Reversal'}
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              {isBn
                ? 'আপনি কি নিশ্চিত যে এই বিক্রয় ভাউচারটি বাতিল ও স্টক পুনরুজ্জীবিত করতে চান?'
                : 'Are you sure you want to reverse this sale voucher and restore inventory?'}
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setConfirmReverseSaleId(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
              >
                {isBn ? 'বাতিল' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={executeReverseSale}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
              >
                {isBn ? 'হ্যাঁ, বাতিল করুন' : 'Confirm Reverse'}
              </button>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* Confirm Delete Product Modal */}
      {confirmDeleteProductId && (
        <ModalPortal>
        <div className="fixed inset-0 z-[90] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto font-bengali">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-md w-full p-4 sm:p-6 shadow-2xl border border-rose-200 space-y-4 max-h-[93dvh] overflow-y-auto">
            <h3 className="text-sm sm:text-base font-black text-rose-900">
              {isBn ? 'পণ্য ডিলিট নিশ্চিত করুন' : 'Confirm Product Deletion'}
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              {isBn ? 'আপনি কি নিশ্চিত যে এই পণ্যটি ডিলিট করতে চান?' : 'Delete this product?'}
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setConfirmDeleteProductId(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
              >
                {isBn ? 'না' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => {
                  businessService.deleteProduct(confirmDeleteProductId, 'ম্যানেজার');
                  setConfirmDeleteProductId(null);
                  showToastFeedback(isBn ? 'পণ্য ডিলিট করা হয়েছে।' : 'Product deleted.', 'success');
                  refreshAll();
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
              >
                {isBn ? 'হ্যাঁ, ডিলিট করুন' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* Confirm Delete Business Modal */}
      {confirmDeleteBusinessId && (() => {
        const targetBiz = businesses.find((b) => b.id === confirmDeleteBusinessId);
        return (
          <ModalPortal>
          <div className="fixed inset-0 z-[90] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto font-bengali">
            <div className="bg-white rounded-2xl sm:rounded-3xl max-w-md w-full p-4 sm:p-6 shadow-2xl border border-rose-200 space-y-4 max-h-[93dvh] overflow-y-auto">
              <div className="flex items-center gap-2.5 text-rose-900">
                <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
                <h3 className="text-sm sm:text-base font-black">
                  {isBn ? 'ব্যবসা ও সংশ্লিষ্ট হিসাব অপসারণ' : 'Confirm Business Deletion'}
                </h3>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                {isBn
                  ? `আপনি কি নিশ্চিত যে "${targetBiz?.nameBn || confirmDeleteBusinessId}" (${confirmDeleteBusinessId}) ব্যবসাটি এবং এর অধীনস্থ সকল পণ্য, বিক্রয়, ক্রয় ও স্টাফ রেকর্ড স্থায়ীভাবে মুছে ফেলতে চান?`
                  : `Permanently delete "${targetBiz?.nameBn || confirmDeleteBusinessId}" and all its isolated records?`}
              </p>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteBusinessId(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  {isBn ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="button"
                  onClick={executeDeleteBusiness}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                >
                  {isBn ? 'হ্যাঁ, স্থায়ীভাবে মুছুন' : 'Delete Permanently'}
                </button>
              </div>
            </div>
          </div>
          </ModalPortal>
        );
      })()}

      {/* Toast Feedback Banner */}
      {toastFeedback && (
        <div
          className={`fixed bottom-20 sm:bottom-6 right-4 sm:right-6 z-[75] px-4 sm:px-5 py-2.5 sm:py-3 rounded-2xl text-white font-bold text-xs shadow-2xl border flex items-center gap-2.5 max-w-[90vw] sm:max-w-md ${
            toastFeedback.type === 'error' ? 'bg-rose-900 border-rose-700' : 'bg-slate-900 border-slate-700'
          }`}
        >
          {toastFeedback.type === 'error' ? (
            <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          )}
          <span>{toastFeedback.text}</span>
        </div>
      )}
    </div>
  );

  // -------------------------------------------------------------
  // TAB 1: INDIVIDUAL BUSINESS DASHBOARD (12 FINANCIAL CARDS)
  // -------------------------------------------------------------
  function renderOverviewTab() {
    if (!selectedBiz || !metrics) return null;

    return (
      <div className="space-y-6 animate-fadeIn">
        {/* QUICK ACTION BAR */}
        <div className="p-4 rounded-2xl bg-gradient-to-r from-blue-900 via-blue-950 to-slate-900 text-white flex items-center justify-between flex-wrap gap-2.5 shadow-sm">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold font-bengali text-blue-200">
              {isBn ? 'দ্রুত কার্যক্রম:' : 'Quick Actions:'}
            </span>
          </div>

          <div className="flex items-center gap-2 flex-wrap text-xs font-bengali font-bold">
            <button
              onClick={() => {
                setSalePaidCustomized(false);
                setSaleForm({
                  customerId: '',
                  customerName: '',
                  customerPhone: '',
                  items: [],
                  discount: 0,
                  paidAmount: 0,
                  paymentMethod: 'CASH',
                  salesPerson: 'ম্যানেজার',
                  notes: '',
                });
                setShowCreateSaleModal(true);
              }}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
            >
              <ShoppingCart className="w-3.5 h-3.5" />
              <span>{isBn ? '+ নতুন বিক্রয় (POS)' : '+ New Sale'}</span>
            </button>

            <button
              onClick={() => setShowCreatePurchaseModal(true)}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
            >
              <Truck className="w-3.5 h-3.5" />
              <span>{isBn ? '+ মাল ক্রয় (Stock In)' : '+ Stock In'}</span>
            </button>

            <button
              onClick={() => setShowCollectDueModal(true)}
              className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>{isBn ? '💳 বাকি আদায়' : 'Collect Due'}</span>
            </button>

            <button
              onClick={() => setShowAddExpenseModal(true)}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
            >
              <Coins className="w-3.5 h-3.5" />
              <span>{isBn ? '💸 খরচ এন্ট্রি' : 'Expense'}</span>
            </button>

            <button
              onClick={() => setShowAddProductModal(true)}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Package className="w-3.5 h-3.5" />
              <span>{isBn ? '🏷️ নতুন পণ্য' : 'Product'}</span>
            </button>

            <button
              onClick={() => setShowAddCustomerModal(true)}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>{isBn ? '👤 কাস্টমার' : 'Customer'}</span>
            </button>
          </div>
        </div>

        {/* EXCLUSIVE BUSINESS SUMMARY STRIP: DEPOSIT, EXPENSE & PROFIT */}
        {(() => {
          const allBizTotals = businesses.reduce(
            (acc, b) => {
              const bm = businessService.getBusinessDashboardMetrics(b.id);
              return {
                deposit: acc.deposit + (b.initialCapital || 0),
                expense: acc.expense + (bm.totalExpenses || 0),
                profit: acc.profit + (bm.netProfit || 0),
              };
            },
            { deposit: 0, expense: 0, profit: 0 }
          );

          return (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 font-bengali">
              <div className="p-4 rounded-2xl bg-indigo-50/80 border border-indigo-200 shadow-2xs">
                <span className="text-xs font-bold text-indigo-800 block">
                  {isBn ? 'ব্যবসায় ডিপোজিট করা (মোট মূলধন)' : 'Business Capital Deposited'}
                </span>
                <span className="text-2xl font-black text-indigo-950 font-mono mt-1 block">
                  {formatCurrency(selectedBiz.initialCapital || 0, lang)}
                </span>
                <span className="text-xs text-indigo-700 block mt-0.5">
                  {isBn ? `সকল ব্যবসা মিলিয়ে ডিপোজিট: ${formatCurrency(allBizTotals.deposit, lang)}` : `All businesses: ${formatCurrency(allBizTotals.deposit, lang)}`}
                </span>
              </div>

              <div className="p-4 rounded-2xl bg-rose-50/80 border border-rose-200 shadow-2xs">
                <span className="text-xs font-bold text-rose-800 block">
                  {isBn ? 'ব্যবসার মোট খরচ (পরিচালন ব্যয়)' : 'Business Total Expenses'}
                </span>
                <span className="text-2xl font-black text-rose-900 font-mono mt-1 block">
                  {formatCurrency(metrics.totalExpenses, lang)}
                </span>
                <span className="text-xs text-rose-700 block mt-0.5">
                  {isBn ? `সকল ব্যবসা মিলিয়ে খরচ: ${formatCurrency(allBizTotals.expense, lang)}` : `All businesses: ${formatCurrency(allBizTotals.expense, lang)}`}
                </span>
              </div>

              <div
                className={`p-4 rounded-2xl border shadow-2xs ${
                  metrics.netProfit >= 0
                    ? 'bg-emerald-50/80 border-emerald-200'
                    : 'bg-amber-50/80 border-amber-200'
                }`}
              >
                <span className={`text-xs font-bold block ${metrics.netProfit >= 0 ? 'text-emerald-800' : 'text-amber-900'}`}>
                  {isBn ? 'ব্যবসায় মোট লাভ (নীট লাভ)' : 'Business Total Profit'}
                </span>
                <span className={`text-2xl font-black font-mono mt-1 block ${metrics.netProfit >= 0 ? 'text-emerald-900' : 'text-rose-800'}`}>
                  {formatCurrency(metrics.netProfit, lang)}
                </span>
                <span className={`text-xs block mt-0.5 ${metrics.netProfit >= 0 ? 'text-emerald-700' : 'text-amber-800'}`}>
                  {isBn ? `সকল ব্যবসা মিলিয়ে লাভ: ${formatCurrency(allBizTotals.profit, lang)}` : `All businesses: ${formatCurrency(allBizTotals.profit, lang)}`}
                </span>
              </div>
            </div>
          );
        })()}

        {/* 12 FINANCIAL SUMMARY CARDS */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
          {/* 1. Today's Sales */}
          <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs">
            <span className="text-xs font-bold text-slate-500 block font-bengali">
              {isBn ? "আজকের বিক্রয় (Today's Sales)" : "Today's Sales"}
            </span>
            <span className="text-xl font-black text-blue-900 font-mono mt-1 block">
              {formatCurrency(metrics.todaySales, lang)}
            </span>
            <span className="text-xs text-blue-600 font-bold font-bengali mt-0.5 block">
              {isBn ? 'আজকের মোট অর্ডার' : 'Sales today'}
            </span>
          </div>

          {/* 2. Monthly Sales */}
          <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs">
            <span className="text-xs font-bold text-slate-500 block font-bengali">
              {isBn ? 'চলতি মাসের বিক্রয়' : 'Monthly Sales'}
            </span>
            <span className="text-xl font-black text-indigo-900 font-mono mt-1 block">
              {formatCurrency(metrics.monthlySales, lang)}
            </span>
            <span className="text-xs text-indigo-600 font-bold font-bengali mt-0.5 block">
              {isBn ? 'চলতি ক্যালেন্ডার মাস' : 'Current month'}
            </span>
          </div>

          {/* 3. Total Sales */}
          <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs">
            <span className="text-xs font-bold text-slate-500 block font-bengali">
              {isBn ? 'সর্বমোট বিক্রয় (Total Sales)' : 'Total Sales'}
            </span>
            <span className="text-xl font-black text-slate-900 font-mono mt-1 block">
              {formatCurrency(metrics.totalSales, lang)}
            </span>
            <span className="text-xs text-slate-500 font-bold font-bengali mt-0.5 block">
              {sales.length} {isBn ? 'টি বিক্রয় ইনভয়েস' : 'total sales'}
            </span>
          </div>

          {/* 4. Total Collections */}
          <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs">
            <span className="text-xs font-bold text-slate-500 block font-bengali">
              {isBn ? 'মোট ক্যাশ কালেকশন' : 'Total Collection'}
            </span>
            <span className="text-xl font-black text-emerald-800 font-mono mt-1 block">
              {formatCurrency(metrics.totalCollection, lang)}
            </span>
            <span className="text-xs text-emerald-600 font-bold font-bengali mt-0.5 block">
              {isBn ? 'নগদ আদায় ও বাকি রিসিট' : 'Cash + Due paid'}
            </span>
          </div>

          {/* 5. Outstanding Due */}
          <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs">
            <span className="text-xs font-bold text-slate-500 block font-bengali">
              {isBn ? 'মোট কাস্টমার বাকি (Due)' : 'Outstanding Due'}
            </span>
            <span className="text-xl font-black text-rose-800 font-mono mt-1 block">
              {formatCurrency(metrics.outstandingDue, lang)}
            </span>
            <span className="text-xs text-rose-600 font-bold font-bengali mt-0.5 block">
              {isBn ? 'গ্রাহকদের নিকট প্রাপ্য' : 'Receivable'}
            </span>
          </div>

          {/* 6. Total Expenses */}
          <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs">
            <span className="text-xs font-bold text-slate-500 block font-bengali">
              {isBn ? 'মোট পরিচালন ব্যয়' : 'Total Expenses'}
            </span>
            <span className="text-xl font-black text-rose-900 font-mono mt-1 block">
              {formatCurrency(metrics.totalExpenses, lang)}
            </span>
            <span className="text-xs text-rose-600 font-bold font-bengali mt-0.5 block">
              {expenses.length} {isBn ? 'টি ভাউচার এন্ট্রি' : 'expense records'}
            </span>
          </div>

          {/* 7. Current Stock Value */}
          <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs">
            <span className="text-xs font-bold text-slate-500 block font-bengali">
              {isBn ? 'বর্তমান স্টক মূল্য' : 'Stock Valuation'}
            </span>
            <span className="text-xl font-black text-teal-800 font-mono mt-1 block">
              {formatCurrency(metrics.currentStockValue, lang)}
            </span>
            <span className="text-xs text-teal-600 font-bold font-bengali mt-0.5 block">
              {metrics.totalStockQuantity} {isBn ? 'টি পণ্য স্টকে' : 'units in stock'}
            </span>
          </div>

          {/* 8. Total Products */}
          <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs">
            <span className="text-xs font-bold text-slate-500 block font-bengali">
              {isBn ? 'মোট পণ্য সংখ্যা' : 'Total Products'}
            </span>
            <span className="text-xl font-black text-slate-900 font-mono mt-1 block">
              {metrics.totalProducts} {isBn ? 'টি' : 'Items'}
            </span>
            <span className="text-xs text-amber-600 font-bold font-bengali mt-0.5 block">
              {metrics.lowStockCount > 0
                ? `${metrics.lowStockCount} ${isBn ? 'টি লো-স্টক' : 'low stock'}`
                : isBn ? 'সকল স্টক স্বাভাবিক' : 'Stock normal'}
            </span>
          </div>

          {/* 9. Total Customers */}
          <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs">
            <span className="text-xs font-bold text-slate-500 block font-bengali">
              {isBn ? 'মোট কাস্টমার খতিয়ান' : 'Total Customers'}
            </span>
            <span className="text-xl font-black text-slate-900 font-mono mt-1 block">
              {metrics.totalCustomers} {isBn ? 'জন' : 'Clients'}
            </span>
            <span className="text-xs text-blue-600 font-bold font-bengali mt-0.5 block">
              {isBn ? 'স্বতন্ত্র কাস্টমার অ্যাকাউন্ট' : 'Customer accounts'}
            </span>
          </div>

          {/* 10. Total Purchases */}
          <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs">
            <span className="text-xs font-bold text-slate-500 block font-bengali">
              {isBn ? 'মোট মালামাল ক্রয়' : 'Total Purchases'}
            </span>
            <span className="text-xl font-black text-slate-900 font-mono mt-1 block">
              {formatCurrency(metrics.totalPurchases, lang)}
            </span>
            <span className="text-xs text-slate-500 font-bold font-bengali mt-0.5 block">
              {purchases.length} {isBn ? 'টি চালান ক্রয়' : 'orders'}
            </span>
          </div>

          {/* 11. Business Profit / Loss */}
          <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs">
            <span className="text-xs font-bold text-slate-500 block font-bengali">
              {isBn ? 'ব্যবসায়িক নীট লাভ/ক্ষতি' : 'Business Net Profit'}
            </span>
            <span
              className={`text-xl font-black font-mono mt-1 block ${
                metrics.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {formatCurrency(metrics.netProfit, lang)}
            </span>
            <span className="text-xs text-slate-500 font-bold font-bengali mt-0.5 block">
              {isBn ? 'বিক্রয় - খরচ - ব্যয়' : 'Sales - COGS - Expenses'}
            </span>
          </div>

          {/* 12. Cash & Bank Balance */}
          <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-50 to-teal-50 border border-emerald-200/90 shadow-2xs">
            <span className="text-xs font-bold text-emerald-900 block font-bengali">
              {isBn ? 'ব্যবসায়িক ক্যাশ ব্যালেন্স' : 'Enterprise Cash Balance'}
            </span>
            <span className="text-xl font-black text-emerald-950 font-mono mt-1 block">
              {formatCurrency(metrics.cashBalance, lang)}
            </span>
            <span className="text-xs text-emerald-700 font-bold font-bengali mt-0.5 block">
              {selectedBiz.bankAccount || (isBn ? 'ক্যাশ ইন হ্যান্ড' : 'Cash in Hand')}
            </span>
          </div>
        </div>

        {/* LOW STOCK WARNING ALERT IF ANY */}
        {metrics.lowStockCount > 0 && (
          <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-3 text-xs font-bengali text-amber-900">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
              <span>
                <strong>{isBn ? 'সতর্কতা:' : 'Warning:'}</strong>{' '}
                {isBn
                  ? `${metrics.lowStockCount}টি পণ্যের স্টক নির্ধারিত রিঅর্ডার লেভেলের নিচে নেমে গেছে! অবিলম্বে নতুন চালান ক্রয় করুন।`
                  : `${metrics.lowStockCount} items are running low on stock. Please order new stock.`}
              </span>
            </div>
            <button
              onClick={() => setActiveTab('products')}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold transition-colors cursor-pointer shrink-0"
            >
              {isBn ? 'পণ্য তালিকা দেখুন' : 'View Stock'}
            </button>
          </div>
        )}

        {/* RECENT SALES & RECENT ACTIVITIES */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left (2 Cols): Recent Sales Table */}
          <div className="lg:col-span-2 rounded-3xl bg-white border border-slate-200/90 p-5 sm:p-6 shadow-2xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <ShoppingCart className="w-5 h-5 text-blue-700" />
                <h3 className="text-sm font-extrabold text-slate-900 font-bengali">
                  {isBn ? 'সাম্প্রতিক বিক্রয় ভাউচার' : 'Recent Sales Vouchers'}
                </h3>
              </div>
              <button
                onClick={() => setActiveTab('sales')}
                className="text-xs font-bold text-blue-600 hover:text-blue-800 flex items-center gap-1 font-bengali cursor-pointer"
              >
                <span>{isBn ? 'সকল বিক্রয় দেখুন' : 'View All'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {sales.length === 0 ? (
              <div className="py-12 text-center text-slate-400 text-xs font-bengali space-y-2">
                <ShoppingCart className="w-8 h-8 mx-auto text-slate-300" />
                <p>{isBn ? 'এখনো কোনো বিক্রয় সম্পন্ন হয়নি।' : 'No sales recorded yet.'}</p>
                <button
                  onClick={() => {
                    setSalePaidCustomized(false);
                    setShowCreateSaleModal(true);
                  }}
                  className="px-3.5 py-1.5 rounded-xl bg-blue-600 text-white font-bold text-xs cursor-pointer"
                >
                  {isBn ? '+ প্রথম বিক্রয় করুন' : '+ Make First Sale'}
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto text-xs font-bengali">
                <table className="w-full text-left">
                  <thead>
                    <tr className="border-b border-slate-100 text-slate-400 font-bold text-xs">
                      <th className="pb-2">{isBn ? 'ভাউচার নং' : 'Invoice'}</th>
                      <th className="pb-2">{isBn ? 'তারিখ' : 'Date'}</th>
                      <th className="pb-2">{isBn ? 'কাস্টমার' : 'Customer'}</th>
                      <th className="pb-2 text-right">{isBn ? 'মোট টাকা' : 'Grand Total'}</th>
                      <th className="pb-2 text-right">{isBn ? 'পরিশোধ' : 'Paid'}</th>
                      <th className="pb-2 text-right">{isBn ? 'বাকি' : 'Due'}</th>
                      <th className="pb-2 text-center">{isBn ? 'অ্যাকশন' : 'Action'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {sales.slice(0, 5).map((sale) => (
                      <tr key={sale.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-2.5 font-mono font-bold text-blue-900">{sale.id}</td>
                        <td className="py-2.5 text-slate-500 font-mono">{sale.date}</td>
                        <td className="py-2.5 font-bold text-slate-800">{sale.customerName}</td>
                        <td className="py-2.5 text-right font-mono font-bold text-slate-900">
                          {formatCurrency(sale.grandTotal, lang)}
                        </td>
                        <td className="py-2.5 text-right font-mono text-emerald-700 font-bold">
                          {formatCurrency(sale.paidAmount, lang)}
                        </td>
                        <td className="py-2.5 text-right font-mono text-rose-600 font-bold">
                          {sale.dueAmount > 0 ? formatCurrency(sale.dueAmount, lang) : '-'}
                        </td>
                        <td className="py-2.5 text-center">
                          <button
                            onClick={() => setViewInvoice(sale)}
                            className="p-1 rounded text-blue-600 hover:text-blue-800 hover:bg-blue-50 cursor-pointer"
                            title={isBn ? 'রশিদ দেখুন' : 'View receipt'}
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Right (1 Col): Enterprise Profile Summary */}
          <div className="rounded-3xl bg-white border border-slate-200/90 p-5 sm:p-6 shadow-2xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Building2 className="w-5 h-5 text-emerald-700" />
                <h3 className="text-sm font-extrabold text-slate-900 font-bengali">
                  {isBn ? 'ব্যবসায়িক সংক্ষিপ্ত পরিচিতি' : 'Enterprise Details'}
                </h3>
              </div>
              <button
                onClick={() => setActiveTab('profile')}
                className="text-xs font-bold text-blue-600 hover:text-blue-800 font-bengali cursor-pointer"
              >
                {isBn ? 'সম্পূর্ণ প্রোফাইল' : 'Full Profile'}
              </button>
            </div>

            <div className="space-y-2.5 text-xs font-bengali text-slate-700">
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-400">{isBn ? 'মালিকানা' : 'Owner'}</span>
                <span className="font-bold text-slate-900">{selectedBiz.ownerName}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-400">{isBn ? 'নিযুক্ত ম্যানেজার' : 'Manager'}</span>
                <span className="font-bold text-blue-900">{selectedBiz.assignedManager}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-400">{isBn ? 'প্রাথমিক মূলধন' : 'Initial Capital'}</span>
                <span className="font-bold font-mono text-slate-900">
                  {formatCurrency(selectedBiz.initialCapital, lang)}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-400">{isBn ? 'যোগাযোগ' : 'Contact'}</span>
                <span className="font-mono">{selectedBiz.contactPhone}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-400">{isBn ? 'স্টাফ সংখ্যা' : 'Staff Members'}</span>
                <span className="font-bold">{metrics.staffCount} {isBn ? 'জন' : 'active'}</span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-slate-400">{isBn ? 'সংরক্ষিত রিজার্ভ' : 'Reserve Ratio'}</span>
                <span className="font-bold text-emerald-700">{selectedBiz.reservePercent}%</span>
              </div>
            </div>

            <div className="pt-2">
              <button
                onClick={() => setShowPublicProfileModal(true)}
                className="w-full py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold font-bengali flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Share2 className="w-4 h-4 text-blue-600" />
                <span>{isBn ? 'পাবলিক প্রোফাইল প্রিভিউ ও শেয়ার' : 'Share Public Profile'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // TAB 2: PRODUCTS & INVENTORY MANAGEMENT
  // -------------------------------------------------------------
  function renderProductsTab() {
    return (
      <div className="space-y-5 animate-fadeIn">
        {/* Header & Controls */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-1 max-w-lg">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder={isBn ? 'পণ্যের নাম, SKU বা ক্যাটাগরি সার্চ করুন...' : 'Search product or SKU...'}
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bengali focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {/* Category Filter */}
            <select
              value={productCategoryFilter}
              onChange={(e) => setProductCategoryFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bengali focus:ring-2 focus:ring-blue-500 cursor-pointer"
            >
              <option value="ALL">{isBn ? 'সকল ক্যাটাগরি' : 'All Categories'}</option>
              {productCategories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowCreatePurchaseModal(true)}
              className="px-3.5 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-bold font-bengali flex items-center gap-1.5 transition-colors cursor-pointer border border-blue-200"
            >
              <Truck className="w-4 h-4" />
              <span>{isBn ? 'পণ্য স্টক ইন (ক্রয়)' : 'Stock In'}</span>
            </button>

            <button
              onClick={() => setShowAddProductModal(true)}
              className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold font-bengali flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
            >
              <PlusCircle className="w-4 h-4" />
              <span>{isBn ? '+ নতুন পণ্য যোগ' : '+ Add Product'}</span>
            </button>
          </div>
        </div>

        {/* Product Table */}
        <div className="rounded-3xl bg-white border border-slate-200/90 shadow-2xs overflow-hidden">
          {filteredProducts.length === 0 ? (
            <div className="p-12 text-center text-slate-400 text-xs font-bengali space-y-3">
              <Package className="w-10 h-10 mx-auto text-slate-300" />
              <p className="text-slate-600 font-bold">
                {isBn ? 'এখনো কোনো পণ্য পাওয়া যায়নি।' : 'No products found.'}
              </p>
              <button
                onClick={() => setShowAddProductModal(true)}
                className="px-4 py-2 rounded-xl bg-emerald-700 text-white font-bold text-xs"
              >
                {isBn ? '+ প্রথম পণ্য যোগ করুন' : '+ Add First Product'}
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto text-xs font-bengali">
              <table className="w-full text-left">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-bold text-xs">
                    <th className="py-3 px-4">{isBn ? 'SKU / কোড' : 'SKU'}</th>
                    <th className="py-3 px-4">{isBn ? 'পণ্যের নাম' : 'Product Name'}</th>
                    <th className="py-3 px-4">{isBn ? 'ক্যাটাগরি' : 'Category'}</th>
                    <th className="py-3 px-4 text-right">{isBn ? 'ক্রয়মূল্য' : 'Cost Price'}</th>
                    <th className="py-3 px-4 text-right">{isBn ? 'বিক্রয়মূল্য' : 'Sell Price'}</th>
                    <th className="py-3 px-4 text-center">{isBn ? 'বর্তমান স্টক' : 'Stock Qty'}</th>
                    <th className="py-3 px-4 text-center">{isBn ? 'স্টক স্থিতি' : 'Status'}</th>
                    <th className="py-3 px-4 text-right">{isBn ? 'অ্যাকশন' : 'Action'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredProducts.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 font-mono font-bold text-blue-900">{p.sku}</td>
                      <td className="py-3 px-4 font-bold text-slate-900">
                        {p.name}
                        <span className="text-xs text-slate-400 block font-normal">
                          ID: {p.id} · একক: {p.unit}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-600">{p.category}</td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-slate-600">
                        {formatCurrency(p.purchasePrice, lang)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-blue-900">
                        {formatCurrency(p.sellingPrice, lang)}
                      </td>
                      <td className="py-3 px-4 text-center font-mono font-extrabold text-sm">
                        {p.stockQuantity} {p.unit}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span
                          className={`px-2 py-0.5 rounded-full font-bold text-xs ${
                            p.status === 'IN_STOCK'
                              ? 'bg-emerald-100 text-emerald-800'
                              : p.status === 'LOW_STOCK'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {p.status === 'IN_STOCK'
                            ? isBn ? 'পর্যাপ্ত স্টক' : 'In Stock'
                            : p.status === 'LOW_STOCK'
                            ? isBn ? 'লো-স্টক' : 'Low Stock'
                            : isBn ? 'স্টক শেষ' : 'Out of Stock'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right space-x-1">
                        <button
                          onClick={() => setConfirmDeleteProductId(p.id)}
                          className="p-1 rounded text-rose-600 hover:text-rose-800 hover:bg-rose-50 cursor-pointer"
                          title="Delete"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // TAB 3: SALES & POS MANAGEMENT
  // -------------------------------------------------------------
  function renderSalesTab() {
    return (
      <div className="space-y-5 animate-fadeIn">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 font-bengali">
              {isBn ? 'বিক্রয় ও পিওএস ভাউচার ইতিহাস' : 'Sales & Invoices History'}
            </h3>
            <p className="text-xs text-slate-500 font-bengali">
              {isBn
                ? 'পণ্য বিক্রয়ের সাথে সাথে স্বয়ংক্রিয়ভাবে স্টক হ্রাস ও কাস্টমার বাকি যুক্ত হয়।'
                : 'Inventory automatically updates and balances adjust upon each sale.'}
            </p>
          </div>

          <button
            onClick={() => {
              setSalePaidCustomized(false);
              setSaleForm({
                customerId: '',
                customerName: '',
                customerPhone: '',
                items: [],
                discount: 0,
                paidAmount: 0,
                paymentMethod: 'CASH',
                salesPerson: 'ম্যানেজার',
                notes: '',
              });
              setShowCreateSaleModal(true);
            }}
            className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold font-bengali flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
          >
            <ShoppingCart className="w-4 h-4" />
            <span>{isBn ? '+ নতুন বিক্রয় ভাউচার (POS)' : '+ New Sale'}</span>
          </button>
        </div>

        {/* Sales Table */}
        <div className="rounded-3xl bg-white border border-slate-200/90 shadow-2xs overflow-hidden">
          {sales.length === 0 ? (
            <div className="p-12 text-center text-slate-400 text-xs font-bengali space-y-3">
              <ShoppingCart className="w-10 h-10 mx-auto text-slate-300" />
              <p className="text-slate-600 font-bold">
                {isBn ? 'এখনো কোনো বিক্রয় ভাউচার তৈরি করা হয়নি।' : 'No sales recorded yet.'}
              </p>
              <button
                onClick={() => setShowCreateSaleModal(true)}
                className="px-4 py-2 rounded-xl bg-emerald-700 text-white font-bold text-xs"
              >
                {isBn ? '+ প্রথম বিক্রয় করুন' : '+ Record First Sale'}
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto text-xs font-bengali">
              <table className="w-full text-left">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-bold text-xs">
                    <th className="py-3 px-4">{isBn ? 'ইনভয়েস নং' : 'Invoice'}</th>
                    <th className="py-3 px-4">{isBn ? 'তারিখ' : 'Date'}</th>
                    <th className="py-3 px-4">{isBn ? 'ক্রেতার নাম' : 'Customer'}</th>
                    <th className="py-3 px-4 text-center">{isBn ? 'পণ্য সংখ্যা' : 'Items'}</th>
                    <th className="py-3 px-4 text-right">{isBn ? 'মোট মূল্য' : 'Grand Total'}</th>
                    <th className="py-3 px-4 text-right">{isBn ? 'পরিশোধ' : 'Paid'}</th>
                    <th className="py-3 px-4 text-right">{isBn ? 'বাকি' : 'Due'}</th>
                    <th className="py-3 px-4 text-center">{isBn ? 'পেমেন্ট' : 'Method'}</th>
                    <th className="py-3 px-4 text-center">{isBn ? 'অবস্থা' : 'Status'}</th>
                    <th className="py-3 px-4 text-right">{isBn ? 'অ্যাকশন' : 'Action'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sales.map((sale) => (
                    <tr key={sale.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 font-mono font-bold text-blue-900">{sale.id}</td>
                      <td className="py-3 px-4 text-slate-500 font-mono">{sale.date}</td>
                      <td className="py-3 px-4 font-bold text-slate-900">
                        {sale.customerName}
                        {sale.customerPhone && (
                          <span className="text-xs text-slate-400 block font-mono">
                            {sale.customerPhone}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-center font-mono">
                        {sale.items.reduce((s, i) => s + i.quantity, 0)} টি
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                        {formatCurrency(sale.grandTotal, lang)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-emerald-700">
                        {formatCurrency(sale.paidAmount, lang)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-rose-600">
                        {sale.dueAmount > 0 ? formatCurrency(sale.dueAmount, lang) : '-'}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span className="px-2 py-0.5 rounded text-xs font-bold bg-slate-100 text-slate-700">
                          {sale.paymentMethod}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span
                          className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                            sale.status === 'COMPLETED'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {sale.status === 'COMPLETED'
                            ? isBn ? 'সম্পন্ন' : 'Completed'
                            : isBn ? 'ফেরত/বাতিল' : 'Returned'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right space-x-1 whitespace-nowrap">
                        <button
                          onClick={() => setViewInvoice(sale)}
                          className="px-2 py-1 rounded bg-blue-50 text-blue-700 hover:bg-blue-100 font-bold text-xs cursor-pointer"
                        >
                          {isBn ? 'রশিদ' : 'Invoice'}
                        </button>
                        {sale.status === 'COMPLETED' && (
                          <button
                            onClick={() => handleReverseSale(sale.id)}
                            className="px-2 py-1 rounded bg-rose-50 text-rose-700 hover:bg-rose-100 font-bold text-xs cursor-pointer"
                            title={isBn ? 'ফেরত সমন্বয়' : 'Reverse sale'}
                          >
                            <RotateCcw className="w-3.5 h-3.5 inline mr-0.5" />
                            {isBn ? 'ফেরত' : 'Return'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // TAB 4: PURCHASES & SUPPLIERS
  // -------------------------------------------------------------
  function renderPurchasesTab() {
    return (
      <div className="space-y-6 animate-fadeIn">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 font-bengali">
              {isBn ? 'মালামাল ক্রয় ও স্টক ইন ব্যবস্থাপনা' : 'Purchases & Stock In'}
            </h3>
            <p className="text-xs text-slate-500 font-bengali">
              {isBn
                ? 'সরবরাহকারীদের থেকে মালামাল ক্রয়ের সাথে সাথে গোডাউন স্টক ও খরচ সমন্বয় হয়।'
                : 'Stock in increases inventory quantity and tracks supplier payments.'}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowAddSupplierModal(true)}
              className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold font-bengali flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Truck className="w-4 h-4 text-blue-600" />
              <span>{isBn ? '+ সরবরাহকারী যোগ' : '+ Add Supplier'}</span>
            </button>

            <button
              onClick={() => setShowCreatePurchaseModal(true)}
              className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold font-bengali flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
            >
              <PlusCircle className="w-4 h-4" />
              <span>{isBn ? '+ নতুন চালান ক্রয়' : '+ Record Purchase'}</span>
            </button>
          </div>
        </div>

        {/* Purchase Orders Table */}
        <div className="rounded-3xl bg-white border border-slate-200/90 shadow-2xs overflow-hidden">
          {purchases.length === 0 ? (
            <div className="p-12 text-center text-slate-400 text-xs font-bengali space-y-3">
              <Truck className="w-10 h-10 mx-auto text-slate-300" />
              <p className="text-slate-600 font-bold">
                {isBn ? 'এখনো কোনো মালামাল ক্রয় রেকর্ড নেই।' : 'No purchases recorded yet.'}
              </p>
              <button
                onClick={() => setShowCreatePurchaseModal(true)}
                className="px-4 py-2 rounded-xl bg-blue-700 text-white font-bold text-xs"
              >
                {isBn ? '+ প্রথম চালান ক্রয় করুন' : '+ Add First Purchase'}
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto text-xs font-bengali">
              <table className="w-full text-left">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-bold text-xs">
                    <th className="py-3 px-4">{isBn ? 'ক্রয় আইডি' : 'Purchase ID'}</th>
                    <th className="py-3 px-4">{isBn ? 'তারিখ' : 'Date'}</th>
                    <th className="py-3 px-4">{isBn ? 'সরবরাহকারী' : 'Supplier'}</th>
                    <th className="py-3 px-4">{isBn ? 'ভাউচার নং' : 'Voucher'}</th>
                    <th className="py-3 px-4 text-center">{isBn ? 'মোট আইটেম' : 'Items'}</th>
                    <th className="py-3 px-4 text-right">{isBn ? 'মোট মূল্য' : 'Total Amount'}</th>
                    <th className="py-3 px-4 text-right">{isBn ? 'পরিশোধ' : 'Paid'}</th>
                    <th className="py-3 px-4 text-right">{isBn ? 'বাকি' : 'Due'}</th>
                    <th className="py-3 px-4 text-center">{isBn ? 'পেমেন্ট অবস্থা' : 'Status'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {purchases.map((pur) => (
                    <tr key={pur.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 font-mono font-bold text-blue-900">{pur.id}</td>
                      <td className="py-3 px-4 text-slate-500 font-mono">{pur.date}</td>
                      <td className="py-3 px-4 font-bold text-slate-900">{pur.supplierName}</td>
                      <td className="py-3 px-4 font-mono text-slate-600">{pur.voucherNo}</td>
                      <td className="py-3 px-4 text-center font-mono">
                        {pur.items.reduce((s, i) => s + i.quantity, 0)} টি
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                        {formatCurrency(pur.totalAmount, lang)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-emerald-700">
                        {formatCurrency(pur.paidAmount, lang)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-rose-600">
                        {pur.dueAmount > 0 ? formatCurrency(pur.dueAmount, lang) : '-'}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span
                          className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                            pur.paymentStatus === 'PAID'
                              ? 'bg-emerald-100 text-emerald-800'
                              : pur.paymentStatus === 'PARTIAL'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {pur.paymentStatus === 'PAID'
                            ? isBn ? 'পরিশোধিত' : 'Paid'
                            : pur.paymentStatus === 'PARTIAL'
                            ? isBn ? 'আংশিক' : 'Partial'
                            : isBn ? 'বকেয়া' : 'Due'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // TAB 5: CUSTOMER LEDGER & DUE MANAGEMENT
  // -------------------------------------------------------------
  function renderCustomersTab() {
    return (
      <div className="space-y-5 animate-fadeIn">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder={isBn ? 'কাস্টমারের নাম, ফোন বা আইডি দিয়ে খুঁজুন...' : 'Search customer...'}
              value={customerSearch}
              onChange={(e) => setCustomerSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bengali focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowCollectDueModal(true)}
              className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-xs font-bold font-bengali flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <CreditCard className="w-4 h-4 text-amber-700" />
              <span>{isBn ? '💳 কাস্টমার বাকি আদায়' : 'Collect Due'}</span>
            </button>

            <button
              onClick={() => setShowAddCustomerModal(true)}
              className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold font-bengali flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
            >
              <UserPlus className="w-4 h-4" />
              <span>{isBn ? '+ নতুন কাস্টমার খতিয়ান' : '+ New Customer'}</span>
            </button>
          </div>
        </div>

        {/* Customer Directory Table */}
        <div className="rounded-3xl bg-white border border-slate-200/90 shadow-2xs overflow-hidden">
          {filteredCustomers.length === 0 ? (
            <div className="p-12 text-center text-slate-400 text-xs font-bengali space-y-3">
              <Users className="w-10 h-10 mx-auto text-slate-300" />
              <p className="text-slate-600 font-bold">
                {isBn ? 'এখনো কোনো কাস্টমার খতিয়ান তৈরি করা হয়নি।' : 'No customers enrolled yet.'}
              </p>
              <button
                onClick={() => setShowAddCustomerModal(true)}
                className="px-4 py-2 rounded-xl bg-emerald-700 text-white font-bold text-xs"
              >
                {isBn ? '+ প্রথম কাস্টমার যোগ করুন' : '+ Add First Customer'}
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto text-xs font-bengali">
              <table className="w-full text-left">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-bold text-xs">
                    <th className="py-3 px-4">{isBn ? 'কাস্টমার আইডি' : 'Customer ID'}</th>
                    <th className="py-3 px-4">{isBn ? 'নাম' : 'Name'}</th>
                    <th className="py-3 px-4">{isBn ? 'মোবাইল' : 'Mobile'}</th>
                    <th className="py-3 px-4">{isBn ? 'ঠিকানা' : 'Address'}</th>
                    <th className="py-3 px-4 text-right">{isBn ? 'মোট ক্রয়' : 'Total Purchased'}</th>
                    <th className="py-3 px-4 text-right">{isBn ? 'মোট পরিশোধ' : 'Total Paid'}</th>
                    <th className="py-3 px-4 text-right">{isBn ? 'বর্তমান বাকি' : 'Current Due'}</th>
                    <th className="py-3 px-4 text-center">{isBn ? 'অবস্থা' : 'Status'}</th>
                    <th className="py-3 px-4 text-right">{isBn ? 'অ্যাকশন' : 'Action'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredCustomers.map((cust) => (
                    <tr key={cust.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 font-mono font-bold text-blue-900">{cust.id}</td>
                      <td className="py-3 px-4 font-bold text-slate-900">{cust.name}</td>
                      <td className="py-3 px-4 font-mono text-slate-600">{cust.phone || '-'}</td>
                      <td className="py-3 px-4 text-slate-500">{cust.address || '-'}</td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-slate-800">
                        {formatCurrency(cust.totalPurchased, lang)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-emerald-700">
                        {formatCurrency(cust.totalPaid, lang)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-rose-600">
                        {cust.outstandingDue > 0 ? formatCurrency(cust.outstandingDue, lang) : '৳ ০'}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">
                          {isBn ? 'সক্রিয়' : 'Active'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        {cust.outstandingDue > 0 && (
                          <button
                            onClick={() => {
                              setDueCollectForm({
                                customerId: cust.id,
                                amount: cust.outstandingDue,
                                paymentMethod: 'CASH',
                                notes: 'বকেয়া কিস্তি পরিশোধ',
                              });
                              setShowCollectDueModal(true);
                            }}
                            className="px-2.5 py-1 rounded bg-amber-50 hover:bg-amber-100 text-amber-900 font-bold text-xs border border-amber-300 cursor-pointer"
                          >
                            {isBn ? 'বাকি আদায়' : 'Collect'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // TAB 6: EXPENSES & CASHBOOK RECONCILIATION
  // -------------------------------------------------------------
  function renderExpensesTab() {
    return (
      <div className="space-y-6 animate-fadeIn">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 font-bengali">
              {isBn ? 'ব্যবসায়িক ব্যয় ও ক্যাশ বুক হিসাব' : 'Expenses & Cashbook'}
            </h3>
            <p className="text-xs text-slate-500 font-bengali">
              {isBn
                ? 'দোকান ভাড়া, স্টাফ বেতন, পরিবহন ও পরিচালন খরচ এন্ট্রি এবং ব্যালেন্স খতিয়ান।'
                : 'Operational costs, salaries, rent, and utility expense records.'}
            </p>
          </div>

          <button
            onClick={() => setShowAddExpenseModal(true)}
            className="px-4 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold font-bengali flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
          >
            <Coins className="w-4 h-4" />
            <span>{isBn ? '+ খরচ এন্ট্রি করুন' : '+ Record Expense'}</span>
          </button>
        </div>

        {/* Expenses Table */}
        <div className="rounded-3xl bg-white border border-slate-200/90 shadow-2xs overflow-hidden">
          {expenses.length === 0 ? (
            <div className="p-12 text-center text-slate-400 text-xs font-bengali space-y-3">
              <CreditCard className="w-10 h-10 mx-auto text-slate-300" />
              <p className="text-slate-600 font-bold">
                {isBn ? 'এখনো কোনো খরচ এন্ট্রি করা হয়নি।' : 'No expense records found.'}
              </p>
              <button
                onClick={() => setShowAddExpenseModal(true)}
                className="px-4 py-2 rounded-xl bg-rose-700 text-white font-bold text-xs"
              >
                {isBn ? '+ প্রথম খরচ এন্ট্রি' : '+ Add First Expense'}
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto text-xs font-bengali">
              <table className="w-full text-left">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-bold text-xs">
                    <th className="py-3 px-4">{isBn ? 'ভাউচার আইডি' : 'ID'}</th>
                    <th className="py-3 px-4">{isBn ? 'তারিখ' : 'Date'}</th>
                    <th className="py-3 px-4">{isBn ? 'খরচের খাত / ক্যাটাগরি' : 'Category'}</th>
                    <th className="py-3 px-4">{isBn ? 'বিবরণ' : 'Description'}</th>
                    <th className="py-3 px-4">{isBn ? 'ভাউচার রেফারেন্স' : 'Voucher Ref'}</th>
                    <th className="py-3 px-4 text-right">{isBn ? 'পরিমাণ' : 'Amount'}</th>
                    <th className="py-3 px-4 text-center">{isBn ? 'লিপিবদ্ধকারী' : 'Recorded By'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {expenses.map((exp) => (
                    <tr key={exp.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 font-mono font-bold text-rose-900">{exp.id}</td>
                      <td className="py-3 px-4 text-slate-500 font-mono">{exp.date}</td>
                      <td className="py-3 px-4 font-bold text-slate-800">{exp.category}</td>
                      <td className="py-3 px-4 text-slate-600">{exp.description}</td>
                      <td className="py-3 px-4 font-mono text-slate-500">{exp.voucherRef || '-'}</td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-rose-700">
                        {formatCurrency(exp.amount, lang)}
                      </td>
                      <td className="py-3 px-4 text-center text-slate-500">{exp.recordedBy}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // TAB 7: STAFF & MANAGER MANAGEMENT
  // -------------------------------------------------------------
  function renderStaffTab() {
    return (
      <div className="space-y-6 animate-fadeIn">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 font-bengali">
              {isBn ? 'ব্যবসায়িক কর্মী ও ম্যানেজার ব্যবস্থাপনা' : 'Enterprise Staff & Managers'}
            </h3>
            <p className="text-xs text-slate-500 font-bengali">
              {isBn
                ? 'প্রতিটি স্টাফ শুধুমাত্র নিজের নিযুক্ত ব্যবসার তথ্য ও অনুমোদিত ফিচার দেখতে পাবে।'
                : 'Staff members are strictly isolated and role-permitted per enterprise.'}
            </p>
          </div>

          <button
            onClick={() => setShowAddStaffModal(true)}
            className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold font-bengali flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
          >
            <UserPlus className="w-4 h-4" />
            <span>{isBn ? '+ নতুন কর্মী / ম্যানেজার নিয়োগ' : '+ Appoint Staff'}</span>
          </button>
        </div>

        {/* Staff Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {staffList.length === 0 ? (
            <div className="col-span-full p-12 text-center rounded-3xl bg-white border border-slate-200 text-slate-400 text-xs font-bengali space-y-3">
              <Briefcase className="w-10 h-10 mx-auto text-slate-300" />
              <p className="text-slate-600 font-bold">
                {isBn ? 'এখনো কোনো কর্মী বা ম্যানেজার নিযুক্ত করা হয়নি।' : 'No staff appointed yet.'}
              </p>
              <button
                onClick={() => setShowAddStaffModal(true)}
                className="px-4 py-2 rounded-xl bg-blue-700 text-white font-bold text-xs"
              >
                {isBn ? '+ প্রথম কর্মী নিয়োগ করুন' : '+ Appoint Staff'}
              </button>
            </div>
          ) : (
            staffList.map((st) => (
              <div
                key={st.id}
                className="p-5 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-4 font-bengali"
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-blue-100 text-blue-900 font-extrabold flex items-center justify-center text-lg">
                      {st.name.charAt(0)}
                    </div>
                    <div>
                      <span className="text-xs font-mono text-slate-400 font-bold">{st.id}</span>
                      <h4 className="text-sm font-extrabold text-slate-900">{st.name}</h4>
                      <span className="text-xs font-bold text-blue-700">{st.roleTitle}</span>
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                      st.status === 'ACTIVE'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {st.status === 'ACTIVE' ? (isBn ? 'সক্রিয়' : 'Active') : st.status}
                  </span>
                </div>

                <div className="space-y-1 text-xs text-slate-600 pt-2 border-t border-slate-100">
                  <div className="flex justify-between">
                    <span className="text-slate-400">{isBn ? 'মোবাইল:' : 'Phone:'}</span>
                    <span className="font-mono">{st.phone}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">{isBn ? 'লগইন আইডি:' : 'Login ID:'}</span>
                    <span className="font-mono font-bold text-slate-800">{st.loginId}</span>
                  </div>
                </div>

                {/* Permissions Badges */}
                <div className="pt-2 border-t border-slate-100 space-y-1.5">
                  <span className="text-xs font-bold text-slate-400 uppercase tracking-wider block">
                    {isBn ? 'কার্যকর অনুমতিসমূহ:' : 'Assigned Permissions:'}
                  </span>
                  <div className="flex flex-wrap gap-1 text-xs font-bold">
                    {st.permissions.canMakeSales && (
                      <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800">বিক্রয় (POS)</span>
                    )}
                    {st.permissions.canManageProducts && (
                      <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800">পণ্য ও স্টক</span>
                    )}
                    {st.permissions.canManageCustomers && (
                      <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-800">কাস্টমার খতিয়ান</span>
                    )}
                    {st.permissions.canRecordExpenses && (
                      <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-800">খরচ এন্ট্রি</span>
                    )}
                    {st.permissions.canViewReports && (
                      <span className="px-2 py-0.5 rounded bg-teal-50 text-teal-800">রিপোর্ট দর্শন</span>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // TAB 8: FULL BUSINESS PROFILE & SHARING
  // -------------------------------------------------------------
  function renderProfileTab() {
    if (!selectedBiz) return null;

    return (
      <div className="max-w-4xl mx-auto space-y-6 animate-fadeIn font-bengali">
        <div className="p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-blue-700 to-emerald-600 text-white font-extrabold text-2xl flex items-center justify-center shadow-md">
                {selectedBiz.nameBn.charAt(0)}
              </div>
              <div>
                <span className="text-xs font-mono font-bold text-blue-800 bg-blue-50 px-2.5 py-0.5 rounded-md">
                  {selectedBiz.id}
                </span>
                <h3 className="text-xl font-black text-slate-900 mt-1">{selectedBiz.nameBn}</h3>
                <p className="text-xs text-slate-500 font-mono">{selectedBiz.nameEn}</p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
              <button
                onClick={() => setShowPublicProfileModal(true)}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer shadow-xs"
              >
                <Share2 className="w-4 h-4" />
                <span>{isBn ? 'পাবলিক প্রোফাইল শেয়ার' : 'Share Profile'}</span>
              </button>
              <button
                onClick={() => setConfirmDeleteBusinessId(selectedBiz.id)}
                className="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>{isBn ? 'ব্যবসা মুছুন' : 'Delete Business'}</span>
              </button>
            </div>
          </div>

          {/* Details Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70 space-y-1">
              <span className="text-slate-400 block">{isBn ? 'ক্যাটাগরি' : 'Category'}</span>
              <span className="font-bold text-slate-900 text-sm">{selectedBiz.category}</span>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70 space-y-1">
              <span className="text-slate-400 block">{isBn ? 'বাণিজ্যিক ধরন' : 'Type'}</span>
              <span className="font-bold text-slate-900 text-sm">{selectedBiz.businessType}</span>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70 space-y-1">
              <span className="text-slate-400 block">{isBn ? 'স্বত্বাধিকারী / উদ্যোক্তা' : 'Owner'}</span>
              <span className="font-bold text-slate-900 text-sm">{selectedBiz.ownerName}</span>
              <span className="text-xs font-mono text-slate-500 block">{selectedBiz.ownerPhone}</span>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70 space-y-1">
              <span className="text-slate-400 block">{isBn ? 'নিযুক্ত ব্যবসা ম্যানেজার' : 'Assigned Manager'}</span>
              <span className="font-bold text-blue-900 text-sm">{selectedBiz.assignedManager}</span>
              <span className="text-xs font-mono text-slate-500 block">{selectedBiz.contactPhone}</span>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70 space-y-1">
              <span className="text-slate-400 block">{isBn ? 'প্রাথমিক মূলধন' : 'Initial Capital'}</span>
              <span className="font-extrabold text-slate-900 text-sm font-mono">
                {formatCurrency(selectedBiz.initialCapital, lang)}
              </span>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70 space-y-1">
              <span className="text-slate-400 block">{isBn ? 'সংরক্ষিত রিজার্ভ হার' : 'Reserve Percentage'}</span>
              <span className="font-extrabold text-emerald-700 text-sm">{selectedBiz.reservePercent}%</span>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70 space-y-1 sm:col-span-2">
              <span className="text-slate-400 block">{isBn ? 'ব্যবসার ঠিকানা' : 'Address'}</span>
              <span className="font-bold text-slate-800">{selectedBiz.address || 'পাংশা, রাজবাড়ী'}</span>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70 space-y-1 sm:col-span-2">
              <span className="text-slate-400 block">{isBn ? 'ব্যাংক হিসাব বিবরণ' : 'Bank Account'}</span>
              <span className="font-bold text-slate-800">{selectedBiz.bankAccount || 'ক্যাশ ইন হ্যান্ড (নিজস্ব খতিয়ান)'}</span>
            </div>

            {selectedBiz.description && (
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70 space-y-1 sm:col-span-2">
                <span className="text-slate-400 block">{isBn ? 'বিবরণ ও উদ্দেশ্য' : 'Description'}</span>
                <p className="text-slate-700 leading-relaxed">{selectedBiz.description}</p>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // TAB 9: REPORTS & IMMUTABLE AUDIT TRAIL
  // -------------------------------------------------------------
  function renderReportsTab() {
    if (!selectedBiz || !metrics) return null;

    return (
      <div className="space-y-6 animate-fadeIn font-bengali">
        {/* Profit & Loss Reconciliation Card */}
        <div className="p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
            <FileText className="w-5 h-5 text-blue-700" />
            <h3 className="text-sm font-extrabold text-slate-900">
              {isBn ? 'ব্যবসায়িক লাভ-ক্ষতি বিবরণী (Profit & Loss Statement)' : 'Profit & Loss Statement'}
            </h3>
          </div>

          <div className="space-y-3 text-xs">
            <div className="flex justify-between py-2 border-b border-slate-100">
              <span className="font-bold text-slate-700">{isBn ? '(+) মোট বিক্রয় রাজস্ব (Sales Revenue)' : 'Gross Revenue'}</span>
              <span className="font-bold font-mono text-blue-900">{formatCurrency(metrics.totalSales, lang)}</span>
            </div>

            <div className="flex justify-between py-2 border-b border-slate-100">
              <span className="font-bold text-slate-700">{isBn ? '(-) বিক্রীত পণ্যের ব্যয় (Cost of Goods Sold)' : 'Cost of Goods Sold'}</span>
              <span className="font-bold font-mono text-rose-700">
                {formatCurrency(metrics.totalSales - metrics.grossProfit, lang)}
              </span>
            </div>

            <div className="flex justify-between py-2 border-b border-slate-200 bg-slate-50 px-3 rounded-lg">
              <span className="font-extrabold text-slate-900">{isBn ? '(=) মোট ব্যবসায়িক লাভ (Gross Profit)' : 'Gross Profit'}</span>
              <span className="font-extrabold font-mono text-slate-900">{formatCurrency(metrics.grossProfit, lang)}</span>
            </div>

            <div className="flex justify-between py-2 border-b border-slate-100">
              <span className="font-bold text-slate-700">{isBn ? '(-) পরিচালন ব্যয় ও খরচ (Operating Expenses)' : 'Operating Expenses'}</span>
              <span className="font-bold font-mono text-rose-700">{formatCurrency(metrics.totalExpenses, lang)}</span>
            </div>

            <div className="flex justify-between py-3 rounded-xl bg-emerald-50 px-3 text-emerald-950 font-bold border border-emerald-200">
              <span className="text-sm font-black">{isBn ? '(=) নীট ব্যবসায়িক লাভ/ক্ষতি (Net Profit)' : 'Net Profit'}</span>
              <span className="text-base font-black font-mono">{formatCurrency(metrics.netProfit, lang)}</span>
            </div>
          </div>
        </div>

        {/* Audit Trail */}
        <div className="p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
            <ShieldCheck className="w-5 h-5 text-emerald-700" />
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">
                {isBn ? 'নিরাপত্তা ও অডিট লগ (Audit Trail)' : 'Security Audit Trail'}
              </h3>
              <p className="text-xs text-slate-400">
                {isBn
                  ? 'প্রতিটি বিক্রয়, ক্রয়, পেমেন্ট, খরচ ও স্টক পরিবর্তনের অপরিবর্তনীয় রেকর্ড'
                  : 'Immutable record of every enterprise transaction and activity'}
              </p>
            </div>
          </div>

          {auditLogs.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">{isBn ? 'কোনো অডিট লগ রেকর্ড নেই।' : 'No audit records.'}</p>
          ) : (
            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-start justify-between gap-3 text-xs"
                >
                  <div className="space-y-0.5">
                    <span className="text-xs font-mono px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 font-bold">
                      {log.action}
                    </span>
                    <p className="text-slate-800 font-medium mt-1">{log.details}</p>
                    <span className="text-xs text-slate-400 font-mono">
                      কর্তা: {log.actor} · ID: {log.id}
                    </span>
                  </div>
                  <span className="text-xs font-mono text-slate-400 shrink-0">
                    {new Date(log.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // TAB 10: ALL BUSINESSES DIRECTORY
  // -------------------------------------------------------------
  function renderAllBusinessesTab() {
    return (
      <div className="space-y-5 animate-fadeIn">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-1">
          <div>
            <h3 className="text-sm font-bold text-slate-900 font-bengali">
              {isBn ? 'BBL SOMITI অন্তর্ভুক্ত সকল ব্যবসা তালিকা' : 'All Registered Enterprises'}
            </h3>
            <p className="text-xs text-slate-500 font-bengali">
              {isBn
                ? 'যেকোনো ব্যবসায় ক্লিক করে তার আলাদা ড্যাশবোর্ড ও ইনভেন্টরি পরিচালনা করুন বা অবাঞ্ছিত ব্যবসা অপসারণ করুন।'
                : 'Click any business to open its isolated dashboard or delete unwanted accounts.'}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleCleanupDemoBusinesses}
              className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-xs font-bold font-bengali flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4 text-amber-700" />
              <span>{isBn ? 'ডেমো ডাটা স্ক্যান ও ক্লিন' : 'Clean Demo Data'}</span>
            </button>

            <button
              onClick={() => setShowCreateBizModal(true)}
              className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold font-bengali flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
            >
              <PlusCircle className="w-4 h-4" />
              <span>{isBn ? '+ নতুন ব্যবসা তৈরি' : '+ New Business'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {businesses.map((biz) => {
            const isCurrent = selectedBizId === biz.id;
            const bMetrics = businessService.getBusinessDashboardMetrics(biz.id);

            return (
              <div
                key={biz.id}
                onClick={() => {
                  setSelectedBizId(biz.id);
                  setActiveTab('overview');
                }}
                className={`p-5 rounded-3xl border transition-all cursor-pointer font-bengali space-y-4 ${
                  isCurrent
                    ? 'bg-blue-950 text-white border-blue-800 shadow-md ring-2 ring-blue-500/30'
                    : 'bg-white border-slate-200/90 hover:border-blue-400 shadow-2xs hover:shadow-xs'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-12 h-12 rounded-2xl flex items-center justify-center font-extrabold text-lg shadow-sm ${
                        isCurrent
                          ? 'bg-blue-800 text-white'
                          : 'bg-gradient-to-br from-blue-700 to-emerald-600 text-white'
                      }`}
                    >
                      {biz.nameBn.charAt(0)}
                    </div>
                    <div>
                      <span
                        className={`text-xs font-mono font-bold px-1.5 py-0.5 rounded ${
                          isCurrent ? 'bg-blue-900 text-blue-200' : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {biz.id}
                      </span>
                      <h4 className="text-base font-extrabold mt-0.5 font-display">{biz.nameBn}</h4>
                      <span
                        className={`text-xs block ${isCurrent ? 'text-blue-300' : 'text-slate-500'}`}
                      >
                        {biz.category}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setConfirmDeleteBusinessId(biz.id);
                      }}
                      title={isBn ? 'ব্যবসা ডিলিট করুন' : 'Delete Business'}
                      className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                        isCurrent
                          ? 'text-rose-300 hover:bg-rose-900/60 hover:text-rose-100'
                          : 'text-rose-500 hover:bg-rose-50 hover:text-rose-700'
                      }`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400"></span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-3 border-t border-slate-100/20 text-xs">
                  <div>
                    <span
                      className={`text-xs block ${isCurrent ? 'text-blue-300' : 'text-slate-400'}`}
                    >
                      {isBn ? 'মোট বিক্রয়' : 'Total Sales'}
                    </span>
                    <span className="font-bold font-mono">
                      {formatCurrency(bMetrics.totalSales, lang)}
                    </span>
                  </div>
                  <div>
                    <span
                      className={`text-xs block ${isCurrent ? 'text-blue-300' : 'text-slate-400'}`}
                    >
                      {isBn ? 'ক্যাশ ব্যালেন্স' : 'Cash'}
                    </span>
                    <span className="font-bold font-mono text-emerald-400">
                      {formatCurrency(bMetrics.cashBalance, lang)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 text-xs">
                  <span className={isCurrent ? 'text-blue-300' : 'text-slate-400'}>
                    ম্যানেজার: {biz.assignedManager}
                  </span>
                  <span className="font-bold flex items-center gap-1 text-emerald-400">
                    <span>{isBn ? 'ড্যাশবোর্ড খুলুন' : 'Open'}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // MODAL: CREATE BUSINESS
  // -------------------------------------------------------------
  function renderCreateBusinessModal() {
    return (
      <ModalPortal>
      <div className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-5 bg-slate-950/70 backdrop-blur-xs overflow-y-auto animate-fadeIn font-bengali">
        <div className="bg-white rounded-2xl sm:rounded-3xl shadow-2xl max-w-xl w-full max-h-[93dvh] flex flex-col overflow-hidden border border-slate-200">
          <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-gradient-to-r from-blue-900 to-emerald-800 text-white flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2.5">
              <Building2 className="w-5 h-5 text-emerald-300" />
              <h3 className="text-sm sm:text-base font-extrabold">{isBn ? 'নতুন ব্যবসা তৈরি করুন' : 'Create New Business'}</h3>
            </div>
            <button
              onClick={() => setShowCreateBizModal(false)}
              className="p-1 rounded-full hover:bg-white/10 text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleCreateBusiness} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 text-xs">
            <div>
              <label className="font-bold text-slate-700 block mb-1">
                {isBn ? 'ব্যবসার নাম (বাংলা) *' : 'Business Name (Bangla) *'}
              </label>
              <input
                type="text"
                required
                placeholder="যেমন: BBL ডিপার্টমেন্টাল স্টোর"
                value={newBizForm.nameBn}
                onChange={(e) => setNewBizForm({ ...newBizForm, nameBn: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  {isBn ? 'ব্যবসার নাম (English)' : 'Business Name (English)'}
                </label>
                <input
                  type="text"
                  placeholder="e.g. BBL Departmental Store"
                  value={newBizForm.nameEn}
                  onChange={(e) => setNewBizForm({ ...newBizForm, nameEn: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-blue-500 font-mono"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">{isBn ? 'ক্যাটাগরি' : 'Category'}</label>
                <select
                  value={newBizForm.category}
                  onChange={(e) => setNewBizForm({ ...newBizForm, category: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-blue-500"
                >
                  <option value="ডিপার্টমেন্টাল ও রিটেইল">ডিপার্টমেন্টাল ও রিটেইল শপ</option>
                  <option value="ট্রেডিং ও পাইকারি বাণিজ্য">ট্রেডিং ও পাইকারি বাণিজ্য</option>
                  <option value="কৃষি ও ডেইরি প্রকল্প">কৃষি ও ডেইরি প্রকল্প</option>
                  <option value="ফার্মেসি ও স্বাস্থ্যসেবা">ফার্মেসি ও স্বাস্থ্যসেবা</option>
                  <option value="উৎপাদন ও প্রসেসিং">উৎপাদন ও প্রসেসিং</option>
                  <option value="সার্ভিস ও পরিবহন">সার্ভিস ও পরিবহন</option>
                  <option value="রেস্তোরাঁ ও খাদ্য">রেস্তোরাঁ ও ক্যাফেটেরিয়া</option>
                  <option value="অন্যান্য উদ্যোগ">অন্যান্য উদ্যোগ</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-bold text-slate-700 block mb-1">{isBn ? 'বাণিজ্যিক ধরন' : 'Type'}</label>
                <select
                  value={newBizForm.businessType}
                  onChange={(e) => setNewBizForm({ ...newBizForm, businessType: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-blue-500"
                >
                  <option value="সমিতি উদ্যোগ">সমিতি উদ্যোগ (Somiti Owned)</option>
                  <option value="অংশীদারি প্রকল্প">অংশীদারি প্রকল্প (Partnership)</option>
                  <option value="একমালিকানা">একমালিকানা (Sole Proprietorship)</option>
                  <option value="লিমিটেড কোম্পানি">লিমিটেড কোম্পানি</option>
                </select>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  {isBn ? 'প্রাথমিক মূলধন (টাকা)' : 'Initial Capital'}
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  value={newBizForm.initialCapital}
                  onChange={(e) =>
                    setNewBizForm({ ...newBizForm, initialCapital: Number(e.target.value) })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-mono focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  {isBn ? 'নিযুক্ত ম্যানেজার' : 'Assigned Manager'}
                </label>
                <input
                  type="text"
                  placeholder="ম্যানেজারের নাম"
                  value={newBizForm.assignedManager}
                  onChange={(e) =>
                    setNewBizForm({ ...newBizForm, assignedManager: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  {isBn ? 'যোগাযোগ মোবাইল' : 'Contact Phone'}
                </label>
                <input
                  type="text"
                  placeholder="01712-XXXXXX"
                  value={newBizForm.contactPhone}
                  onChange={(e) =>
                    setNewBizForm({ ...newBizForm, contactPhone: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-mono focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div>
              <label className="font-bold text-slate-700 block mb-1">
                {isBn ? 'ব্যবসার ঠিকানা' : 'Address'}
              </label>
              <input
                type="text"
                placeholder="পাংশা বাজার, রাজবাড়ী"
                value={newBizForm.address}
                onChange={(e) => setNewBizForm({ ...newBizForm, address: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="font-bold text-slate-700 block mb-1">
                {isBn ? 'বিবরণ ও লক্ষ্য' : 'Description'}
              </label>
              <textarea
                rows={2}
                placeholder="ব্যবসা ও কার্যক্রমের সংক্ষিপ্ত বিবরণ..."
                value={newBizForm.description}
                onChange={(e) => setNewBizForm({ ...newBizForm, description: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowCreateBizModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold transition-colors cursor-pointer"
              >
                {isBn ? 'বাতিল' : 'Cancel'}
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold transition-colors cursor-pointer shadow-xs"
              >
                {isBn ? 'ব্যবসা নিবন্ধন করুন' : 'Register Business'}
              </button>
            </div>
          </form>
        </div>
      </div>
      </ModalPortal>
    );
  }

  // -------------------------------------------------------------
  // MODAL: ADD PRODUCT
  // -------------------------------------------------------------
  function renderAddProductModal() {
    return (
      <ModalPortal>
      <div className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-5 bg-slate-950/70 backdrop-blur-xs overflow-y-auto animate-fadeIn font-bengali">
        <div className="bg-white rounded-2xl sm:rounded-3xl shadow-2xl max-w-md w-full max-h-[93dvh] flex flex-col overflow-hidden border border-slate-200">
          <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-gradient-to-r from-blue-900 to-indigo-900 text-white flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2">
              <Package className="w-5 h-5 text-indigo-300" />
              <h3 className="text-sm sm:text-base font-extrabold">{isBn ? 'নতুন পণ্য তালিকায় যুক্ত করুন' : 'Add New Product'}</h3>
            </div>
            <button
              onClick={() => setShowAddProductModal(false)}
              className="p-1 rounded-full hover:bg-white/10 text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleAddProduct} className="p-4 sm:p-6 space-y-3.5 text-xs overflow-y-auto">
            <div>
              <label className="font-bold text-slate-700 block mb-1">
                {isBn ? 'পণ্যের নাম *' : 'Product Name *'}
              </label>
              <input
                type="text"
                required
                placeholder="যেমন: মিনিকেট চাল (২৫ কেজি বস্তা)"
                value={productForm.name}
                onChange={(e) => setProductForm({ ...productForm, name: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  {isBn ? 'SKU / কোড' : 'SKU'}
                </label>
                <input
                  type="text"
                  placeholder="SKU-AUTO"
                  value={productForm.sku}
                  onChange={(e) => setProductForm({ ...productForm, sku: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-mono focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  {isBn ? 'একক (Unit)' : 'Unit'}
                </label>
                <select
                  value={productForm.unit}
                  onChange={(e) => setProductForm({ ...productForm, unit: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-blue-500"
                >
                  <option value="পিস">পিস (Piece)</option>
                  <option value="কেজি">কেজি (Kg)</option>
                  <option value="লিটার">লিটার (Liter)</option>
                  <option value="বস্তা">বস্তা (Bag)</option>
                  <option value="প্যাকেট">প্যাকেট (Packet)</option>
                  <option value="কার্টন">কার্টন (Carton)</option>
                  <option value="মিটার">মিটার (Meter)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  {isBn ? 'ক্রয়মূল্য (টাকা)' : 'Cost Price'}
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  value={productForm.purchasePrice}
                  onChange={(e) =>
                    setProductForm({ ...productForm, purchasePrice: Number(e.target.value) })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-mono focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  {isBn ? 'বিক্রয়মূল্য (টাকা)' : 'Selling Price'}
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  value={productForm.sellingPrice}
                  onChange={(e) =>
                    setProductForm({ ...productForm, sellingPrice: Number(e.target.value) })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-mono focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  {isBn ? 'বর্তমান স্টক পরিমাণ' : 'Stock Quantity'}
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  value={productForm.stockQuantity}
                  onChange={(e) =>
                    setProductForm({ ...productForm, stockQuantity: Number(e.target.value) })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-mono focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  {isBn ? 'সতর্কতা স্তর (Reorder)' : 'Reorder Level'}
                </label>
                <input
                  type="number"
                  min={0}
                  value={productForm.reorderLevel}
                  onChange={(e) =>
                    setProductForm({ ...productForm, reorderLevel: Number(e.target.value) })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-mono focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddProductModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-200 text-slate-800 font-bold cursor-pointer"
              >
                {isBn ? 'বাতিল' : 'Cancel'}
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-emerald-700 text-white font-bold cursor-pointer shadow-xs"
              >
                {isBn ? 'পণ্য সংরক্ষণ করুন' : 'Save Product'}
              </button>
            </div>
          </form>
        </div>
      </div>
      </ModalPortal>
    );
  }

  // -------------------------------------------------------------
  // MODAL: CREATE SALE / POS INVOICE
  // -------------------------------------------------------------
  function renderCreateSaleModal() {
    return (
      <ModalPortal>
      <div className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-5 bg-slate-950/70 backdrop-blur-xs overflow-y-auto animate-fadeIn font-bengali">
        <div className="bg-white rounded-2xl sm:rounded-3xl shadow-2xl max-w-2xl w-full max-h-[93dvh] flex flex-col overflow-hidden border border-slate-200">
          <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-gradient-to-r from-emerald-800 to-blue-900 text-white flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2">
              <ShoppingCart className="w-5 h-5 text-emerald-300" />
              <h3 className="text-sm sm:text-base font-extrabold">{isBn ? 'নতুন বিক্রয় রশিদ (POS Invoice)' : 'New Sale / POS'}</h3>
            </div>
            <button
              onClick={() => setShowCreateSaleModal(false)}
              className="p-1 rounded-full hover:bg-white/10 text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleCreateSale} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 text-xs">
            {/* Customer Selection */}
            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
              <label className="font-bold text-slate-800 block">
                {isBn ? 'ক্রেতা / কাস্টমার নির্বাচন' : 'Customer Selection'}
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  value={saleForm.customerId}
                  onChange={(e) => {
                    const cId = e.target.value;
                    const c = customers.find((cust) => cust.id === cId);
                    setSaleForm({
                      ...saleForm,
                      customerId: cId,
                      customerName: c ? c.name : '',
                      customerPhone: c ? c.phone : '',
                    });
                  }}
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                >
                  <option value="">{isBn ? '-- খুচরা ক্রেতা (Walk-in) --' : '-- Walk-in Customer --'}</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.id}) - বাকি: ৳{c.outstandingDue}
                    </option>
                  ))}
                </select>

                {!saleForm.customerId && (
                  <input
                    type="text"
                    placeholder={isBn ? 'ক্রেতার নাম (ঐচ্ছিক)' : 'Customer Name (Optional)'}
                    value={saleForm.customerName}
                    onChange={(e) => setSaleForm({ ...saleForm, customerName: e.target.value })}
                    className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                  />
                )}
              </div>
            </div>

            {/* Product Quick Picker */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="font-bold text-slate-800">
                  {isBn ? 'পণ্য নির্বাচন করে তালিকায় যোগ করুন:' : 'Pick Products to Add:'}
                </label>
                <span className="text-xs text-slate-400 font-mono">
                  {products.length} {isBn ? 'টি পণ্য উপলব্ধ' : 'products'}
                </span>
              </div>

              {products.length === 0 ? (
                <div className="p-4 rounded-xl bg-amber-50 text-amber-800 text-xs">
                  {isBn
                    ? 'কোনো পণ্য তৈরি করা হয়নি। প্রথমে পণ্য ও স্টক মডিউল থেকে পণ্য যোগ করুন।'
                    : 'No products available. Add products first.'}
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-36 overflow-y-auto p-1 bg-slate-50 rounded-xl border border-slate-200">
                  {products.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleAddSaleLineItem(p.id)}
                      disabled={p.stockQuantity <= 0}
                      className={`p-2 rounded-lg text-left border transition-all cursor-pointer ${
                        p.stockQuantity <= 0
                          ? 'bg-slate-100 text-slate-400 border-slate-200 opacity-60 cursor-not-allowed'
                          : 'bg-white hover:border-blue-500 border-slate-200 text-slate-900 shadow-2xs'
                      }`}
                    >
                      <span className="font-bold block truncate">{p.name}</span>
                      <span className="text-xs text-slate-500 font-mono block">
                        ৳{p.sellingPrice} · স্টক: {p.stockQuantity}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Selected Items Table */}
            <div className="space-y-2">
              <label className="font-bold text-slate-800 block">
                {isBn ? 'নির্বাচিত পণ্য তালিকা' : 'Invoice Line Items'}
              </label>

              {saleForm.items.length === 0 ? (
                <div className="p-4 rounded-xl bg-slate-50 text-center text-slate-400 text-xs">
                  {isBn ? 'উপর থেকে পণ্য নির্বাচন করুন' : 'Click items above to add to invoice'}
                </div>
              ) : (
                <div className="border border-slate-200 rounded-xl overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-100 text-slate-600 font-bold">
                      <tr>
                        <th className="p-2">পণ্য</th>
                        <th className="p-2 text-center">পরিমাণ</th>
                        <th className="p-2 text-right">দর</th>
                        <th className="p-2 text-right">মোট</th>
                        <th className="p-2 text-center">মুছুন</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {saleForm.items.map((item, idx) => {
                        const p = products.find((pr) => pr.id === item.productId);
                        return (
                          <tr key={item.productId}>
                            <td className="p-2 font-bold text-slate-800">{p?.name}</td>
                            <td className="p-2 text-center">
                              <input
                                type="number"
                                min={1}
                                max={p?.stockQuantity || 100}
                                value={item.quantity}
                                onChange={(e) => {
                                  const updated = [...saleForm.items];
                                  updated[idx].quantity = Number(e.target.value) || 1;
                                  const nextGrand = computeSaleGrandTotal(updated, saleForm.discount);
                                  setSaleForm({
                                    ...saleForm,
                                    items: updated,
                                    paidAmount:
                                      saleForm.paymentMethod === 'DUE'
                                        ? 0
                                        : salePaidCustomized
                                        ? Math.min(saleForm.paidAmount, nextGrand)
                                        : nextGrand,
                                  });
                                }}
                                className="w-16 px-1 py-0.5 rounded border text-center font-mono"
                              />
                            </td>
                            <td className="p-2 text-right font-mono">৳{item.unitPrice}</td>
                            <td className="p-2 text-right font-mono font-bold text-blue-900">
                              ৳{item.quantity * item.unitPrice}
                            </td>
                            <td className="p-2 text-center">
                              <button
                                type="button"
                                onClick={() => {
                                  const filtered = saleForm.items.filter(
                                    (i) => i.productId !== item.productId
                                  );
                                  const nextGrand = computeSaleGrandTotal(filtered, saleForm.discount);
                                  setSaleForm({
                                    ...saleForm,
                                    items: filtered,
                                    paidAmount:
                                      saleForm.paymentMethod === 'DUE'
                                        ? 0
                                        : salePaidCustomized
                                        ? Math.min(saleForm.paidAmount, nextGrand)
                                        : nextGrand,
                                  });
                                }}
                                className="text-rose-500 hover:text-rose-700 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Calculations & Payment */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3 font-mono">
              <div className="flex justify-between text-xs">
                <span className="text-slate-600 font-bengali font-bold">উপ-মোট (Subtotal):</span>
                <span className="font-bold">৳ {saleSubtotal.toLocaleString()}</span>
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-600 font-bengali font-bold">ছাড় / ডিসকাউন্ট (৳):</span>
                <input
                  type="number"
                  min={0}
                  value={saleForm.discount}
                  onChange={(e) => {
                    const disc = Number(e.target.value) || 0;
                    const gTotal = Math.max(0, saleSubtotal - disc);
                    setSaleForm({
                      ...saleForm,
                      discount: disc,
                      paidAmount: saleForm.paymentMethod === 'DUE' ? 0 : gTotal,
                    });
                  }}
                  className="w-24 px-2 py-1 rounded border text-right font-mono"
                />
              </div>

              <div className="flex justify-between text-sm font-black text-slate-900 pt-1 border-t border-slate-200">
                <span className="font-bengali">সর্বমোট দেয় টাকা:</span>
                <span className="text-blue-900">৳ {saleGrandTotal.toLocaleString()}</span>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2">
                <div>
                  <label className="text-xs font-bengali font-bold text-slate-700 block mb-1">
                    নগদ আদায় (Paid Amount)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={saleGrandTotal}
                    value={saleForm.paidAmount}
                    onChange={(e) => {
                      setSalePaidCustomized(true);
                      setSaleForm({ ...saleForm, paidAmount: Number(e.target.value) });
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono text-xs font-bold text-emerald-800"
                  />
                </div>

                <div>
                  <label className="text-xs font-bengali font-bold text-slate-700 block mb-1">
                    পেমেন্ট মাধ্যম
                  </label>
                  <select
                    value={saleForm.paymentMethod}
                    onChange={(e) => {
                      const nextMethod = e.target.value as 'CASH' | 'BANK' | 'BKASH' | 'DUE';
                      setSalePaidCustomized(false);
                      setSaleForm({
                        ...saleForm,
                        paymentMethod: nextMethod,
                        paidAmount: nextMethod === 'DUE' ? 0 : saleGrandTotal,
                      });
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-bengali text-xs font-bold"
                  >
                    <option value="CASH">ক্যাশ / নগদ</option>
                    <option value="BKASH">বিকাশ</option>
                    <option value="BANK">ব্যাংক ট্রান্সফার</option>
                    <option value="DUE">বকেয়া / বাকি</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-between text-xs text-rose-600 font-bold font-bengali pt-1">
                <span>অবশিষ্ট বাকি (Customer Due):</span>
                <span className="font-mono">
                  ৳ {Math.max(0, saleGrandTotal - saleForm.paidAmount).toLocaleString()}
                </span>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreateSaleModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-200 text-slate-800 font-bold cursor-pointer"
              >
                {isBn ? 'বাতিল' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={saleForm.items.length === 0}
                className="px-6 py-2 rounded-xl bg-emerald-700 text-white font-bold cursor-pointer shadow-xs disabled:opacity-50"
              >
                {isBn ? 'বিক্রয় নিশ্চিত করুন ও রশিদ দিন' : 'Confirm Sale & Print'}
              </button>
            </div>
          </form>
        </div>
      </div>
      </ModalPortal>
    );
  }

  // -------------------------------------------------------------
  // MODAL: CREATE PURCHASE / STOCK IN
  // -------------------------------------------------------------
  function renderCreatePurchaseModal() {
    return (
      <ModalPortal>
      <div className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-5 bg-slate-950/70 backdrop-blur-xs overflow-y-auto animate-fadeIn font-bengali">
        <div className="bg-white rounded-2xl sm:rounded-3xl shadow-2xl max-w-xl w-full max-h-[93dvh] flex flex-col overflow-hidden border border-slate-200">
          <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-gradient-to-r from-blue-900 to-slate-900 text-white flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2">
              <Truck className="w-5 h-5 text-blue-300" />
              <h3 className="text-sm sm:text-base font-extrabold">{isBn ? 'মাল ক্রয় ও স্টক ইন (Stock In)' : 'Purchase & Stock In'}</h3>
            </div>
            <button
              onClick={() => setShowCreatePurchaseModal(false)}
              className="p-1 rounded-full hover:bg-white/10 text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleCreatePurchase} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-bold text-slate-700 block mb-1">সরবরাহকারী নির্বাচন</label>
                <select
                  value={purchaseForm.supplierId}
                  onChange={(e) => {
                    const sId = e.target.value;
                    const s = suppliers.find((sup) => sup.id === sId);
                    setPurchaseForm({
                      ...purchaseForm,
                      supplierId: sId,
                      supplierName: s ? s.name : '',
                    });
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                >
                  <option value="">-- সাধারণ সরবরাহকারী --</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.companyName})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">চালান / ভাউচার নং</label>
                <input
                  type="text"
                  placeholder="VOU-9821"
                  value={purchaseForm.voucherNo}
                  onChange={(e) => setPurchaseForm({ ...purchaseForm, voucherNo: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
                />
              </div>
            </div>

            {/* Products to Stock In */}
            <div className="space-y-2">
              <label className="font-bold text-slate-800 block">ক্রয়কৃত পণ্য নির্বাচন করুন:</label>
              {products.length === 0 ? (
                <div className="p-4 rounded-xl bg-amber-50 text-amber-800 text-xs">
                  {isBn
                    ? 'কোনো পণ্য তালিকাভুক্ত নেই। প্রথমে পণ্য ও স্টক মডিউল থেকে পণ্য যোগ করুন।'
                    : 'No products found. Please add products first.'}
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-36 overflow-y-auto p-1 bg-slate-50 rounded-xl border border-slate-200">
                  {products.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleAddPurchaseLineItem(p.id)}
                      className="p-2 rounded-lg text-left bg-white border border-slate-200 hover:border-blue-500 cursor-pointer"
                    >
                      <span className="font-bold block truncate">{p.name}</span>
                      <span className="text-xs text-slate-500 font-mono">ক্রয়মূল্য: ৳{p.purchasePrice}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Selected Purchase Items */}
            {purchaseForm.items.length > 0 && (
              <div className="border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 text-slate-600 font-bold">
                    <tr>
                      <th className="p-2">পণ্য</th>
                      <th className="p-2 text-center">পরিমাণ</th>
                      <th className="p-2 text-right">ক্রয় দর</th>
                      <th className="p-2 text-right">মোট</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {purchaseForm.items.map((item, idx) => {
                      const p = products.find((pr) => pr.id === item.productId);
                      return (
                        <tr key={item.productId}>
                          <td className="p-2 font-bold text-slate-800">{p?.name}</td>
                          <td className="p-2 text-center">
                            <input
                              type="number"
                              min={1}
                              value={item.quantity}
                              onChange={(e) => {
                                const updated = [...purchaseForm.items];
                                updated[idx].quantity = Number(e.target.value) || 1;
                                setPurchaseForm({ ...purchaseForm, items: updated });
                              }}
                              className="w-16 px-1 py-0.5 rounded border text-center font-mono"
                            />
                          </td>
                          <td className="p-2 text-right font-mono">
                            <input
                              type="number"
                              min={0}
                              value={item.unitPrice}
                              onChange={(e) => {
                                const updated = [...purchaseForm.items];
                                updated[idx].unitPrice = Number(e.target.value) || 0;
                                setPurchaseForm({ ...purchaseForm, items: updated });
                              }}
                              className="w-20 px-1 py-0.5 rounded border text-right font-mono"
                            />
                          </td>
                          <td className="p-2 text-right font-mono font-bold text-blue-900">
                            ৳{item.quantity * item.unitPrice}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 font-mono space-y-2">
              <div className="flex justify-between font-bold text-sm">
                <span className="font-bengali">মোট ক্রয়মূল্য:</span>
                <span className="text-blue-900">৳ {purchaseSubtotal.toLocaleString()}</span>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="font-bengali font-bold">পরিশোধকৃত টাকা:</span>
                <input
                  type="number"
                  min={0}
                  value={purchaseForm.paidAmount}
                  onChange={(e) =>
                    setPurchaseForm({ ...purchaseForm, paidAmount: Number(e.target.value) })
                  }
                  className="w-28 px-2 py-1 rounded border text-right font-mono font-bold text-emerald-800"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreatePurchaseModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-200 text-slate-800 font-bold cursor-pointer"
              >
                বাতিল
              </button>
              <button
                type="submit"
                disabled={purchaseForm.items.length === 0}
                className="px-5 py-2 rounded-xl bg-blue-700 text-white font-bold cursor-pointer shadow-xs disabled:opacity-50"
              >
                ক্রয় ও স্টক ইন সম্পন্ন করুন
              </button>
            </div>
          </form>
        </div>
      </div>
      </ModalPortal>
    );
  }

  // -------------------------------------------------------------
  // MODAL: ADD CUSTOMER
  // -------------------------------------------------------------
  function renderAddCustomerModal() {
    return (
      <ModalPortal>
      <div className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-5 bg-slate-950/70 backdrop-blur-xs overflow-y-auto animate-fadeIn font-bengali">
        <div className="bg-white rounded-2xl sm:rounded-3xl shadow-2xl max-w-md w-full max-h-[93dvh] flex flex-col overflow-hidden border border-slate-200">
          <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-gradient-to-r from-emerald-800 to-teal-800 text-white flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2">
              <UserPlus className="w-5 h-5 text-emerald-300" />
              <h3 className="text-sm sm:text-base font-extrabold">{isBn ? 'নতুন কাস্টমার অ্যাকাউন্ট' : 'New Customer Account'}</h3>
            </div>
            <button
              onClick={() => setShowAddCustomerModal(false)}
              className="p-1 rounded-full hover:bg-white/10 text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleAddCustomer} className="p-4 sm:p-6 space-y-3.5 text-xs overflow-y-auto">
            <div>
              <label className="font-bold text-slate-700 block mb-1">কাস্টমারের নাম *</label>
              <input
                type="text"
                required
                placeholder="যেমন: হাজী মোঃ শফিকুল ইসলাম"
                value={customerForm.name}
                onChange={(e) => setCustomerForm({ ...customerForm, name: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="font-bold text-slate-700 block mb-1">মোবাইল নম্বর *</label>
              <input
                type="text"
                required
                placeholder="01711-XXXXXX"
                value={customerForm.phone}
                onChange={(e) => setCustomerForm({ ...customerForm, phone: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-mono focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="font-bold text-slate-700 block mb-1">ঠিকানা</label>
              <input
                type="text"
                placeholder="চরঝিকড়ী, পাংশা, রাজবাড়ী"
                value={customerForm.address}
                onChange={(e) => setCustomerForm({ ...customerForm, address: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddCustomerModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-200 text-slate-800 font-bold"
              >
                বাতিল
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-emerald-700 text-white font-bold shadow-xs"
              >
                কাস্টমার সংরক্ষণ করুন
              </button>
            </div>
          </form>
        </div>
      </div>
      </ModalPortal>
    );
  }

  // -------------------------------------------------------------
  // MODAL: ADD SUPPLIER
  // -------------------------------------------------------------
  function renderAddSupplierModal() {
    return (
      <ModalPortal>
      <div className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-5 bg-slate-950/70 backdrop-blur-xs overflow-y-auto animate-fadeIn font-bengali">
        <div className="bg-white rounded-2xl sm:rounded-3xl shadow-2xl max-w-md w-full max-h-[93dvh] flex flex-col overflow-hidden border border-slate-200">
          <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-gradient-to-r from-blue-900 to-indigo-900 text-white flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2">
              <Truck className="w-5 h-5 text-blue-300" />
              <h3 className="text-sm sm:text-base font-extrabold">{isBn ? 'নতুন সরবরাহকারী যোগ' : 'Add New Supplier'}</h3>
            </div>
            <button
              onClick={() => setShowAddSupplierModal(false)}
              className="p-1 rounded-full hover:bg-white/10 text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleAddSupplier} className="p-4 sm:p-6 space-y-3.5 text-xs overflow-y-auto">
            <div>
              <label className="font-bold text-slate-700 block mb-1">সরবরাহকারীর নাম *</label>
              <input
                type="text"
                required
                placeholder="যেমন: মেসার্স রহিম ট্রেডার্স"
                value={supplierForm.name}
                onChange={(e) => setSupplierForm({ ...supplierForm, name: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs"
              />
            </div>

            <div>
              <label className="font-bold text-slate-700 block mb-1">কোম্পানির নাম</label>
              <input
                type="text"
                placeholder="রহিম এগ্রো সাপ্লাই"
                value={supplierForm.companyName}
                onChange={(e) => setSupplierForm({ ...supplierForm, companyName: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs"
              />
            </div>

            <div>
              <label className="font-bold text-slate-700 block mb-1">মোবাইল</label>
              <input
                type="text"
                placeholder="01712-XXXXXX"
                value={supplierForm.phone}
                onChange={(e) => setSupplierForm({ ...supplierForm, phone: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-mono"
              />
            </div>

            <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddSupplierModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-200 text-slate-800 font-bold"
              >
                বাতিল
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-blue-700 text-white font-bold shadow-xs"
              >
                সংরক্ষণ করুন
              </button>
            </div>
          </form>
        </div>
      </div>
      </ModalPortal>
    );
  }

  // -------------------------------------------------------------
  // MODAL: COLLECT DUE PAYMENT
  // -------------------------------------------------------------
  function renderCollectDueModal() {
    const cust = customers.find((c) => c.id === dueCollectForm.customerId);

    return (
      <ModalPortal>
      <div className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-5 bg-slate-950/70 backdrop-blur-xs overflow-y-auto animate-fadeIn font-bengali">
        <div className="bg-white rounded-2xl sm:rounded-3xl shadow-2xl max-w-md w-full max-h-[93dvh] flex flex-col overflow-hidden border border-slate-200">
          <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-gradient-to-r from-amber-600 to-amber-700 text-slate-950 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2">
              <CreditCard className="w-5 h-5 text-slate-950" />
              <h3 className="text-sm sm:text-base font-extrabold">{isBn ? 'কাস্টমার বকেয়া কিস্তি আদায়' : 'Collect Customer Due'}</h3>
            </div>
            <button
              onClick={() => setShowCollectDueModal(false)}
              className="p-1 rounded-full hover:bg-black/10 text-slate-950 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleCollectDue} className="p-4 sm:p-6 space-y-3.5 text-xs overflow-y-auto">
            <div>
              <label className="font-bold text-slate-700 block mb-1">কাস্টমার নির্বাচন করুন *</label>
              <select
                required
                value={dueCollectForm.customerId}
                onChange={(e) => {
                  const cId = e.target.value;
                  const c = customers.find((custo) => custo.id === cId);
                  setDueCollectForm({
                    ...dueCollectForm,
                    customerId: cId,
                    amount: c ? c.outstandingDue : 0,
                  });
                }}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-amber-500"
              >
                <option value="">-- কাস্টমার নির্বাচন করুন --</option>
                {customers
                  .filter((c) => c.outstandingDue > 0)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.id}) — বর্তমান বাকি: ৳ {c.outstandingDue}
                    </option>
                  ))}
              </select>
            </div>

            {cust && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs space-y-1">
                <span className="text-slate-500 block">কাস্টমারের মোট বকেয়া:</span>
                <span className="text-base font-black font-mono text-rose-700">
                  ৳ {cust.outstandingDue.toLocaleString()}
                </span>
              </div>
            )}

            <div>
              <label className="font-bold text-slate-700 block mb-1">আদায়ের পরিমাণ (টাকা) *</label>
              <input
                type="number"
                required
                min={1}
                max={cust?.outstandingDue || 9999999}
                value={dueCollectForm.amount}
                onChange={(e) =>
                  setDueCollectForm({ ...dueCollectForm, amount: Number(e.target.value) })
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-mono font-bold text-slate-900"
              />
            </div>

            <div>
              <label className="font-bold text-slate-700 block mb-1">পেমেন্ট মাধ্যম</label>
              <select
                value={dueCollectForm.paymentMethod}
                onChange={(e) =>
                  setDueCollectForm({
                    ...dueCollectForm,
                    paymentMethod: e.target.value as any,
                  })
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs"
              >
                <option value="CASH">ক্যাশ / নগদ</option>
                <option value="BKASH">বিকাশ</option>
                <option value="BANK">ব্যাংক ডিপোজিট</option>
              </select>
            </div>

            <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCollectDueModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-200 text-slate-800 font-bold"
              >
                বাতিল
              </button>
              <button
                type="submit"
                disabled={!dueCollectForm.customerId || dueCollectForm.amount <= 0}
                className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-slate-950 font-bold shadow-xs disabled:opacity-50"
              >
                আদায় নিশ্চিত করুন ও রশিদ দিন
              </button>
            </div>
          </form>
        </div>
      </div>
      </ModalPortal>
    );
  }

  // -------------------------------------------------------------
  // MODAL: ADD EXPENSE
  // -------------------------------------------------------------
  function renderAddExpenseModal() {
    return (
      <ModalPortal>
      <div className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-5 bg-slate-950/70 backdrop-blur-xs overflow-y-auto animate-fadeIn font-bengali">
        <div className="bg-white rounded-2xl sm:rounded-3xl shadow-2xl max-w-md w-full max-h-[93dvh] flex flex-col overflow-hidden border border-slate-200">
          <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-gradient-to-r from-rose-800 to-rose-900 text-white flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2">
              <Coins className="w-5 h-5 text-rose-300" />
              <h3 className="text-sm sm:text-base font-extrabold">{isBn ? 'ব্যবসায়িক খরচ এন্ট্রি' : 'Record Business Expense'}</h3>
            </div>
            <button
              onClick={() => setShowAddExpenseModal(false)}
              className="p-1 rounded-full hover:bg-white/10 text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleAddExpense} className="p-4 sm:p-6 space-y-3.5 text-xs overflow-y-auto">
            <div>
              <label className="font-bold text-slate-700 block mb-1">খরচের খাত *</label>
              <select
                value={expenseForm.category}
                onChange={(e) => setExpenseForm({ ...expenseForm, category: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs"
              >
                <option value="দোকান/গোডাউন ভাড়া">দোকান/গোডাউন ভাড়া</option>
                <option value="কর্মচারী বেতন ও ভাতা">কর্মচারী বেতন ও ভাতা</option>
                <option value="বিদ্যুৎ ও ইউটিলিটি বিল">বিদ্যুৎ ও ইউটিলিটি বিল</option>
                <option value="মাল পরিবহন ও আনলোডিং">মাল পরিবহন ও আনলোডিং</option>
                <option value="আপ্যায়ন ও স্টেশনারি">আপ্যায়ন ও স্টেশনারি</option>
                <option value="প্যাকেজিং ও ব্যাগ">প্যাকেজিং ও ব্যাগ</option>
                <option value="মেরামত ও রক্ষণাবেক্ষণ">মেরামত ও রক্ষণাবেক্ষণ</option>
                <option value="বিজ্ঞাপন ও প্রচার">বিজ্ঞাপন ও প্রচার</option>
                <option value="বিবিধ পরিচালন খরচ">বিবিধ পরিচালন খরচ</option>
              </select>
            </div>

            <div>
              <label className="font-bold text-slate-700 block mb-1">খরচের পরিমাণ (টাকা) *</label>
              <input
                type="number"
                required
                min={1}
                value={expenseForm.amount}
                onChange={(e) =>
                  setExpenseForm({ ...expenseForm, amount: Number(e.target.value) })
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-mono font-bold text-rose-800"
              />
            </div>

            <div>
              <label className="font-bold text-slate-700 block mb-1">ভাউচার রেফারেন্স / রসিদ নং</label>
              <input
                type="text"
                placeholder="ভাউচার-১০৪"
                value={expenseForm.voucherRef}
                onChange={(e) => setExpenseForm({ ...expenseForm, voucherRef: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs"
              />
            </div>

            <div>
              <label className="font-bold text-slate-700 block mb-1">খরচের বিবরণ</label>
              <textarea
                rows={2}
                placeholder="খরচের বিস্তারিত উদ্দেশ্য..."
                value={expenseForm.description}
                onChange={(e) => setExpenseForm({ ...expenseForm, description: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs"
              />
            </div>

            <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddExpenseModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-200 text-slate-800 font-bold"
              >
                বাতিল
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-rose-700 text-white font-bold shadow-xs"
              >
                খরচ এন্ট্রি সম্পন্ন করুন
              </button>
            </div>
          </form>
        </div>
      </div>
      </ModalPortal>
    );
  }

  // -------------------------------------------------------------
  // MODAL: ADD STAFF
  // -------------------------------------------------------------
  function renderAddStaffModal() {
    return (
      <ModalPortal>
      <div className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-5 bg-slate-950/70 backdrop-blur-xs overflow-y-auto animate-fadeIn font-bengali">
        <div className="bg-white rounded-2xl sm:rounded-3xl shadow-2xl max-w-lg w-full max-h-[93dvh] flex flex-col overflow-hidden border border-slate-200">
          <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-gradient-to-r from-blue-900 to-indigo-900 text-white flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2">
              <UserPlus className="w-5 h-5 text-indigo-300" />
              <h3 className="text-sm sm:text-base font-extrabold">{isBn ? 'নতুন কর্মী / ম্যানেজার নিয়োগ' : 'Appoint Staff / Manager'}</h3>
            </div>
            <button
              onClick={() => setShowAddStaffModal(false)}
              className="p-1 rounded-full hover:bg-white/10 text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleAddStaff} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-3.5 text-xs">
            <div>
              <label className="font-bold text-slate-700 block mb-1">কর্মীর নাম *</label>
              <input
                type="text"
                required
                placeholder="যেমন: মোঃ কামরুল হাসান"
                value={staffForm.name}
                onChange={(e) => setStaffForm({ ...staffForm, name: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-bold text-slate-700 block mb-1">পদবি / ভূমিকা</label>
                <select
                  value={staffForm.role}
                  onChange={(e) => {
                    const r = e.target.value as any;
                    let perms = { ...staffForm.permissions };
                    if (r === 'MANAGER') {
                      perms = {
                        canManageProducts: true,
                        canMakeSales: true,
                        canManagePurchases: true,
                        canManageCustomers: true,
                        canRecordExpenses: true,
                        canViewReports: true,
                        canApproveTransactions: true,
                      };
                    } else if (r === 'SALES_STAFF') {
                      perms = {
                        canManageProducts: false,
                        canMakeSales: true,
                        canManagePurchases: false,
                        canManageCustomers: true,
                        canRecordExpenses: false,
                        canViewReports: false,
                        canApproveTransactions: false,
                      };
                    }
                    setStaffForm({ ...staffForm, role: r, permissions: perms });
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs"
                >
                  <option value="MANAGER">ব্যবস্থাপক (Manager)</option>
                  <option value="SALES_STAFF">বিক্রয় প্রতিনিধি (Sales Staff)</option>
                  <option value="ACCOUNTANT">হিসাবরক্ষক (Accountant)</option>
                  <option value="STOCK_MANAGER">স্টক ম্যানেজার (Stock Manager)</option>
                  <option value="CUSTOM">কাস্টম কর্মী</option>
                </select>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">মোবাইল</label>
                <input
                  type="text"
                  placeholder="01712-XXXXXX"
                  value={staffForm.phone}
                  onChange={(e) => setStaffForm({ ...staffForm, phone: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-bold text-slate-700 block mb-1">লগইন আইডি</label>
                <input
                  type="text"
                  placeholder="staff01"
                  value={staffForm.loginId}
                  onChange={(e) => setStaffForm({ ...staffForm, loginId: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-mono"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">পাসওয়ার্ড</label>
                <input
                  type="password"
                  value={staffForm.password}
                  onChange={(e) => setStaffForm({ ...staffForm, password: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-mono"
                />
              </div>
            </div>

            {/* Permissions Checkboxes */}
            <div className="space-y-2 pt-2 border-t border-slate-100">
              <label className="font-bold text-slate-800 block">অনুমোদিত ফিচার ও দায়িত্ব:</label>
              <div className="space-y-1.5">
                {[
                  { key: 'canMakeSales', label: 'বিক্রয় ও পিওএস ভাউচার তৈরি' },
                  { key: 'canManageProducts', label: 'পণ্য যোগ, এডিট ও স্টক পরিবর্তন' },
                  { key: 'canManagePurchases', label: 'মালামাল ক্রয় ও স্টক ইন' },
                  { key: 'canManageCustomers', label: 'কাস্টমার অ্যাকাউন্ট ও বাকি আদায়' },
                  { key: 'canRecordExpenses', label: 'দৈনন্দিন খরচ এন্ট্রি' },
                  { key: 'canViewReports', label: 'লাভ-ক্ষতি ও আর্থিক রিপোর্ট দর্শন' },
                ].map((item) => (
                  <label key={item.key} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={(staffForm.permissions as any)[item.key]}
                      onChange={(e) =>
                        setStaffForm({
                          ...staffForm,
                          permissions: {
                            ...staffForm.permissions,
                            [item.key]: e.target.checked,
                          },
                        })
                      }
                      className="rounded text-blue-600 focus:ring-blue-500"
                    />
                    <span className="text-slate-700">{item.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddStaffModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-200 text-slate-800 font-bold"
              >
                বাতিল
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-blue-700 text-white font-bold shadow-xs"
              >
                কর্মী নিয়োগ সম্পন্ন করুন
              </button>
            </div>
          </form>
        </div>
      </div>
      </ModalPortal>
    );
  }

  // -------------------------------------------------------------
  // MODAL: PRINTABLE INVOICE PREVIEW
  // -------------------------------------------------------------
  function renderInvoiceModal(sale: BusinessSale) {
    return (
      <ModalPortal>
      <div className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-5 bg-slate-950/70 backdrop-blur-xs overflow-y-auto print:static print:bg-white print:p-0 animate-fadeIn font-bengali">
        <div className="bg-white rounded-2xl sm:rounded-3xl shadow-2xl max-w-lg w-full max-h-[93dvh] flex flex-col overflow-hidden border border-slate-200 print:max-h-none print:shadow-none print:border-none print:rounded-none">
          <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-slate-900 text-white flex items-center justify-between shrink-0 print:hidden">
            <div className="flex items-center gap-2">
              <FileText className="w-5 h-5 text-blue-300" />
              <h3 className="text-sm font-extrabold">{isBn ? 'বিক্রয় মেমো / ক্যাশ মেমো' : 'Sales Receipt'}</h3>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => window.print()}
                className="p-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>প্রিন্ট</span>
              </button>
              <button
                onClick={() => setViewInvoice(null)}
                className="p-1 rounded-full hover:bg-white/10 text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="p-4 sm:p-6 space-y-4 text-xs font-mono overflow-y-auto print:overflow-visible print:p-2">
            <div className="text-center space-y-1 pb-3 border-b border-dashed border-slate-300">
              <h4 className="text-base font-black font-display text-slate-900">{selectedBiz?.nameBn}</h4>
              <p className="text-xs text-slate-500 font-bengali">
                BBL SOMITI বহুমুখী সমবায় সমিতি অঙ্গপ্রতিষ্ঠান
              </p>
              <p className="text-xs text-slate-500">{selectedBiz?.address}</p>
              <p className="text-xs text-slate-600">মোবাইল: {selectedBiz?.contactPhone}</p>
            </div>

            <div className="flex justify-between text-xs">
              <div>
                <span className="text-slate-400 block">ইনভয়েস: {sale.id}</span>
                <span className="font-bold text-slate-800">ক্রেতা: {sale.customerName}</span>
              </div>
              <div className="text-right">
                <span className="text-slate-400 block">তারিখ: {sale.date}</span>
                <span className="text-slate-600">বিক্রেতা: {sale.salesPerson}</span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-y border-dashed border-slate-300 py-2">
                <thead>
                  <tr className="text-slate-500 border-b border-slate-100">
                    <th className="py-1">বিবরণ</th>
                    <th className="py-1 text-center">পরিমাণ</th>
                    <th className="py-1 text-right">দর</th>
                    <th className="py-1 text-right">টাকা</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sale.items.map((i) => (
                    <tr key={i.productId}>
                      <td className="py-1 font-bold text-slate-800">{i.productName}</td>
                      <td className="py-1 text-center">{i.quantity}</td>
                      <td className="py-1 text-right">৳{i.unitPrice}</td>
                      <td className="py-1 text-right font-bold">৳{i.totalPrice}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="space-y-1 text-xs pt-1">
              <div className="flex justify-between">
                <span>উপ-মোট:</span>
                <span>৳ {sale.subtotal.toLocaleString()}</span>
              </div>
              {sale.discount > 0 && (
                <div className="flex justify-between text-slate-500">
                  <span>ডিসকাউন্ট:</span>
                  <span>- ৳ {sale.discount.toLocaleString()}</span>
                </div>
              )}
              <div className="flex justify-between font-black text-sm text-slate-900 pt-1 border-t border-slate-200">
                <span>মোট বিল:</span>
                <span>৳ {sale.grandTotal.toLocaleString()}</span>
              </div>
              <div className="flex justify-between text-emerald-700 font-bold">
                <span>নগদ পরিশোধ:</span>
                <span>৳ {sale.paidAmount.toLocaleString()}</span>
              </div>
              {sale.dueAmount > 0 && (
                <div className="flex justify-between text-rose-600 font-bold">
                  <span>অবশিষ্ট বাকি:</span>
                  <span>৳ {sale.dueAmount.toLocaleString()}</span>
                </div>
              )}
            </div>

            <div className="text-center pt-4 border-t border-dashed border-slate-300 text-xs text-slate-400 font-bengali">
              ধন্যবাদ! আবার আসবেন। কম্পিউটার জেনারেটেড রসিদ।
            </div>
          </div>
        </div>
      </div>
      </ModalPortal>
    );
  }
};
