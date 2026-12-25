import { PartnerLifecycleRequest, LifecycleRequestType } from '../types/partnerApplication';
import { partnerService, PartnerRecord } from './partnerService';
import { memberService } from './memberService';
import { PaymentMethod } from '../types/member';
import { emitLocalStorageMutation } from '../utils/cloudSyncBus';

const STORAGE_LIFECYCLE_REQUESTS = 'bbl_partner_lifecycle_requests_v1';

class PartnerLifecycleRepository {
  private requests: PartnerLifecycleRequest[] = [];

  constructor() {
    this.load();
    if (typeof window !== 'undefined') {
      window.addEventListener('bbl_cloud_sync_updated', () => {
        this.load();
      });
    }
  }

  private load() {
    try {
      const data = localStorage.getItem(STORAGE_LIFECYCLE_REQUESTS);
      this.requests = data ? JSON.parse(data) : [];
    } catch {
      this.requests = [];
    }
  }

  private save() {
    try {
      localStorage.setItem(STORAGE_LIFECYCLE_REQUESTS, JSON.stringify(this.requests));
      emitLocalStorageMutation(STORAGE_LIFECYCLE_REQUESTS);
    } catch (e) {
      console.error('Failed to save lifecycle requests:', e);
    }
  }

  public getAllRequests(): PartnerLifecycleRequest[] {
    return [...this.requests];
  }

  public getRequestsByPartner(partnerId: string): PartnerLifecycleRequest[] {
    const clean = partnerId.trim().toLowerCase();
    return this.requests.filter((r) => r.partnerId.toLowerCase() === clean);
  }

  public getRequestById(id: string): PartnerLifecycleRequest | undefined {
    return this.requests.find((r) => r.id === id);
  }

  // 1. Submit Additional Investment Request
  public submitAdditionalInvestment(params: {
    partnerId: string;
    amount: number;
    paymentMethod: PaymentMethod;
    transactionReference: string;
    evidenceUrl?: string;
    reason: string;
  }): { success: boolean; message: string; request?: PartnerLifecycleRequest } {
    const partner = partnerService.getPartnerById(params.partnerId);
    if (!partner) return { success: false, message: 'অংশীদার রেকর্ড পাওয়া যায়নি।' };

    if (params.amount <= 0) return { success: false, message: 'বিনিয়োগের পরিমাণ ০ টাকার বেশি হতে হবে।' };

    const req: PartnerLifecycleRequest = {
      id: `REQ-INV-${Date.now().toString().slice(-6)}`,
      partnerId: partner.id,
      partnerName: partner.partnerName,
      partnerCode: partner.partnerCode,
      type: 'ADDITIONAL_INVESTMENT',
      status: 'PENDING',
      requestedAmount: params.amount,
      reason: params.reason || 'অতিরিক্ত মূলধন বিনিয়োগ জমা',
      payload: {
        paymentMethod: params.paymentMethod,
        transactionReference: params.transactionReference,
        evidenceUrl: params.evidenceUrl,
      },
      supportingDocuments: params.evidenceUrl ? [params.evidenceUrl] : [],
      submittedAt: new Date().toISOString(),
    };

    this.requests.unshift(req);
    this.save();
    return { success: true, message: 'অতিরিক্ত মূলধন জমার অনুরোধ দাখিল হয়েছে। কর্তৃপক্ষ যাচাই করে অনুমোদন করবেন।', request: req };
  }

  // 2. Submit Capital Withdrawal Request
  public submitCapitalWithdrawal(params: {
    partnerId: string;
    amount: number;
    paymentMethod: PaymentMethod;
    bankAccountOrWallet: string;
    reason: string;
  }): { success: boolean; message: string; request?: PartnerLifecycleRequest } {
    const partner = partnerService.getPartnerById(params.partnerId);
    if (!partner) return { success: false, message: 'অংশীদার রেকর্ড পাওয়া যায়নি।' };

    if (params.amount <= 0) return { success: false, message: 'উত্তোলনের পরিমাণ ০ টাকার বেশি হতে হবে।' };
    if (params.amount > partner.equityCapital) {
      return {
        success: false,
        message: `উত্তোলনের পরিমাণ বর্তমান মূলধন ব্যালেন্স (৳ ${partner.equityCapital.toLocaleString()})-এর বেশি হতে পারবে না।`,
      };
    }

    const req: PartnerLifecycleRequest = {
      id: `REQ-WTH-${Date.now().toString().slice(-6)}`,
      partnerId: partner.id,
      partnerName: partner.partnerName,
      partnerCode: partner.partnerCode,
      type: 'CAPITAL_WITHDRAWAL',
      status: 'PENDING',
      requestedAmount: params.amount,
      reason: params.reason,
      payload: {
        paymentMethod: params.paymentMethod,
        bankAccountOrWallet: params.bankAccountOrWallet,
        currentCapitalBalance: partner.equityCapital,
      },
      submittedAt: new Date().toISOString(),
    };

    this.requests.unshift(req);
    this.save();
    return { success: true, message: 'মূলধন প্রত্যাহারের আবেদন দাখিল হয়েছে। সমবায় নীতি অনুযায়ী পর্যালোচনা করা হবে।', request: req };
  }

