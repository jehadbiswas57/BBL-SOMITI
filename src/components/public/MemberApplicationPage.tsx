import React, { useState, useEffect, useMemo } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Globe,
  CheckCircle2,
  User,
  MapPin,
  Users,
  Upload,
  FileCheck2,
  AlertCircle,
  Loader2,
  X,
  Image as ImageIcon,
  ShieldCheck,
} from 'lucide-react';
import { Language } from '../../types';
import { PublicPortalConfig, FieldRequirement } from '../../types/publicPortal';
import { submitMembershipApplication } from '../../services/publicPortalService';
import { CooperativeLogoMark } from '../common/CooperativeLogoMark';
import { toBnNumber } from '../../services/loanCalculator';

interface MemberApplicationPageProps {
  lang: Language;
  config: PublicPortalConfig;
  fallbackLogoUrl?: string | null;
  onToggleLang: () => void;
  onBack: () => void;
}

type DocSlotKey =
  | 'applicantPhoto'
  | 'nidFrontImage'
  | 'nidBackImage'
  | 'nomineePhoto'
  | 'nomineeNidImage';

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

function isValidBdMobile(raw: string): boolean {
  const digits = raw.replace(/\D/g, '');
  return /^01[3-9]\d{8}$/.test(digits) || /^8801[3-9]\d{8}$/.test(digits);
}

function isValidNid(raw: string): boolean {
  const digits = raw.replace(/\D/g, '');
  return digits.length === 10 || digits.length === 13 || digits.length === 17;
}

function isValidEmail(raw: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw.trim());
}

