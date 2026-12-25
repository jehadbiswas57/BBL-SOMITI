import React, { useState } from 'react';
import { BusinessEntity, BusinessProduct } from '../../../services/businessService';
import { Language } from '../../../types/dashboard';
import { formatCurrency } from '../../../utils/formatters';
import {
  Building2,
  X,
  Share2,
  Copy,
  Check,
  Phone,
  Mail,
  MapPin,
  Calendar,
  ShieldCheck,
  Package,
  ExternalLink,
} from 'lucide-react';
import { ModalPortal } from '../../common/ModalPortal';

interface BusinessPublicProfileModalProps {
  business: BusinessEntity;
  products: BusinessProduct[];
  lang: Language;
  onClose: () => void;
}

export const BusinessPublicProfileModal: React.FC<BusinessPublicProfileModalProps> = ({
  business,
  products,
  lang,
  onClose,
}) => {
  const isBn = lang === 'bn';
  const [copied, setCopied] = useState(false);

  // Generate shareable public URL format
  const shareUrl = `${window.location.origin}?business=${business.id}&token=${business.shareToken}`;

  const handleCopyLink = () => {
    navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-5 bg-slate-950/70 backdrop-blur-xs animate-fadeIn">
        <div className="bg-white rounded-2xl sm:rounded-3xl shadow-2xl max-w-2xl w-full max-h-[93dvh] flex flex-col overflow-hidden border border-slate-200">
          {/* Header */}
          <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-gradient-to-r from-[#0E244D] via-[#0A1A38] to-[#0A1835] text-white flex items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600/30 border border-blue-400/40 flex items-center justify-center text-blue-200">
              <Share2 className="w-5 h-5 text-blue-300" />
            </div>
            <div>
              <span className="text-xs font-mono uppercase tracking-wider text-blue-300 font-bold block">
                {isBn ? 'পাবলিক বিজনেস প্রোফাইল ও ক্যাটালগ' : 'Public Business Profile & Catalog'}
              </span>
              <h3 className="text-base font-extrabold font-display">{business.nameBn}</h3>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-white/10 text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Security & Privacy Notice */}
        <div className="bg-emerald-50 border-b border-emerald-100 px-6 py-2.5 flex items-center gap-2 text-xs text-emerald-800 font-bengali">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>
            {isBn
              ? 'নিরাপত্তা ফিল্টার সক্রিয়: এই শেয়ারযোগ্য প্রোফাইলে কেবল সাধারণ তথ্য ও পণ্য প্রদর্শিত হবে। কোনো অভ্যন্তরীণ আর্থিক খতিয়ান, ক্যাশ বা স্টাফের তথ্য প্রকাশ পায় না।'
              : 'Privacy Shield Active: Only public branding, contact info & product catalog are shared. Internal finances, ledger & staff credentials remain private.'}
          </span>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Share Link Box */}
          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="min-w-0 w-full sm:w-auto">
              <span className="text-xs uppercase font-bold text-slate-400 block">
                {isBn ? 'শেয়ারযোগ্য লিংক' : 'Shareable Link'}
              </span>
              <p className="text-xs font-mono text-slate-700 truncate">{shareUrl}</p>
            </div>
            <button
              onClick={handleCopyLink}
              className={`px-4 py-2 rounded-xl text-xs font-bold font-bengali flex items-center gap-2 transition-all cursor-pointer shrink-0 ${
                copied
                  ? 'bg-emerald-600 text-white'
                  : 'bg-blue-600 hover:bg-blue-700 text-white shadow-xs'
              }`}
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? (isBn ? 'লিংক কপি হয়েছে!' : 'Copied!') : isBn ? 'লিংক কপি করুন' : 'Copy Link'}</span>
            </button>
          </div>

          {/* Business Public Card Preview */}
          <div className="p-5 rounded-2xl bg-white border border-slate-200/90 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row items-start justify-between gap-3 pb-4 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-blue-700 to-emerald-600 text-white font-extrabold text-xl flex items-center justify-center shadow-md">
                  {business.nameBn.charAt(0)}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 font-bold">
                      {business.id}
                    </span>
                    <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md font-bengali">
                      {business.category}
                    </span>
                  </div>
                  <h4 className="text-lg font-black text-slate-900 font-display mt-1">
                    {business.nameBn}
                  </h4>
                  {business.nameEn && (
                    <p className="text-xs text-slate-500 font-medium">{business.nameEn}</p>
                  )}
                </div>
              </div>

              <div className="text-right">
                <span className="text-xs font-bold text-slate-400 font-bengali block">
                  {isBn ? 'উদ্যোগ' : 'Enterprise'}
                </span>
                <span className="text-xs font-bold text-slate-700 font-bengali">
                  BBL SOMITI অঙ্গপ্রতিষ্ঠান
                </span>
              </div>
            </div>

            {/* Description */}
            {business.description && (
              <p className="text-xs text-slate-600 font-bengali leading-relaxed bg-slate-50 p-3 rounded-xl">
                {business.description}
              </p>
            )}

            {/* Contact Details */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-bengali text-slate-600">
              {business.contactPhone && (
                <div className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50/70 border border-slate-100">
                  <Phone className="w-4 h-4 text-emerald-600" />
                  <span>{business.contactPhone}</span>
                </div>
              )}
              {business.contactEmail && (
                <div className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50/70 border border-slate-100">
                  <Mail className="w-4 h-4 text-blue-600" />
                  <span>{business.contactEmail}</span>
                </div>
              )}
              {business.address && (
                <div className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50/70 border border-slate-100 sm:col-span-2">
                  <MapPin className="w-4 h-4 text-rose-500" />
                  <span>{business.address}</span>
                </div>
              )}
            </div>
          </div>

          {/* Public Product Catalog */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Package className="w-4 h-4 text-blue-700" />
                <h4 className="text-sm font-bold text-slate-900 font-bengali">
                  {isBn ? 'পণ্য ও সেবা ক্যাটালগ' : 'Public Product Catalog'}
                </h4>
              </div>
              <span className="text-xs font-bold text-slate-500 font-mono">
                {products.length} {isBn ? 'টি পণ্য' : 'Items'}
              </span>
            </div>

            {products.length === 0 ? (
              <div className="p-8 text-center rounded-2xl bg-slate-50 border border-slate-200 text-slate-500 text-xs font-bengali">
                {isBn ? 'এখনো কোনো পণ্য ক্যাটালগে যুক্ত করা হয়নি।' : 'No products in catalog yet.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-60 overflow-y-auto pr-1">
                {products.map((p) => (
                  <div
                    key={p.id}
                    className="p-3 rounded-xl border border-slate-200 bg-white hover:border-blue-300 transition-all flex items-center justify-between"
                  >
                    <div>
                      <span className="text-xs font-mono text-slate-400 block">{p.sku}</span>
                      <h5 className="text-xs font-bold text-slate-900 font-bengali">{p.name}</h5>
                      <span className="text-xs text-slate-500 font-bengali">
                        {p.category} · {p.unit}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-xs font-extrabold text-blue-900 font-mono block">
                        {formatCurrency(p.sellingPrice, lang)}
                      </span>
                      <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
                        {p.status === 'OUT_OF_STOCK'
                          ? isBn ? 'স্টক শেষ' : 'Out of stock'
                          : isBn ? 'উপলব্ধ' : 'In stock'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end">
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-bold font-bengali transition-colors cursor-pointer"
          >
            {isBn ? 'বন্ধ করুন' : 'Close'}
          </button>
        </div>
        </div>
      </div>
    </ModalPortal>
  );
};