  // 3. Submit Nominee Change Request
  public submitNomineeChange(params: {
    partnerId: string;
    nomineeName: string;
    nomineeRelation: string;
    nomineePhone: string;
    nomineeNid: string;
    nomineePhotoUrl?: string;
    reason: string;
  }): { success: boolean; message: string; request?: PartnerLifecycleRequest } {
    const partner = partnerService.getPartnerById(params.partnerId);
    if (!partner) return { success: false, message: 'অংশীদার পাওয়া যায়নি।' };

    const req: PartnerLifecycleRequest = {
      id: `REQ-NOM-${Date.now().toString().slice(-6)}`,
      partnerId: partner.id,
      partnerName: partner.partnerName,
      partnerCode: partner.partnerCode,
      type: 'NOMINEE_CHANGE',
      status: 'PENDING',
      reason: params.reason || 'নমিনী হালনাগাদ আবেদন',
      payload: {
        nomineeName: params.nomineeName,
        nomineeRelation: params.nomineeRelation,
        nomineePhone: params.nomineePhone,
        nomineeNid: params.nomineeNid,
        nomineePhotoUrl: params.nomineePhotoUrl,
      },
      submittedAt: new Date().toISOString(),
    };

    this.requests.unshift(req);
    this.save();
    return { success: true, message: 'নমিনী পরিবর্তনের আবেদন সফলভাবে জমা হয়েছে।', request: req };
  }

  // 4. Submit Partner Exit Request
  public submitPartnerExit(params: {
    partnerId: string;
    exitReason: string;
    noticePeriodAcknowledged: boolean;
    settlementAccount: string;
  }): { success: boolean; message: string; request?: PartnerLifecycleRequest } {
    const partner = partnerService.getPartnerById(params.partnerId);
    if (!partner) return { success: false, message: 'অংশীদার পাওয়া যায়নি।' };

    if (!params.noticePeriodAcknowledged) {
      return { success: false, message: 'চুক্তিনামার প্রস্থান নোটিশ শর্তাবলীতে সম্মতি প্রদান আবশ্যক।' };
    }

    const req: PartnerLifecycleRequest = {
      id: `REQ-EXIT-${Date.now().toString().slice(-6)}`,
      partnerId: partner.id,
      partnerName: partner.partnerName,
      partnerCode: partner.partnerCode,
      type: 'PARTNER_EXIT',
      status: 'PENDING',
      requestedAmount: partner.equityCapital + partner.currentProfitBalance,
      reason: params.exitReason,
      payload: {
        totalClaimableCapital: partner.equityCapital,
        totalClaimableProfit: partner.currentProfitBalance,
        settlementAccount: params.settlementAccount,
      },
      submittedAt: new Date().toISOString(),
    };

    this.requests.unshift(req);
    this.save();
    return {
      success: true,
      message: 'অংশীদারিত্ব প্রত্যাহারের আনুষ্ঠানিক নোটিশ দাখিল হয়েছে। নির্বাহী কমিটি অডিট ও নিষ্পত্তির প্রক্রিয়া পরিচালনা করবেন।',
      request: req,
    };
  }

  // Review & Super Admin Approval of Lifecycle Requests
  public reviewRequest(params: {
    requestId: string;
    action: 'APPROVE' | 'REJECT';
    actor: string;
    adminNote?: string;
  }): { success: boolean; message: string } {
    const req = this.getRequestById(params.requestId);
    if (!req) return { success: false, message: 'অনুরোধ পাওয়া যায়নি।' };
    if (req.status !== 'PENDING' && req.status !== 'UNDER_REVIEW') {
      return { success: false, message: 'এই অনুরোধটি ইতিমধ্যে নিষ্পত্তি করা হয়েছে।' };
    }

    const now = new Date().toISOString();
    req.reviewedBy = params.actor;
    req.reviewedAt = now;
    req.adminNote = params.adminNote;

    const partner = partnerService.getPartnerById(req.partnerId);

    if (params.action === 'REJECT') {
      req.status = 'REJECTED';
      this.save();
      return { success: true, message: `অনুরোধ #${req.id} বাতিল করা হয়েছে।` };
    }

    // Process Approved Action
    req.status = 'APPROVED';

    if (partner) {
      if (req.type === 'ADDITIONAL_INVESTMENT' && req.requestedAmount) {
        partnerService.recordInvestment({
          partnerId: partner.id,
          amount: req.requestedAmount,
          paymentMethod: req.payload?.paymentMethod || 'BANK',
          transactionReference: req.payload?.transactionReference,
          purpose: 'অনুমোদিত অতিরিক্ত মূলধন জমা',
          actor: params.actor,
        });
      } else if (req.type === 'CAPITAL_WITHDRAWAL' && req.requestedAmount) {
        const wthRes = partnerService.requestCapitalWithdrawal({
          partnerId: partner.id,
          amount: req.requestedAmount,
          reason: req.reason || 'অনুমোদিত মূলধন প্রত্যাহার',
          paymentMethod: req.payload?.paymentMethod || 'BANK',
          bankAccountOrWallet: req.payload?.bankAccountOrWallet,
        });
        if (wthRes.success && wthRes.record) {
          partnerService.approveCapitalWithdrawal(wthRes.record.id, params.actor, params.adminNote || 'অনুমোদিত');
        }
      } else if (req.type === 'NOMINEE_CHANGE' && req.payload) {
        partner.nominee = req.payload.nomineeName;
        partner.nomineeRelation = req.payload.nomineeRelation;
        partner.nomineePhone = req.payload.nomineePhone;
        partner.nomineeNid = req.payload.nomineeNid;
        partnerService.savePartner(partner);
      } else if (req.type === 'PARTNER_EXIT') {
        partner.status = 'INACTIVE';
        partnerService.savePartner(partner);
      } else if (req.type === 'SUSPENSION') {
        partner.status = 'SUSPENDED';
        partnerService.savePartner(partner);
      } else if (req.type === 'REINSTATEMENT') {
        partner.status = 'ACTIVE';
        partnerService.savePartner(partner);
      }
    }

    req.status = 'COMPLETED';
    this.save();
    return { success: true, message: `অনুরোধ #${req.id} সফলভাবে অনুমোদিত ও কার্যকর হয়েছে।` };
  }
}

export const partnerLifecycleService = new PartnerLifecycleRepository();
