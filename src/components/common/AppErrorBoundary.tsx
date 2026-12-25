import React from 'react';
import { AlertTriangle, RotateCcw, ShieldCheck } from 'lucide-react';

interface AppErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  AppErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected runtime error',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('BBL Somiti ErrorBoundary caught:', error, info);
  }

  handleReload = () => {
    window.location.reload();
  };

  handleSafeRecovery = () => {
    try {
      localStorage.removeItem('bbl_active_view');
      localStorage.removeItem('bbl_admin_logged_in');
      localStorage.removeItem('bbl_logged_member_id');
      localStorage.removeItem('bbl_logged_partner_id');
    } catch {}
    window.location.href = '/';
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 font-bengali">
          <div className="max-w-md w-full bg-white rounded-3xl shadow-xl border border-slate-200 p-7 text-center space-y-5">
            <div className="w-16 h-16 rounded-2xl bg-amber-100 text-amber-700 mx-auto flex items-center justify-center">
              <AlertTriangle className="w-8 h-8" />
            </div>

            <div className="space-y-2">
              <h2 className="text-xl font-extrabold text-slate-900">
                সাময়িক প্রযুক্তিগত ত্রুটি দেখা দিয়েছে
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                অ্যাপের ডেটা সম্পূর্ণ সুরক্ষিত আছে। অনুগ্রহ করে পেজটি রিলোড করুন অথবা নিরাপদ রিকভারি বাটনে ক্লিক করে লগইন পেজে ফিরে যান।
              </p>
              {this.state.errorMessage && (
                <p className="text-xs font-mono bg-slate-100 text-slate-600 p-2 rounded-xl border border-slate-200 break-words">
                  {this.state.errorMessage}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-2.5 pt-2">
              <button
                type="button"
                onClick={this.handleReload}
                className="w-full py-3 px-4 rounded-xl bg-[#007A4D] hover:bg-[#006640] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md cursor-pointer transition-all"
              >
                <RotateCcw className="w-4 h-4" />
                <span>পুনরায় লোড করুন (Reload App)</span>
              </button>

              <button
                type="button"
                onClick={this.handleSafeRecovery}
                className="w-full py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-all"
              >
                <ShieldCheck className="w-4 h-4 text-emerald-700" />
                <span>লগইন পেজে ফিরে যান (Safe Recovery)</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