export const MemberApplicationPage: React.FC<MemberApplicationPageProps> = ({
  lang,
  config,
  fallbackLogoUrl,
  onToggleLang,
  onBack,
}) => {
  const isBn = lang === 'bn';
  const orgName = config.englishName || 'BBL SOMITI';
  const logoUrl = config.logoUrl?.trim() || fallbackLogoUrl || '';
  const fc = config.formConfig;

  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedResult, setSubmittedResult] = useState<{
    applicationId: string;
    submittedAt: string;
    docUploadWarnings: string[];
  } | null>(null);

  // Step 1: Personal Info
  const [fullNameBn, setFullNameBn] = useState('');
  const [fullNameEn, setFullNameEn] = useState('');
  const [fatherName, setFatherName] = useState('');
  const [motherName, setMotherName] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [nidNumber, setNidNumber] = useState('');
  const [occupation, setOccupation] = useState('');
  const [education, setEducation] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [email, setEmail] = useState('');

  // Step 2: Address
  const [presentAddress, setPresentAddress] = useState('');
  const [permanentAddress, setPermanentAddress] = useState('');
  const [sameAsPresent, setSameAsPresent] = useState(false);
  const [village, setVillage] = useState('');
  const [postOffice, setPostOffice] = useState('');
  const [upazila, setUpazila] = useState('');
  const [district, setDistrict] = useState('');

  // Step 3: Nominee Info
  const [nomineeName, setNomineeName] = useState('');
  const [nomineeRelation, setNomineeRelation] = useState('');
  const [nomineeNid, setNomineeNid] = useState('');
  const [nomineeMobile, setNomineeMobile] = useState('');
  const [nomineeAddress, setNomineeAddress] = useState('');

  // Step 4: Documents (with local preview URLs)
  const [files, setFiles] = useState<Record<DocSlotKey, File | null>>({
    applicantPhoto: null,
    nidFrontImage: null,
    nidBackImage: null,
    nomineePhoto: null,
    nomineeNidImage: null,
  });
  const [previews, setPreviews] = useState<Record<DocSlotKey, string>>({
    applicantPhoto: '',
    nidFrontImage: '',
    nidBackImage: '',
    nomineePhoto: '',
    nomineeNidImage: '',
  });

  // Step 5: Declaration
  const [reasonForJoining, setReasonForJoining] = useState('');
  const [rulesAgreed, setRulesAgreed] = useState(false);
  const [accuracyDeclared, setAccuracyDeclared] = useState(false);

  // Clean up object URLs on unmount
  useEffect(() => {
    return () => {
      Object.values(previews).forEach((url) => {
        if (url) URL.revokeObjectURL(url);
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stepsMeta = useMemo(
    () => [
      { id: 1 as const, label: isBn ? 'ব্যক্তিগত' : 'Personal', icon: User },
      { id: 2 as const, label: isBn ? 'ঠিকানা' : 'Address', icon: MapPin },
      { id: 3 as const, label: isBn ? 'নমিনী' : 'Nominee', icon: Users },
      { id: 4 as const, label: isBn ? 'ডকুমেন্ট' : 'Documents', icon: Upload },
      { id: 5 as const, label: isBn ? 'ঘোষণা' : 'Declaration', icon: FileCheck2 },
    ],
    [isBn]
  );

  const req = (key: keyof typeof fc): FieldRequirement => fc[key] || 'optional';
  const showField = (key: keyof typeof fc) => req(key) !== 'hidden';
  const isReq = (key: keyof typeof fc) => req(key) === 'required';

  const handleSelectFile = (slot: DocSlotKey, file: File | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    if (!ALLOWED_IMAGE_TYPES.includes(file.type.toLowerCase())) {
      setErrorMsg(
        isBn
          ? 'শুধুমাত্র JPG, PNG বা WebP ছবি আপলোড করা যাবে।'
          : 'Only JPG, PNG, or WebP images are allowed.'
      );
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setErrorMsg(
        isBn
          ? 'ছবির আকার সর্বোচ্চ ৫ মেগাবাইট হতে পারবে।'
          : 'Each image must be 5 MB or smaller.'
      );
      return;
    }
    if (previews[slot]) {
      URL.revokeObjectURL(previews[slot]);
    }
    const url = URL.createObjectURL(file);
    setFiles((prev) => ({ ...prev, [slot]: file }));
    setPreviews((prev) => ({ ...prev, [slot]: url }));
  };

  const handleClearFile = (slot: DocSlotKey) => {
    if (previews[slot]) {
      URL.revokeObjectURL(previews[slot]);
    }
    setFiles((prev) => ({ ...prev, [slot]: null }));
    setPreviews((prev) => ({ ...prev, [slot]: '' }));
  };

  const validateStep = (targetStep: number): string | null => {
    if (targetStep === 1) {
      if (!fullNameBn.trim()) {
        return isBn
          ? 'অনুগ্রহ করে বাংলায় পূর্ণ নাম লিখুন।'
          : 'Please enter your full name in Bengali.';
      }
      if (isReq('fullNameEn') && !fullNameEn.trim()) {
        return isBn
          ? 'অনুগ্রহ করে ইংরেজিতে পূর্ণ নাম লিখুন।'
          : 'Please enter your full name in English.';
      }
      if (isReq('fatherName') && !fatherName.trim()) {
        return isBn ? 'অনুগ্রহ করে পিতার নাম লিখুন।' : "Please enter father's name.";
      }
      if (isReq('motherName') && !motherName.trim()) {
        return isBn ? 'অনুগ্রহ করে মাতার নাম লিখুন।' : "Please enter mother's name.";
      }
      if (isReq('dateOfBirth') && !dateOfBirth.trim()) {
        return isBn ? 'অনুগ্রহ করে জন্ম তারিখ নির্বাচন করুন।' : 'Please select date of birth.';
      }
      if (isReq('nidNumber') && !nidNumber.trim()) {
        return isBn ? 'অনুগ্রহ করে NID নম্বর লিখুন।' : 'Please enter your NID number.';
      }
      if (nidNumber.trim() && !isValidNid(nidNumber)) {
        return isBn
          ? 'সঠিক ১০, ১৩ অথবা ১৭ ডিজিটের NID নম্বর দিন।'
          : 'Please enter a valid 10, 13, or 17 digit NID number.';
      }
      if (isReq('occupation') && !occupation.trim()) {
        return isBn ? 'অনুগ্রহ করে পেশা উল্লেখ করুন।' : 'Please enter your occupation.';
      }
      if (isReq('education') && !education.trim()) {
        return isBn
          ? 'অনুগ্রহ করে শিক্ষাগত যোগ্যতা উল্লেখ করুন।'
          : 'Please enter educational qualification.';
      }
      if (!mobileNumber.trim() || !isValidBdMobile(mobileNumber)) {
        return isBn
          ? 'সঠিক ১১ ডিজিটের মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)।'
          : 'Please enter a valid 11-digit mobile number (e.g. 017XXXXXXXX).';
      }
      if (isReq('whatsappNumber') && !whatsappNumber.trim()) {
        return isBn ? 'অনুগ্রহ করে WhatsApp নম্বর দিন।' : 'Please enter WhatsApp number.';
      }
      if (whatsappNumber.trim() && !isValidBdMobile(whatsappNumber)) {
        return isBn
          ? 'সঠিক WhatsApp মোবাইল নম্বর দিন।'
          : 'Please enter a valid WhatsApp mobile number.';
      }
      if (isReq('email') && !email.trim()) {
        return isBn ? 'অনুগ্রহ করে ইমেইল ঠিকানা লিখুন।' : 'Please enter email address.';
      }
      if (email.trim() && !isValidEmail(email)) {
        return isBn ? 'সঠিক ইমেইল ঠিকানা লিখুন।' : 'Please enter a valid email address.';
      }
    }

    if (targetStep === 2) {
      if (isReq('presentAddress') && !presentAddress.trim()) {
        return isBn ? 'অনুগ্রহ করে বর্তমান ঠিকানা লিখুন।' : 'Please enter present address.';
      }
      const effPermanent = sameAsPresent ? presentAddress : permanentAddress;
      if (isReq('permanentAddress') && !effPermanent.trim()) {
        return isBn ? 'অনুগ্রহ করে স্থায়ী ঠিকানা লিখুন।' : 'Please enter permanent address.';
      }
      if (isReq('village') && !village.trim()) {
        return isBn ? 'অনুগ্রহ করে গ্রামের নাম লিখুন।' : 'Please enter village name.';
      }
      if (isReq('postOffice') && !postOffice.trim()) {
        return isBn ? 'অনুগ্রহ করে ডাকঘরের নাম লিখুন।' : 'Please enter post office.';
      }
      if (isReq('upazila') && !upazila.trim()) {
        return isBn ? 'অনুগ্রহ করে উপজেলার নাম লিখুন।' : 'Please enter upazila.';
      }
      if (isReq('district') && !district.trim()) {
        return isBn ? 'অনুগ্রহ করে জেলার নাম লিখুন।' : 'Please enter district.';
      }
    }

    if (targetStep === 3) {
      if (isReq('nomineeName') && !nomineeName.trim()) {
        return isBn ? 'অনুগ্রহ করে নমিনীর পূর্ণ নাম লিখুন।' : 'Please enter nominee full name.';
      }
      if (isReq('nomineeRelation') && !nomineeRelation.trim()) {
        return isBn
          ? 'অনুগ্রহ করে নমিনীর সাথে সম্পর্ক লিখুন।'
          : 'Please enter relationship with nominee.';
      }
      if (isReq('nomineeNid') && !nomineeNid.trim()) {
        return isBn ? 'অনুগ্রহ করে নমিনীর NID নম্বর লিখুন।' : 'Please enter nominee NID number.';
      }
      if (nomineeNid.trim() && !isValidNid(nomineeNid)) {
        return isBn
          ? 'নমিনীর সঠিক ১০, ১৩ বা ১৭ ডিজিটের NID নম্বর দিন।'
          : 'Please enter a valid 10, 13, or 17 digit nominee NID number.';
      }
      if (isReq('nomineeMobile') && !nomineeMobile.trim()) {
        return isBn
          ? 'অনুগ্রহ করে নমিনীর মোবাইল নম্বর লিখুন।'
          : 'Please enter nominee mobile number.';
      }
      if (nomineeMobile.trim() && !isValidBdMobile(nomineeMobile)) {
        return isBn
          ? 'নমিনীর সঠিক ১১ ডিজিটের মোবাইল নম্বর দিন।'
          : 'Please enter a valid 11-digit nominee mobile number.';
      }
      if (isReq('nomineeAddress') && !nomineeAddress.trim()) {
        return isBn ? 'অনুগ্রহ করে নমিনীর ঠিকানা লিখুন।' : 'Please enter nominee address.';
      }
      if (isReq('nomineePhoto') && !files.nomineePhoto) {
        return isBn ? 'অনুগ্রহ করে নমিনীর ছবি নির্বাচন করুন।' : 'Please attach nominee photograph.';
      }
    }

    if (targetStep === 4) {
      if (isReq('applicantPhoto') && !files.applicantPhoto) {
        return isBn
          ? 'অনুগ্রহ করে আবেদনকারীর ছবি আপলোড করুন।'
          : 'Please attach applicant photograph.';
      }
      if (isReq('nidFrontImage') && !files.nidFrontImage) {
        return isBn
          ? 'অনুগ্রহ করে NID-এর সামনের ছবি আপলোড করুন।'
          : 'Please attach NID front image.';
      }
      if (isReq('nidBackImage') && !files.nidBackImage) {
        return isBn
          ? 'অনুগ্রহ করে NID-এর পিছনের ছবি আপলোড করুন।'
          : 'Please attach NID back image.';
      }
      if (isReq('nomineeNidImage') && !files.nomineeNidImage) {
        return isBn
          ? 'অনুগ্রহ করে নমিনীর NID ছবি আপলোড করুন।'
          : 'Please attach nominee NID image.';
      }
    }

    if (targetStep === 5) {
      if (isReq('reasonForJoining') && !reasonForJoining.trim()) {
        return isBn
          ? 'অনুগ্রহ করে সমিতিতে যোগদানের কারণ লিখুন।'
          : 'Please provide your reason for joining.';
      }
      if (!rulesAgreed) {
        return isBn
          ? 'সমিতির নিয়মাবলী মেনে চলার সম্মতি দিন।'
          : 'Please agree to the cooperative rules.';
      }
      if (!accuracyDeclared) {
        return isBn
          ? 'প্রদত্ত তথ্য সঠিক মর্মে ঘোষণায় টিক দিন।'
          : 'Please declare that all submitted information is accurate.';
      }
    }

    return null;
  };

  const handleNext = () => {
    const err = validateStep(step);
    if (err) {
      setErrorMsg(err);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setErrorMsg(null);
    if (step < 5) {
      setStep((step + 1) as 1 | 2 | 3 | 4 | 5);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      setShowConfirmModal(true);
    }
  };

  const handlePrev = () => {
    setErrorMsg(null);
    if (step > 1) {
      setStep((step - 1) as 1 | 2 | 3 | 4 | 5);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleFinalSubmit = async () => {
    setShowConfirmModal(false);
    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const result = await submitMembershipApplication({
        personal: {
          fullNameBn: fullNameBn.trim(),
          fullNameEn: fullNameEn.trim(),
          fatherName: fatherName.trim(),
          motherName: motherName.trim(),
          dateOfBirth: dateOfBirth.trim(),
          nidNumber: nidNumber.trim(),
          occupation: occupation.trim(),
          education: education.trim(),
          mobileNumber: mobileNumber.trim(),
          whatsappNumber: whatsappNumber.trim(),
          email: email.trim(),
        },
        address: {
          presentAddress: presentAddress.trim(),
          permanentAddress: (sameAsPresent ? presentAddress : permanentAddress).trim(),
          village: village.trim(),
          postOffice: postOffice.trim(),
          upazila: upazila.trim(),
          district: district.trim(),
        },
        nominee: {
          fullName: nomineeName.trim(),
          relationship: nomineeRelation.trim(),
          nidNumber: nomineeNid.trim(),
          mobileNumber: nomineeMobile.trim(),
          address: nomineeAddress.trim(),
        },
        files: {
          applicantPhoto: files.applicantPhoto,
          nidFrontImage: files.nidFrontImage,
          nidBackImage: files.nidBackImage,
          nomineePhoto: files.nomineePhoto,
          nomineeNidImage: files.nomineeNidImage,
        },
        declaration: {
          reasonForJoining: reasonForJoining.trim(),
          membershipFee: Number(config.membershipFee) || 0,
          rulesAgreed,
          accuracyDeclared,
        },
      });

      if (!result.ok || !result.applicationId) {
        setErrorMsg(
          isBn
            ? 'আবেদন জমা দেওয়া সম্ভব হয়নি। ইন্টারনেট সংযোগ যাচাই করে আবার চেষ্টা করুন।'
            : 'Unable to submit your application right now. Please check your connection and try again.'
        );
        return;
      }

      setSubmittedResult({
        applicationId: result.applicationId,
        submittedAt: new Date().toLocaleString(isBn ? 'bn-BD' : 'en-US'),
        docUploadWarnings: result.docUploadWarnings || [],
      });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderUploadCard = (slot: DocSlotKey, label: string, required: boolean) => (
    <div className="p-3.5 rounded-2xl bg-[#f6fbf6] border border-[#d6e7da] space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-bold text-[#09471e]">
          {label} {required && <span className="text-rose-600">*</span>}
        </span>
        {previews[slot] && (
          <button
            type="button"
            onClick={() => handleClearFile(slot)}
            className="text-xs text-rose-700 hover:text-rose-800 inline-flex items-center gap-1 font-semibold cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>{isBn ? 'মুছুন' : 'Remove'}</span>
          </button>
        )}
      </div>

      {previews[slot] ? (
        <div className="relative rounded-xl overflow-hidden bg-white border border-[#cde0d1]">
          <img
            src={previews[slot]}
            alt={label}
            className="w-full h-40 object-contain bg-slate-50"
          />
          <p className="px-3 py-1.5 text-[11px] text-slate-600 truncate border-t border-slate-100">
            {files[slot]?.name}
          </p>
        </div>
      ) : (
        <label className="flex flex-col items-center justify-center gap-1.5 min-h-[112px] p-4 rounded-xl border-2 border-dashed border-[#b6d4be] bg-white hover:bg-[#f0f9f1] transition-colors cursor-pointer text-center">
          <ImageIcon className="w-6 h-6 text-[#0e6f2d]" />
          <span className="text-xs font-semibold text-[#0a5422]">
            {isBn ? 'ছবি নির্বাচন করুন' : 'Select Image'}
          </span>
          <span className="text-[11px] text-slate-500">
            {isBn ? 'JPG, PNG, WebP (সর্বোচ্চ ৫ মেগাবাইট)' : 'JPG, PNG, WebP (max 5 MB)'}
          </span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => {
              handleSelectFile(slot, e.target.files?.[0]);
              e.target.value = '';
            }}
            className="hidden"
          />
        </label>
      )}
    </div>
  );

  const inputClass =
    'w-full h-11 px-3.5 rounded-xl bg-white border border-[#cce0d1] text-[13.5px] text-slate-900 placeholder:text-slate-400 focus:border-[#0c6e2c] focus:ring-2 focus:ring-[#0c6e2c]/15 transition-all';
  const labelClass = 'block text-[12.5px] font-bold text-[#0b4b21] mb-1';

  return (
    <div className="min-h-screen w-full bg-[#eef7e8] flex flex-col font-bengali">
      {/* Compact Sticky Top Bar (<= 56px) */}
      <header className="sticky top-0 z-30 h-14 bg-[#084d20] text-white px-3.5 sm:px-6 flex items-center justify-between gap-2 shadow-sm">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 min-h-[40px] px-2.5 rounded-xl hover:bg-white/10 text-sm font-semibold cursor-pointer whitespace-nowrap"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span>{isBn ? 'লগইন' : 'Login'}</span>
        </button>

        <h1 className="text-[14.5px] sm:text-base font-bold truncate">
          {isBn ? 'নতুন সদস্য আবেদন' : 'New Member Application'}
        </h1>

        <button
          type="button"
          onClick={onToggleLang}
          className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-full bg-white/15 hover:bg-white/25 text-xs font-bold cursor-pointer whitespace-nowrap"
        >
          <Globe className="w-3.5 h-3.5 shrink-0" />
          <span>{isBn ? 'EN' : 'বাংলা'}</span>
        </button>
      </header>

      <main className="flex-1 w-full max-w-2xl mx-auto px-3.5 sm:px-6 py-4 sm:py-6">
        {submittedResult ? (
          <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-sm border border-[#d4e6d8] text-center space-y-5">
            <div className="w-16 h-16 rounded-full bg-emerald-100 text-[#0b6b2a] mx-auto flex items-center justify-center">
              <CheckCircle2 className="w-9 h-9" />
            </div>

            <div className="space-y-1.5">
              <h2 className="text-xl sm:text-2xl font-extrabold text-[#07481d]">
                {isBn ? 'আবেদন সফলভাবে জমা হয়েছে' : 'Application Submitted Successfully'}
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed max-w-md mx-auto">
                {isBn
                  ? `আপনার সদস্যপদের আবেদনটি ${orgName} প্রশাসনের পর্যালোচনার জন্য সংরক্ষিত হয়েছে। অনুমোদনের আগে অ্যাকাউন্ট স্বয়ংক্রিয়ভাবে চালু হবে না।`
                  : `Your membership application has been received for administrative review by ${orgName}. Your account will not be activated automatically until approved.`}
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-[#f4fbf3] border border-[#cde3d1] text-left space-y-2 text-xs sm:text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-600">{isBn ? 'আবেদন আইডি' : 'Application ID'}</span>
                <span className="font-mono font-extrabold text-[#084d20]">
                  {submittedResult.applicationId}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-600">{isBn ? 'অবস্থা' : 'Status'}</span>
                <span className="font-bold text-amber-800">
                  {isBn ? 'অপেক্ষমাণ (Pending)' : 'Pending Review'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-600">{isBn ? 'আবেদনকারীর নাম' : 'Applicant'}</span>
                <span className="font-bold text-slate-900">{fullNameBn}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-600">{isBn ? 'জমা দেওয়ার সময়' : 'Submitted At'}</span>
                <span className="text-slate-800">{submittedResult.submittedAt}</span>
              </div>
            </div>

            {submittedResult.docUploadWarnings.length > 0 && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs text-left leading-relaxed">
                {isBn
                  ? `দ্রষ্টব্য: আপনার আবেদন জমা হয়েছে, তবে কিছু ছবি অনলাইন স্টোরেজে আপলোড হয়নি (${submittedResult.docUploadWarnings.join(', ')})। অফিস যোগাযোগ করলে ছবিগুলো যাচাইয়ের জন্য প্রদান করুন।`
                  : `Note: Your application details were saved, but some document uploads could not be completed (${submittedResult.docUploadWarnings.join(', ')}). Please provide them when contacted by the office.`}
              </div>
            )}

            <button
              type="button"
              onClick={onBack}
              className="w-full h-12 rounded-full bg-gradient-to-b from-[#137f35] to-[#06451a] text-white font-bold text-sm shadow-md cursor-pointer"
            >
              {isBn ? 'লগইন পেজে ফিরে যান' : 'Return to Login'}
            </button>
          </div>
        ) : (
          <div className="bg-white rounded-3xl shadow-sm border border-[#d4e6d8] overflow-hidden">
            {/* Compact Header Band */}
            <div className="px-4 sm:px-6 pt-5 pb-4 bg-[#f6fbf4] border-b border-[#e1eee3]">
              <div className="flex items-center gap-3 mb-4">
                <CooperativeLogoMark logoUrl={logoUrl} alt={orgName} size="sm" />
                <div className="min-w-0">
                  <p className="text-sm font-extrabold text-[#07481d] truncate font-display">{orgName}</p>
                  <p className="text-xs text-slate-600 truncate">
                    {isBn
                      ? `ধাপ ${toBnNumber(step)} / ৫ — অনুগ্রহ করে সঠিক তথ্য দিন`
                      : `Step ${step} of 5 — Please provide accurate details`}
                  </p>
                </div>
              </div>

              {/* 5-Step Progress Indicator */}
              <div className="grid grid-cols-5 gap-1.5">
                {stepsMeta.map((s) => {
                  const Icon = s.icon;
                  const active = s.id === step;
                  const done = s.id < step;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        if (s.id < step) {
                          setErrorMsg(null);
                          setStep(s.id);
                        }
                      }}
                      className={`flex flex-col items-center gap-1 py-2 px-1 rounded-xl text-[10.5px] sm:text-[11px] font-bold transition-colors ${
                        active
                          ? 'bg-[#0b6829] text-white shadow-xs'
                          : done
                          ? 'bg-[#dff2e2] text-[#095321] cursor-pointer'
                          : 'bg-white text-slate-400 border border-[#e0ece2]'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate max-w-full">{s.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Form Body */}
            <div className="p-4 sm:p-6 space-y-4">
              {errorMsg && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* STEP 1: PERSONAL INFO */}
              {step === 1 && (
                <div className="space-y-3.5">
                  <h2 className="text-base font-extrabold text-[#07481d]">
                    {isBn ? '১. ব্যক্তিগত তথ্য' : '1. Personal Information'}
                  </h2>

                  <div>
                    <label className={labelClass}>
                      {isBn ? 'পূর্ণ নাম (বাংলায়)' : 'Full Name in Bengali'} <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="text"
                      value={fullNameBn}
                      onChange={(e) => setFullNameBn(e.target.value)}
                      placeholder={isBn ? 'যেমন: মো: রফিকুল ইসলাম' : 'e.g. মো: রফিকুল ইসলাম'}
                      className={inputClass}
                    />
                  </div>

                  {showField('fullNameEn') && (
                    <div>
                      <label className={labelClass}>
                        {isBn ? 'পূর্ণ নাম (ইংরেজিতে)' : 'Full Name in English'}{' '}
                        {isReq('fullNameEn') && <span className="text-rose-600">*</span>}
                      </label>
                      <input
                        type="text"
                        value={fullNameEn}
                        onChange={(e) => setFullNameEn(e.target.value)}
                        placeholder={isBn ? 'যেমন: Md. Rafiqul Islam' : 'e.g. Md. Rafiqul Islam'}
                        className={inputClass}
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {showField('fatherName') && (
                      <div>
                        <label className={labelClass}>
                          {isBn ? 'পিতার নাম' : "Father's Name"}{' '}
                          {isReq('fatherName') && <span className="text-rose-600">*</span>}
                        </label>
                        <input
                          type="text"
                          value={fatherName}
                          onChange={(e) => setFatherName(e.target.value)}
                          className={inputClass}
                        />
                      </div>
                    )}
                    {showField('motherName') && (
                      <div>
                        <label className={labelClass}>
                          {isBn ? 'মাতার নাম' : "Mother's Name"}{' '}
                          {isReq('motherName') && <span className="text-rose-600">*</span>}
                        </label>
                        <input
                          type="text"
                          value={motherName}
                          onChange={(e) => setMotherName(e.target.value)}
                          className={inputClass}
                        />
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {showField('dateOfBirth') && (
                      <div>
                        <label className={labelClass}>
                          {isBn ? 'জন্ম তারিখ' : 'Date of Birth'}{' '}
                          {isReq('dateOfBirth') && <span className="text-rose-600">*</span>}
                        </label>
                        <input
                          type="date"
                          value={dateOfBirth}
                          onChange={(e) => setDateOfBirth(e.target.value)}
                          className={inputClass}
                        />
                      </div>
                    )}
                    {showField('nidNumber') && (
                      <div>
                        <label className={labelClass}>
                          {isBn ? 'জাতীয় পরিচয়পত্র (NID) নম্বর' : 'NID Number'}{' '}
                          {isReq('nidNumber') && <span className="text-rose-600">*</span>}
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={nidNumber}
                          onChange={(e) => setNidNumber(e.target.value)}
                          placeholder={isBn ? '১০, ১৩ বা ১৭ ডিজিট' : '10, 13 or 17 digits'}
                          className={`${inputClass} tabular-nums`}
                        />
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {showField('occupation') && (
                      <div>
                        <label className={labelClass}>
                          {isBn ? 'পেশা' : 'Occupation'}{' '}
                          {isReq('occupation') && <span className="text-rose-600">*</span>}
                        </label>
                        <input
                          type="text"
                          value={occupation}
                          onChange={(e) => setOccupation(e.target.value)}
                          placeholder={isBn ? 'ব্যবসা / চাকরি / কৃষি' : 'Business / Job / Farming'}
                          className={inputClass}
                        />
                      </div>
                    )}
                    {showField('education') && (
                      <div>
                        <label className={labelClass}>
                          {isBn ? 'শিক্ষাগত যোগ্যতা' : 'Educational Qualification'}{' '}
                          {isReq('education')
                            ? <span className="text-rose-600">*</span>
                            : <span className="text-slate-400 font-normal">({isBn ? 'ঐচ্ছিক' : 'Optional'})</span>}
                        </label>
                        <input
                          type="text"
                          value={education}
                          onChange={(e) => setEducation(e.target.value)}
                          placeholder={isBn ? 'যেমন: এইচএসসি / স্নাতক' : 'e.g. HSC / Graduate'}
                          className={inputClass}
                        />
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={labelClass}>
                        {isBn ? 'মোবাইল নম্বর' : 'Mobile Number'} <span className="text-rose-600">*</span>
                      </label>
                      <input
                        type="tel"
                        inputMode="tel"
                        value={mobileNumber}
                        onChange={(e) => setMobileNumber(e.target.value)}
                        placeholder="01XXXXXXXXX"
                        className={`${inputClass} tabular-nums`}
                      />
                    </div>
                    {showField('whatsappNumber') && (
                      <div>
                        <label className={labelClass}>
                          {isBn ? 'WhatsApp নম্বর' : 'WhatsApp Number'}{' '}
                          {isReq('whatsappNumber')
                            ? <span className="text-rose-600">*</span>
                            : <span className="text-slate-400 font-normal">({isBn ? 'ঐচ্ছিক' : 'Optional'})</span>}
                        </label>
                        <input
                          type="tel"
                          inputMode="tel"
                          value={whatsappNumber}
                          onChange={(e) => setWhatsappNumber(e.target.value)}
                          placeholder="01XXXXXXXXX"
                          className={`${inputClass} tabular-nums`}
                        />
                      </div>
                    )}
                  </div>

                  {showField('email') && (
                    <div>
                      <label className={labelClass}>
                        {isBn ? 'ইমেইল ঠিকানা' : 'Email Address'}{' '}
                        {isReq('email')
                          ? <span className="text-rose-600">*</span>
                          : <span className="text-slate-400 font-normal">({isBn ? 'ঐচ্ছিক' : 'Optional'})</span>}
                      </label>
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="example@email.com"
                        className={inputClass}
                      />
                    </div>
                  )}
                </div>
              )}

              {/* STEP 2: ADDRESS */}
              {step === 2 && (
                <div className="space-y-3.5">
                  <h2 className="text-base font-extrabold text-[#07481d]">
                    {isBn ? '২. ঠিকানা' : '2. Address Information'}
                  </h2>

                  {showField('presentAddress') && (
                    <div>
                      <label className={labelClass}>
                        {isBn ? 'বর্তমান ঠিকানা' : 'Present Address'}{' '}
                        {isReq('presentAddress') && <span className="text-rose-600">*</span>}
                      </label>
                      <textarea
                        rows={2}
                        value={presentAddress}
                        onChange={(e) => setPresentAddress(e.target.value)}
                        className="w-full p-3 rounded-xl bg-white border border-[#cce0d1] text-[13.5px] focus:border-[#0c6e2c] focus:ring-2 focus:ring-[#0c6e2c]/15"
                      />
                    </div>
                  )}

                  {showField('permanentAddress') && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <label className={labelClass}>
                          {isBn ? 'স্থায়ী ঠিকানা' : 'Permanent Address'}{' '}
                          {isReq('permanentAddress') && <span className="text-rose-600">*</span>}
                        </label>
                        <label className="inline-flex items-center gap-1.5 text-xs text-[#0b6127] font-semibold cursor-pointer">
                          <input
                            type="checkbox"
                            checked={sameAsPresent}
                            onChange={(e) => setSameAsPresent(e.target.checked)}
                            className="w-4 h-4 accent-[#0b6829]"
                          />
                          <span>{isBn ? 'বর্তমান ঠিকানার অনুরূপ' : 'Same as present'}</span>
                        </label>
                      </div>
                      {!sameAsPresent && (
                        <textarea
                          rows={2}
                          value={permanentAddress}
                          onChange={(e) => setPermanentAddress(e.target.value)}
                          className="w-full p-3 rounded-xl bg-white border border-[#cce0d1] text-[13.5px] focus:border-[#0c6e2c] focus:ring-2 focus:ring-[#0c6e2c]/15"
                        />
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {showField('village') && (
                      <div>
                        <label className={labelClass}>
                          {isBn ? 'গ্রাম / মহল্লা' : 'Village'}{' '}
                          {isReq('village') && <span className="text-rose-600">*</span>}
                        </label>
                        <input
                          type="text"
                          value={village}
                          onChange={(e) => setVillage(e.target.value)}
                          className={inputClass}
                        />
                      </div>
                    )}
                    {showField('postOffice') && (
                      <div>
                        <label className={labelClass}>
                          {isBn ? 'ডাকঘর' : 'Post Office'}{' '}
                          {isReq('postOffice') && <span className="text-rose-600">*</span>}
                        </label>
                        <input
                          type="text"
                          value={postOffice}
                          onChange={(e) => setPostOffice(e.target.value)}
                          className={inputClass}
                        />
                      </div>
                    )}
                    {showField('upazila') && (
                      <div>
                        <label className={labelClass}>
                          {isBn ? 'উপজেলা / থানা' : 'Upazila'}{' '}
                          {isReq('upazila') && <span className="text-rose-600">*</span>}
                        </label>
                        <input
                          type="text"
                          value={upazila}
                          onChange={(e) => setUpazila(e.target.value)}
                          className={inputClass}
                        />
                      </div>
                    )}
                    {showField('district') && (
                      <div>
                        <label className={labelClass}>
                          {isBn ? 'জেলা' : 'District'}{' '}
                          {isReq('district') && <span className="text-rose-600">*</span>}
                        </label>
                        <input
                          type="text"
                          value={district}
                          onChange={(e) => setDistrict(e.target.value)}
                          className={inputClass}
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* STEP 3: NOMINEE INFO */}
              {step === 3 && (
                <div className="space-y-3.5">
                  <h2 className="text-base font-extrabold text-[#07481d]">
                    {isBn ? '৩. নমিনীর তথ্য' : '3. Nominee Information'}
                  </h2>

                  {showField('nomineeName') && (
                    <div>
                      <label className={labelClass}>
                        {isBn ? 'নমিনীর পূর্ণ নাম' : 'Nominee Full Name'}{' '}
                        {isReq('nomineeName') && <span className="text-rose-600">*</span>}
                      </label>
                      <input
                        type="text"
                        value={nomineeName}
                        onChange={(e) => setNomineeName(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {showField('nomineeRelation') && (
                      <div>
                        <label className={labelClass}>
                          {isBn ? 'আবেদনকারীর সাথে সম্পর্ক' : 'Relationship with Applicant'}{' '}
                          {isReq('nomineeRelation') && <span className="text-rose-600">*</span>}
                        </label>
                        <input
                          type="text"
                          value={nomineeRelation}
                          onChange={(e) => setNomineeRelation(e.target.value)}
                          placeholder={isBn ? 'স্ত্রী / স্বামী / পিতা / মাতা / সন্তান' : 'Spouse / Parent / Child'}
                          className={inputClass}
                        />
                      </div>
                    )}
                    {showField('nomineeNid') && (
                      <div>
                        <label className={labelClass}>
                          {isBn ? 'নমিনীর NID নম্বর' : 'Nominee NID Number'}{' '}
                          {isReq('nomineeNid') && <span className="text-rose-600">*</span>}
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={nomineeNid}
                          onChange={(e) => setNomineeNid(e.target.value)}
                          className={`${inputClass} tabular-nums`}
                        />
                      </div>
                    )}
                  </div>

                  {showField('nomineeMobile') && (
                    <div>
                      <label className={labelClass}>
                        {isBn ? 'নমিনীর মোবাইল নম্বর' : 'Nominee Mobile Number'}{' '}
                        {isReq('nomineeMobile') && <span className="text-rose-600">*</span>}
                      </label>
                      <input
                        type="tel"
                        inputMode="tel"
                        value={nomineeMobile}
                        onChange={(e) => setNomineeMobile(e.target.value)}
                        placeholder="01XXXXXXXXX"
                        className={`${inputClass} tabular-nums`}
                      />
                    </div>
                  )}

                  {showField('nomineeAddress') && (
                    <div>
                      <label className={labelClass}>
                        {isBn ? 'নমিনীর ঠিকানা' : 'Nominee Address'}{' '}
                        {isReq('nomineeAddress') && <span className="text-rose-600">*</span>}
                      </label>
                      <textarea
                        rows={2}
                        value={nomineeAddress}
                        onChange={(e) => setNomineeAddress(e.target.value)}
                        className="w-full p-3 rounded-xl bg-white border border-[#cce0d1] text-[13.5px] focus:border-[#0c6e2c] focus:ring-2 focus:ring-[#0c6e2c]/15"
                      />
                    </div>
                  )}

                  {showField('nomineePhoto') &&
                    renderUploadCard(
                      'nomineePhoto',
                      isBn ? 'নমিনীর ছবি' : 'Nominee Photograph',
                      isReq('nomineePhoto')
                    )}
                </div>
              )}

              {/* STEP 4: DOCUMENTS UPLOAD */}
              {step === 4 && (
                <div className="space-y-3.5">
                  <div>
                    <h2 className="text-base font-extrabold text-[#07481d]">
                      {isBn ? '৪. প্রয়োজনীয় ডকুমেন্ট আপলোড' : '4. Document Upload'}
                    </h2>
                    <p className="text-xs text-slate-600 mt-0.5 flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#0d6e2c] shrink-0" />
                      <span>
                        {isBn
                          ? 'আপনার NID ও ছবি সুরক্ষিতভাবে সংরক্ষিত থাকবে এবং প্রকাশ্যে দেখানো হবে না।'
                          : 'Your NID and photos are stored securely and never exposed publicly.'}
                      </span>
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {showField('applicantPhoto') &&
                      renderUploadCard(
                        'applicantPhoto',
                        isBn ? 'আবেদনকারীর ছবি' : 'Applicant Photograph',
                        isReq('applicantPhoto')
                      )}
                    {showField('nidFrontImage') &&
                      renderUploadCard(
                        'nidFrontImage',
                        isBn ? 'NID সামনের অংশ' : 'NID Front Image',
                        isReq('nidFrontImage')
                      )}
                    {showField('nidBackImage') &&
                      renderUploadCard(
                        'nidBackImage',
                        isBn ? 'NID পিছনের অংশ' : 'NID Back Image',
                        isReq('nidBackImage')
                      )}
                    {showField('nomineeNidImage') &&
                      renderUploadCard(
                        'nomineeNidImage',
                        isBn ? 'নমিনীর NID ছবি' : 'Nominee NID Image',
                        isReq('nomineeNidImage')
                      )}
                  </div>
                </div>
              )}

              {/* STEP 5: DECLARATION */}
              {step === 5 && (
                <div className="space-y-4">
                  <h2 className="text-base font-extrabold text-[#07481d]">
                    {isBn ? '৫. সদস্যপদের ঘোষণা ও চূড়ান্ত জমা' : '5. Membership Declaration'}
                  </h2>

                  {showField('reasonForJoining') && (
                    <div>
                      <label className={labelClass}>
                        {isBn ? 'সমিতিতে যোগদানের কারণ' : 'Reason for Joining'}{' '}
                        {isReq('reasonForJoining') && <span className="text-rose-600">*</span>}
                      </label>
                      <textarea
                        rows={3}
                        value={reasonForJoining}
                        onChange={(e) => setReasonForJoining(e.target.value)}
                        placeholder={
                          isBn
                            ? 'সংক্ষেপে সমিতিতে যোগদানের উদ্দেশ্য লিখুন...'
                            : 'Briefly describe why you wish to join...'
                        }
                        className="w-full p-3 rounded-xl bg-white border border-[#cce0d1] text-[13.5px] focus:border-[#0c6e2c] focus:ring-2 focus:ring-[#0c6e2c]/15"
                      />
                    </div>
                  )}

                  {/* Admin-configured Membership Fee */}
                  <div className="p-4 rounded-2xl bg-[#f1faf2] border border-[#c7e2cc] flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs text-slate-600">
                        {isBn ? 'নির্ধারিত সদস্যপদ ভর্তি ফি' : 'Membership Admission Fee'}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {isBn ? 'সমিতি কর্তৃপক্ষ কর্তৃক নির্ধারিত' : 'Configured by administration'}
                      </p>
                    </div>
                    <p className="text-xl font-extrabold text-[#07481d] tabular-nums">
                      {isBn
                        ? `৳ ${toBnNumber(Number(config.membershipFee || 0).toLocaleString())}`
                        : `BDT ${Number(config.membershipFee || 0).toLocaleString()}`}
                    </p>
                  </div>

                  {/* Checkboxes */}
                  <div className="space-y-3 pt-1">
                    <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#f8fbf8] border border-[#dae8dd] cursor-pointer text-xs sm:text-[13px] text-slate-800">
                      <input
                        type="checkbox"
                        checked={rulesAgreed}
                        onChange={(e) => setRulesAgreed(e.target.checked)}
                        className="mt-0.5 w-4 h-4 accent-[#0b6829] shrink-0"
                      />
                      <span className="leading-relaxed">
                        {isBn
                          ? `আমি ${orgName}-এর সকল সমবায় নীতিমালা ও শর্তাবলী মেনে চলতে সম্মত আছি।`
                          : `I agree to abide by all cooperative rules and regulations of ${orgName}.`}
                      </span>
                    </label>

                    <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#f8fbf8] border border-[#dae8dd] cursor-pointer text-xs sm:text-[13px] text-slate-800">
                      <input
                        type="checkbox"
                        checked={accuracyDeclared}
                        onChange={(e) => setAccuracyDeclared(e.target.checked)}
                        className="mt-0.5 w-4 h-4 accent-[#0b6829] shrink-0"
                      />
                      <span className="leading-relaxed">
                        {isBn
                          ? 'আমি অঙ্গীকার করছি যে এই আবেদনে প্রদত্ত সকল তথ্য ও সংযুক্ত কাগজপত্র সম্পূর্ণ সত্য ও নির্ভুল।'
                          : 'I declare that all submitted information and attached documents are true and accurate.'}
                      </span>
                    </label>
                  </div>
                </div>
              )}

              {/* Navigation Buttons */}
              <div className="pt-4 border-t border-[#e6f0e8] flex items-center justify-between gap-3">
                {step > 1 ? (
                  <button
                    type="button"
                    onClick={handlePrev}
                    disabled={isSubmitting}
                    className="h-11 px-5 rounded-full border border-[#b9d4bf] text-[#084d20] hover:bg-[#f0f9f1] font-bold text-sm inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>{isBn ? 'পূর্ববর্তী' : 'Previous'}</span>
                  </button>
                ) : (
                  <span />
                )}

                <button
                  type="button"
                  onClick={handleNext}
                  disabled={isSubmitting}
                  className="h-11 px-6 rounded-full bg-gradient-to-b from-[#137f35] to-[#06451a] text-white font-bold text-sm inline-flex items-center gap-2 shadow-sm cursor-pointer disabled:opacity-65"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{isBn ? 'জমা হচ্ছে...' : 'Submitting...'}</span>
                    </>
                  ) : step < 5 ? (
                    <>
                      <span>{isBn ? 'পরবর্তী' : 'Next'}</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  ) : (
                    <>
                      <FileCheck2 className="w-4 h-4" />
                      <span>{isBn ? 'আবেদন জমা দিন' : 'Submit Application'}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Final Confirmation Dialog */}
      {showConfirmModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl border border-[#d6e7d9] space-y-4">
            <h3 className="text-lg font-extrabold text-[#07481d]">
              {isBn ? 'আবেদন নিশ্চিত করুন' : 'Confirm Submission'}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              {isBn
                ? `আপনি কি নিশ্চিত যে "${fullNameBn}"-এর সদস্যপদ আবেদনটি চূড়ান্তভাবে জমা দিতে চান? জমা দেওয়ার পর প্রশাসন যাচাই করে অনুমোদন দেবেন।`
                : `Are you sure you want to submit the membership application for "${fullNameBn}"? Administration will review it before approval.`}
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowConfirmModal(false)}
                className="h-10 px-4 rounded-full border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
              >
                {isBn ? 'পুনরায় দেখুন' : 'Review Again'}
              </button>
              <button
                type="button"
                onClick={() => void handleFinalSubmit()}
                className="h-10 px-5 rounded-full bg-[#0b6829] hover:bg-[#085320] text-white text-xs font-bold cursor-pointer"
              >
                {isBn ? 'হ্যাঁ, জমা দিন' : 'Yes, Submit'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Compact Footer */}
      <footer className="bg-[#06411b] text-emerald-100 text-center py-3 px-4 text-[11.5px]">
        {isBn ? `© ২০২৬ ${orgName}। সর্বস্বত্ব সংরক্ষিত।` : `© 2026 ${orgName}. All Rights Reserved.`}
      </footer>
    </div>
  );
};
