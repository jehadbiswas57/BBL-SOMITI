import React, { useState, useRef, useEffect } from 'react';
import {
  PartnerApplicationRecord,
  PartnerNominee,
} from '../../types/partnerApplication';
import { partnerApplicationService } from '../../services/partnerApplicationService';
import { partnerService } from '../../services/partnerService';
import { hashPassword } from '../../services/memberService';
import { compressImageFile } from '../../utils/imageCompressor';
import { Language } from '../../types';
import { ModalPortal } from '../common/ModalPortal';
import {
  X,
  CheckCircle2,
  AlertCircle,
  Upload,
  ArrowRight,
  ArrowLeft,
  Save,
  Send,
  User,
  Phone,
  Briefcase,
  Users,
  FileText,
  ShieldCheck,
  Check,
  Plus,
  Trash2,
  Calendar,
  MapPin,
  Heart,
  Home,
  Building,
  PenTool,
  Printer,
  AlertTriangle,
  RotateCcw,
  Eye,
  EyeOff,
  Lock,
  Key,
  FileCheck,
} from 'lucide-react';

interface PartnerApplicationFormModalProps {
  lang: Language;
  onClose: () => void;
  onSubmitted?: (application: PartnerApplicationRecord) => void;
  existingDraftId?: string;
  isAdminMode?: boolean;
  onOpenAdmissionApp?: (appId: string) => void;
  submittedByPartnerId?: string;
  submittedByPartnerName?: string;
}

export const PartnerApplicationFormModal: React.FC<PartnerApplicationFormModalProps> = ({
  lang,
  onClose,
  onSubmitted,
  existingDraftId,
  isAdminMode = false,
  onOpenAdmissionApp,
  submittedByPartnerId,
  submittedByPartnerName,
}) => {
  const isBn = lang === 'bn';

  // Calculate age helper
  const calculateAge = (dobString: string): number => {
    if (!dobString) return 0;
    const dob = new Date(dobString);
    if (isNaN(dob.getTime())) return 0;
    const today = new Date();
    let age = today.getFullYear() - dob.getFullYear();
    const m = today.getMonth() - dob.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) {
      age--;
    }
    return Math.max(0, age);
  };

  // State Initialization
  const [formData, setFormData] = useState<Partial<PartnerApplicationRecord>>(() => {
    if (existingDraftId) {
      const d = partnerApplicationService.getApplicationById(existingDraftId);
      if (d) return { ...d };
    }
    const defaultDob = '1995-01-01';
    return {
      // Step 1: Personal Info
      fullNameBn: '',
      fullNameEn: '',
      fatherName: '',
      motherName: '',
      dob: defaultDob,
      age: calculateAge(defaultDob),
      gender: 'পুরুষ',
      maritalStatus: 'বিবাহিত',
      occupation: '',
      primaryMobile: '',
      photoUrl: '',

      // Step 2: Address
      currentCountry: isBn ? 'বাংলাদেশ' : 'Bangladesh',
      currentDistrict: isBn ? 'ঢাকা' : 'Dhaka',
      currentUpazila: '',
      currentVillageArea: '',
      currentAddress: '',
      isPermanentSameAsCurrent: true,
      permCountry: isBn ? 'বাংলাদেশ' : 'Bangladesh',
      permDistrict: isBn ? 'ঢাকা' : 'Dhaka',
      permUpazila: '',
      permVillageArea: '',
      permanentAddress: '',

      // Step 3: Identity
      nid: '',
      nidFrontUrl: '',
      nidBackUrl: '',

      // Step 4: Family
      spouseName: '',
      spouseMobile: '',

      // Step 5: Nominees
      nominees: [
        {
          id: 'NOM-1',
          fullName: '',
          fullNameEn: '',
          relation: 'স্ত্রী',
          dob: '1998-01-01',
          mobile: '',
          address: '',
          nidNumber: '',
          photoUrl: '',
          nidFrontUrl: '',
          nidBackUrl: '',
          sharePercentage: 100,
        },
      ],

      // Step 6: Emergency Contact
      emergencyContactName: '',
      emergencyContactRelation: isBn ? 'ভাই / বোন' : 'Brother / Sister',
      emergencyContactMobile: '',
      emergencyContactAddress: '',

      // Step 7: Professional Info
      companyName: '',
      companyAddress: '',

      // Step 8: Partnership & Agreement
      category: 'GENERAL_PARTNER',
      partnershipPurpose: isBn
        ? 'সমবায়ের মাধ্যমে বাণিজ্যিক অগ্রগতি ও অংশীদারিত্ব নিশ্চিতকরণ।'
        : 'Ensuring commercial growth and partnership through the cooperative.',
      rulesAgreed: false,
      financialTermsAgreed: false,
      declarationAccepted: false,
      applicantSignatureUrl: '',
      declarationDate: new Date().toISOString().split('T')[0],

      // Defaults for zero financial record
      depositedCapital: 0,
      outstandingCommitment: 10000,
    };
  });

  const [currentStep, setCurrentStep] = useState<number>(1);
  const totalSteps = 10;

  // View Modals for Step 8
  const [showRulesModal, setShowRulesModal] = useState<boolean>(false);
  const [showDeedModal, setShowDeedModal] = useState<boolean>(false);

  // Status & Notification
  const [message, setMessage] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submittedApp, setSubmittedApp] = useState<PartnerApplicationRecord | null>(null);
  const [duplicateNidMatch, setDuplicateNidMatch] = useState<
    | { type: 'PARTNER'; id: string; name: string }
    | { type: 'APPLICATION'; id: string; name: string; status: string }
    | null
  >(null);

  // Admin Auto-Activation Controls (Step 10 when opened from Admin Dashboard)
  const [autoApproveAndActivate, setAutoApproveAndActivate] = useState<boolean>(Boolean(isAdminMode));
  const [autoDesignation, setAutoDesignation] = useState<string>('সাধারণ অংশীদার');
  const [autoSharePercent, setAutoSharePercent] = useState<number>(10);
  const [autoTotalCapital, setAutoTotalCapital] = useState<number>(500000);
  const [autoInitialDeposit, setAutoInitialDeposit] = useState<number>(10000);
  const [activatedPartnerInfo, setActivatedPartnerInfo] = useState<{
    partnerId: string;
    loginUserId: string;
    initialPassword?: string;
  } | null>(null);

  // Digital Signature Canvas
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [signatureMode, setSignatureMode] = useState<'DRAW' | 'UPLOAD'>('DRAW');

  // Optional Login Credentials Setup (Priority 3)
  const [preferredUserId, setPreferredUserId] = useState<string>(
    () => (existingDraftId ? partnerApplicationService.getApplicationById(existingDraftId)?.preferredLoginUserId || '' : '')
  );
  const [preferredPassword, setPreferredPassword] = useState<string>('');
  const [confirmPassword, setConfirmPassword] = useState<string>('');
  const [showPass, setShowPass] = useState<boolean>(false);
  const [userIdStatus, setUserIdStatus] = useState<'IDLE' | 'AVAILABLE' | 'TAKEN'>('IDLE');

  useEffect(() => {
    if (!preferredUserId.trim()) {
      setUserIdStatus('IDLE');
      return;
    }
    const clean = preferredUserId.trim();
    if (clean.length < 3) {
      setUserIdStatus('IDLE');
      return;
    }
    const timer = setTimeout(() => {
      const isAvail = partnerService.isLoginUserIdAvailable(clean, formData.id);
      setUserIdStatus(isAvail ? 'AVAILABLE' : 'TAKEN');
    }, 250);
    return () => clearTimeout(timer);
  }, [preferredUserId, formData.id]);

  // Auto Compile & Sync Current Address
  useEffect(() => {
    const parts = [
      formData.currentVillageArea,
      formData.currentUpazila ? `${isBn ? 'উপজেলা:' : 'Upazila:'} ${formData.currentUpazila}` : '',
      formData.currentDistrict ? `${isBn ? 'জেলা:' : 'District:'} ${formData.currentDistrict}` : '',
      formData.currentCountry || (isBn ? 'বাংলাদেশ' : 'Bangladesh'),
    ].filter(Boolean);
    const compiled = parts.join(', ');

    setFormData((prev) => ({
      ...prev,
      currentAddress: compiled,
      ...(prev.isPermanentSameAsCurrent
        ? {
            permCountry: prev.currentCountry,
            permDistrict: prev.currentDistrict,
            permUpazila: prev.currentUpazila,
            permVillageArea: prev.currentVillageArea,
            permanentAddress: compiled,
          }
        : {}),
    }));
  }, [
    formData.currentVillageArea,
    formData.currentUpazila,
    formData.currentDistrict,
    formData.currentCountry,
    formData.isPermanentSameAsCurrent,
    isBn,
  ]);

  // Auto Compile Permanent Address if different
  useEffect(() => {
    if (!formData.isPermanentSameAsCurrent) {
      const parts = [
        formData.permVillageArea,
        formData.permUpazila ? `${isBn ? 'উপজেলা:' : 'Upazila:'} ${formData.permUpazila}` : '',
        formData.permDistrict ? `${isBn ? 'জেলা:' : 'District:'} ${formData.permDistrict}` : '',
        formData.permCountry || (isBn ? 'বাংলাদেশ' : 'Bangladesh'),
      ].filter(Boolean);
      setFormData((prev) => ({ ...prev, permanentAddress: parts.join(', ') }));
    }
  }, [
    formData.isPermanentSameAsCurrent,
    formData.permVillageArea,
    formData.permUpazila,
    formData.permDistrict,
    formData.permCountry,
    isBn,
  ]);

  // Canvas Drawing
  const startDrawing = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    setIsDrawing(true);
    const rect = canvas.getBoundingClientRect();
    const x = 'touches' in e ? e.touches[0].clientX - rect.left : e.clientX - rect.left;
    const y = 'touches' in e ? e.touches[0].clientY - rect.top : e.clientY - rect.top;
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const draw = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const x = 'touches' in e ? e.touches[0].clientX - rect.left : e.clientX - rect.left;
    const y = 'touches' in e ? e.touches[0].clientY - rect.top : e.clientY - rect.top;
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#1E3A8A';
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const stopDrawing = () => {
    if (!isDrawing) return;
    setIsDrawing(false);
    const canvas = canvasRef.current;
    if (canvas) {
      try {
        const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
        setFormData((prev) => ({ ...prev, applicantSignatureUrl: dataUrl }));
      } catch {
        const dataUrl = canvas.toDataURL('image/png');
        setFormData((prev) => ({ ...prev, applicantSignatureUrl: dataUrl }));
      }
    }
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setFormData((prev) => ({ ...prev, applicantSignatureUrl: '' }));
  };

  // Image Upload helper with automatic downscaling & compression
  const handleFileUpload = async (field: keyof PartnerApplicationRecord, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      setMessage({
        type: 'error',
        text: isBn ? 'ফাইলের আকার ৮ মেগাবাইটের বেশি হতে পারবে না।' : 'File size cannot exceed 8MB.',
      });
      return;
    }
    try {
      const compressed = await compressImageFile(file, 800, 800, 0.65, 135_000);
      if (!compressed) {
        setMessage({
          type: 'error',
          text: isBn ? 'ছবিটি প্রসেস করা যায়নি। ছোট আকারের JPG/PNG ছবি দিন।' : 'Could not process image. Please upload a smaller JPG/PNG file.',
        });
        return;
      }
      setFormData((prev) => ({ ...prev, [field]: compressed }));
    } catch {
      if (file.size > 500_000) {
        setMessage({
          type: 'error',
          text: isBn ? 'ছবিটি সংকুচিত করা যায়নি। অনুগ্রহ করে ৫০০KB-এর ছোট ছবি দিন।' : 'Could not compress image. Please choose an image under 500KB.',
        });
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        setFormData((prev) => ({ ...prev, [field]: reader.result as string }));
      };
      reader.readAsDataURL(file);
    }
  };

  // Nominee Document Upload with automatic compression
  const handleNomineeFileUpload = async (
    nomineeId: string,
    field: 'photoUrl' | 'nidFrontUrl' | 'nidBackUrl',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      setMessage({
        type: 'error',
        text: isBn ? 'নমিনীর ফাইলের আকার ৮ মেগাবাইটের বেশি হতে পারবে না।' : 'Nominee file size cannot exceed 8MB.',
      });
      return;
    }
    try {
      const compressed = await compressImageFile(file, 800, 800, 0.65, 135_000);
      if (!compressed) {
        setMessage({
          type: 'error',
          text: isBn ? 'নমিনীর ছবিটি প্রসেস করা যায়নি। ছোট JPG/PNG ছবি দিন।' : 'Could not process nominee image. Please upload a smaller JPG/PNG file.',
        });
        return;
      }
      setFormData((prev) => ({
        ...prev,
        nominees: prev.nominees?.map((n) => (n.id === nomineeId ? { ...n, [field]: compressed } : n)),
      }));
    } catch {
      if (file.size > 500_000) {
        setMessage({
          type: 'error',
          text: isBn ? 'নমিনীর ছবিটি সংকুচিত করা যায়নি। ৫০০KB-এর ছোট ছবি দিন।' : 'Could not compress nominee image. Please choose a file under 500KB.',
        });
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        setFormData((prev) => ({
          ...prev,
          nominees: prev.nominees?.map((n) => (n.id === nomineeId ? { ...n, [field]: reader.result as string } : n)),
        }));
      };
      reader.readAsDataURL(file);
    }
  };

  // Nominee handlers
  const handleAddNominee = () => {
    const newNominee: PartnerNominee = {
      id: `NOM-${Date.now()}`,
      fullName: '',
      fullNameEn: '',
      relation: 'সন্তান',
      dob: '2000-01-01',
      mobile: '',
      address: '',
      nidNumber: '',
      photoUrl: '',
      nidFrontUrl: '',
      nidBackUrl: '',
      sharePercentage: 0,
    };
    setFormData((prev) => ({
      ...prev,
      nominees: [...(prev.nominees || []), newNominee],
    }));
  };

  const handleRemoveNominee = (id: string) => {
    if ((formData.nominees?.length || 0) <= 1) {
      setMessage({
        type: 'error',
        text: isBn ? 'কমপক্ষে একজন নমিনী থাকা বাধ্যতামূলক।' : 'At least one nominee is required.',
      });
      return;
    }
    setFormData((prev) => ({
      ...prev,
      nominees: prev.nominees?.filter((n) => n.id !== id),
    }));
  };

  const handleNomineeChange = (id: string, field: keyof PartnerNominee, value: any) => {
    setFormData((prev) => ({
      ...prev,
      nominees: prev.nominees?.map((n) => (n.id === id ? { ...n, [field]: value } : n)),
    }));
  };

  // Save Draft
  const handleSaveDraft = () => {
    try {
      const saved = partnerApplicationService.saveDraft(
        formData,
        formData.fullNameBn || (isBn ? 'আবেদনকারী' : 'Applicant')
      );
      setFormData(saved);
      setMessage({
        type: 'success',
        text: isBn
          ? `খসড়া আবেদন সফলভাবে সংরক্ষিত হয়েছে (আবেদন কোড: ${saved.id})। আপনি পরবর্তীতে এটি সম্পন্ন করতে পারবেন।`
          : `Draft application saved successfully (Application Code: ${saved.id}). You can complete it later.`,
      });
      setTimeout(() => setMessage(null), 5000);
    } catch {
      setMessage({
        type: 'error',
        text: isBn ? 'খসড়া সংরক্ষণে ব্যর্থ হয়েছে।' : 'Failed to save draft.',
      });
    }
  };

  // Step Validation
  const validateStep = (step: number): boolean => {
    setMessage(null);

    // Step 1: Personal
    if (step === 1) {
      if (!formData.fullNameBn?.trim()) {
        setMessage({
          type: 'error',
          text: isBn ? 'আবেদনকারীর পূর্ণ নাম (বাংলায়) প্রদান করুন।' : 'Please enter full name in Bengali.',
        });
        return false;
      }
      if (!formData.fullNameEn?.trim()) {
        setMessage({
          type: 'error',
          text: isBn ? 'আবেদনকারীর পূর্ণ নাম (ইংরেজিতে) প্রদান করুন।' : 'Please enter full name in English.',
        });
        return false;
      }
      if (!formData.fatherName?.trim()) {
        setMessage({
          type: 'error',
          text: isBn ? 'পিতার নাম প্রদান করুন।' : "Please enter father's name.",
        });
        return false;
      }
      if (!formData.motherName?.trim()) {
        setMessage({
          type: 'error',
          text: isBn ? 'মাতার নাম প্রদান করুন।' : "Please enter mother's name.",
        });
        return false;
      }
      if (!formData.dob) {
        setMessage({
          type: 'error',
          text: isBn ? 'জন্মতারিখ প্রদান করুন।' : 'Please enter date of birth.',
        });
        return false;
      }
      if (!formData.occupation?.trim()) {
        setMessage({
          type: 'error',
          text: isBn ? 'পেশা উল্লেখ করুন।' : 'Please specify occupation.',
        });
        return false;
      }
      if (
        !formData.primaryMobile?.trim() ||
        formData.primaryMobile.length !== 11 ||
        !formData.primaryMobile.startsWith('01')
      ) {
        setMessage({
          type: 'error',
          text: isBn
            ? 'সঠিক ১১-সংখ্যার মোবাইল নম্বর দিন (যেমন: 01XXXXXXXXX)।'
            : 'Please enter a valid 11-digit mobile number (e.g., 01XXXXXXXXX).',
        });
        return false;
      }
      return true;
    }

    // Step 2: Address
    if (step === 2) {
      if (!formData.currentDistrict?.trim()) {
        setMessage({
          type: 'error',
          text: isBn ? 'বর্তমান ঠিকানার জেলা প্রদান করুন।' : 'Please enter current district.',
        });
        return false;
      }
      if (!formData.currentUpazila?.trim()) {
        setMessage({
          type: 'error',
          text: isBn ? 'বর্তমান ঠিকানার উপজেলা/থানা প্রদান করুন।' : 'Please enter current upazila/thana.',
        });
        return false;
      }
      if (!formData.currentVillageArea?.trim()) {
        setMessage({
          type: 'error',
          text: isBn ? 'বর্তমান ঠিকানার গ্রাম/এলাকা প্রদান করুন।' : 'Please enter current village/area.',
        });
        return false;
      }
      if (!formData.isPermanentSameAsCurrent) {
        if (!formData.permDistrict?.trim() || !formData.permUpazila?.trim() || !formData.permVillageArea?.trim()) {
          setMessage({
            type: 'error',
            text: isBn
              ? 'স্থায়ী ঠিকানার জেলা, উপজেলা/থানা ও গ্রাম/এলাকা পূরণ করুন।'
              : 'Please fill in permanent district, upazila/thana, and village/area.',
          });
          return false;
        }
      }
      return true;
    }

    // Step 3: Identity
    if (step === 3) {
      const nidClean = formData.nid?.trim() || '';
      if (!nidClean || (nidClean.length !== 10 && nidClean.length !== 13 && nidClean.length !== 17)) {
        setDuplicateNidMatch(null);
        setMessage({
          type: 'error',
          text: isBn ? '১০, ১৩ অথবা ১৭ সংখ্যার সঠিক NID নম্বর দিন।' : 'Please enter a valid 10, 13, or 17-digit NID number.',
        });
        return false;
      }
      // Check Duplicate NID
      const match = partnerApplicationService.findExistingByNid(nidClean, formData.id);
      if (match) {
        if (match.type === 'PARTNER') {
          setDuplicateNidMatch({
            type: 'PARTNER',
            id: match.partner.id,
            name: match.partner.partnerName,
          });
        } else {
          setDuplicateNidMatch({
            type: 'APPLICATION',
            id: match.application.id,
            name: match.application.fullNameBn,
            status: match.application.status,
          });
        }
        const dup = partnerApplicationService.checkNidDuplicate(nidClean, formData.id);
        setMessage({
          type: 'error',
          text:
            dup.message ||
            (isBn ? 'এই NID নম্বরটি সিস্টেমে ইতিমধ্যে ব্যবহৃত হয়েছে।' : 'This NID number is already registered in the system.'),
        });
        return false;
      }
      setDuplicateNidMatch(null);
      return true;
    }

    // Step 4: Family (Optional spouse info)
    if (step === 4) {
      return true;
    }

    // Step 5: Nominees
    if (step === 5) {
      const nominees = formData.nominees || [];
      if (nominees.length === 0) {
        setMessage({
          type: 'error',
          text: isBn ? 'কমপক্ষে একজন নমিনী যোগ করা আবশ্যক।' : 'At least one nominee must be added.',
        });
        return false;
      }
      for (let i = 0; i < nominees.length; i++) {
        const nom = nominees[i];
        if (!nom.fullName.trim()) {
          setMessage({
            type: 'error',
            text: isBn ? `নমিনী #${i + 1}-এর নাম প্রদান করুন।` : `Please enter name for nominee #${i + 1}.`,
          });
          return false;
        }
        if (!nom.relation.trim()) {
          setMessage({
            type: 'error',
            text: isBn ? `নমিনী #${i + 1}-এর সম্পর্ক উল্লেখ করুন।` : `Please specify relation for nominee #${i + 1}.`,
          });
          return false;
        }
        if (!nom.nidNumber.trim()) {
          setMessage({
            type: 'error',
            text: isBn ? `নমিনী #${i + 1}-এর NID নম্বর প্রদান করুন।` : `Please enter NID number for nominee #${i + 1}.`,
          });
          return false;
        }
      }
      const sumShare = nominees.reduce((acc, curr) => acc + (Number(curr.sharePercentage) || 0), 0);
      if (sumShare !== 100) {
        setMessage({
          type: 'error',
          text: isBn
            ? `সকল নমিনীর অংশের যোগফল অবশ্যই ১০০% হতে হবে (বর্তমানে: ${sumShare}%)।`
            : `Total nominee share must equal 100% (currently: ${sumShare}%).`,
        });
        return false;
      }
      return true;
    }

    // Step 6: Emergency Contact
    if (step === 6) {
      if (!formData.emergencyContactName?.trim()) {
        setMessage({
          type: 'error',
          text: isBn ? 'জরুরি যোগাযোগের ব্যক্তির নাম দিন।' : 'Please enter emergency contact name.',
        });
        return false;
      }
      if (!formData.emergencyContactRelation?.trim()) {
        setMessage({
          type: 'error',
          text: isBn ? 'জরুরি যোগাযোগের ব্যক্তির সাথে সম্পর্ক দিন।' : 'Please enter relationship with emergency contact.',
        });
        return false;
      }
      if (
        !formData.emergencyContactMobile?.trim() ||
        formData.emergencyContactMobile.length !== 11 ||
        !formData.emergencyContactMobile.startsWith('01')
      ) {
        setMessage({
          type: 'error',
          text: isBn
            ? 'জরুরি যোগাযোগের সঠিক ১১-সংখ্যার মোবাইল নম্বর দিন।'
            : 'Please enter a valid 11-digit mobile number for emergency contact.',
        });
        return false;
      }
      return true;
    }

    // Step 7: Professional Info
    if (step === 7) {
      if (!formData.occupation?.trim()) {
        setMessage({
          type: 'error',
          text: isBn ? 'পেশা উল্লেখ করুন।' : 'Please specify occupation.',
        });
        return false;
      }
      return true;
    }

    // Step 8: Partnership & Agreement
    if (step === 8) {
      if (!formData.rulesAgreed) {
        setMessage({
          type: 'error',
          text: isBn
            ? 'সমিতির নিয়মাবলী ও চুক্তিপত্রে সম্মতি প্রদান আবশ্যক।'
            : 'Agreement to the society rules and partnership deed is required.',
        });
        return false;
      }
      if (!formData.declarationAccepted) {
        setMessage({
          type: 'error',
          text: isBn
            ? 'প্রদত্ত তথ্য সঠিক হওয়ার ঘোষণায় সম্মতি প্রদান করুন।'
            : 'Please confirm the declaration that all provided information is accurate.',
        });
        return false;
      }
      if (!formData.applicantSignatureUrl) {
        setMessage({
          type: 'error',
          text: isBn ? 'আবেদনকারীর ডিজিটাল স্বাক্ষর প্রদান অথবা আপলোড করুন।' : 'Please draw or upload the applicant signature.',
        });
        return false;
      }
      return true;
    }

    return true;
  };

  const handleNext = () => {
    if (validateStep(currentStep)) {
      setCurrentStep((prev) => Math.min(totalSteps, prev + 1));
      setMessage(null);
    }
  };

  const handlePrev = () => {
    setMessage(null);
    setCurrentStep((prev) => Math.max(1, prev - 1));
  };

  const handleLoadExistingApplication = (appId: string) => {
    const existing = partnerApplicationService.getApplicationById(appId);
    if (!existing) return;
    setFormData({ ...existing });
    setPreferredUserId(existing.preferredLoginUserId || '');
    setDuplicateNidMatch(null);
    setMessage({
      type: 'success',
      text: isBn
        ? `আবেদন #${existing.id} (${existing.fullNameBn}) ফরমে লোড করা হয়েছে। আপনি তথ্য যাচাই করে পরের ধাপে এগোতে পারবেন।`
        : `Application #${existing.id} (${existing.fullNameEn || existing.fullNameBn}) loaded. You may verify and proceed.`,
    });
  };

  // Final Submit
  const handleFinalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    for (let s = 1; s <= 8; s++) {
      if (!validateStep(s)) {
        setCurrentStep(s);
        return;
      }
    }

    // Validate optional credentials
    if (preferredUserId.trim()) {
      const cleanUser = preferredUserId.trim();
      if (cleanUser.length < 3) {
        setMessage({
          type: 'error',
          text: isBn ? 'ইউজার আইডি কমপক্ষে ৩ অক্ষরের হতে হবে।' : 'User ID must be at least 3 characters.',
        });
        setCurrentStep(10);
        return;
      }
      if (!partnerService.isLoginUserIdAvailable(cleanUser, formData.id)) {
        setMessage({
          type: 'error',
          text: isBn
            ? `ইউজার আইডি "${cleanUser}" ইতিমধ্যে ব্যবহৃত হচ্ছে। অন্য আইডি দিন।`
            : `User ID "${cleanUser}" is already taken. Please choose another.`,
        });
        setCurrentStep(10);
        return;
      }
    }

    let passHash = formData.preferredPasswordHash || '';
    if (preferredPassword) {
      if (preferredPassword.length < 6) {
        setMessage({
          type: 'error',
          text: isBn ? 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।' : 'Password must be at least 6 characters.',
        });
        setCurrentStep(10);
        return;
      }
      if (preferredPassword !== confirmPassword) {
        setMessage({
          type: 'error',
          text: isBn ? 'উভয় পাসওয়ার্ড একই হতে হবে।' : 'Both passwords must match.',
        });
        setCurrentStep(10);
        return;
      }
      passHash = await hashPassword(preferredPassword);
    }

    setIsSubmitting(true);
    try {
      const actorFallback = isBn ? 'আবেদনকারী' : 'Applicant';
      const saved = partnerApplicationService.saveDraft(
        {
          ...formData,
          isMobileVerified: true,
          status: formData.status === 'CORRECTION_REQUIRED' ? 'CORRECTION_REQUIRED' : 'PENDING',
          preferredLoginUserId: preferredUserId.trim() || formData.preferredLoginUserId || undefined,
          preferredPasswordHash: passHash || undefined,
          hasPreferredCredentials: Boolean(preferredUserId.trim() || passHash || formData.hasPreferredCredentials),
          submittedByPartnerId: submittedByPartnerId || formData.submittedByPartnerId,
          submittedByPartnerName: submittedByPartnerName || formData.submittedByPartnerName,
          submittedByRole: submittedByPartnerId ? 'PARTNER' : formData.submittedByRole,
        },
        submittedByPartnerName ? `${submittedByPartnerName} (${submittedByPartnerId})` : formData.fullNameBn || actorFallback
      );

      const result = partnerApplicationService.submitApplication(
        saved.id,
        submittedByPartnerName ? `${submittedByPartnerName} (${submittedByPartnerId})` : formData.fullNameBn || actorFallback
      );

      if (result.success && result.application) {
        let finalApplication = result.application;
        if (isAdminMode && autoApproveAndActivate) {
          const approvalRes = await partnerApplicationService.superAdminFinalApproval({
            applicationId: result.application.id,
            approvedTotalInvestment: Math.max(0, Number(autoTotalCapital) || 500000),
            approvedInitialDeposit: Math.max(0, Number(autoInitialDeposit) || 10000),
            approvedSharePercent: Math.max(0.1, Number(autoSharePercent) || 10),
            actor: isBn ? 'সমিতি পরিচালনা পর্ষদ' : 'Society Managing Authority',
            superAdminNotes: isBn
              ? 'আবেদন জমার সাথে সাথে সরাসরি অনুমোদিত ও সক্রিয়'
              : 'Directly approved and activated upon application submission',
            customLoginUserId: preferredUserId.trim() || result.application.preferredLoginUserId || undefined,
            preferredPlainPassword: preferredPassword.trim() || undefined,
            designation: autoDesignation || 'সাধারণ অংশীদার',
          });
          if (approvalRes.success && approvalRes.partnerId) {
            finalApplication = approvalRes.application || result.application;
            setActivatedPartnerInfo({
              partnerId: approvalRes.partnerId,
              loginUserId: approvalRes.loginUserId || '',
              initialPassword: approvalRes.initialPassword,
            });
          } else {
            setMessage({ type: 'error', text: approvalRes.message });
          }
        }
        setSubmittedApp(finalApplication);
        onSubmitted?.(finalApplication);
      } else {
        setMessage({ type: 'error', text: result.message });
      }
    } catch {
      setMessage({
        type: 'error',
        text: isBn ? 'আবেদন দাখিলের সময় ত্রুটি ঘটেছে।' : 'An error occurred while submitting the application.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // 10 Steps Meta
  const stepMeta = [
    { num: 1, title: isBn ? 'ব্যক্তিগত তথ্য' : 'Personal Info' },
    { num: 2, title: isBn ? 'ঠিকানা' : 'Address' },
    { num: 3, title: isBn ? 'পরিচয়পত্র' : 'Identity' },
    { num: 4, title: isBn ? 'পারিবারিক তথ্য' : 'Family Info' },
    { num: 5, title: isBn ? 'নমিনি তথ্য' : 'Nominees' },
    { num: 6, title: isBn ? 'জরুরি যোগাযোগ' : 'Emergency' },
    { num: 7, title: isBn ? 'পেশাগত তথ্য' : 'Profession' },
    { num: 8, title: isBn ? 'পার্টনারশিপ সম্মতি' : 'Consent' },
    { num: 9, title: isBn ? 'তথ্য যাচাই' : 'Review' },
    { num: 10, title: isBn ? 'আবেদন জমা' : 'Submit' },
  ];

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-[80] bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto animate-fadeIn">
      <div className="bg-white rounded-2xl sm:rounded-3xl max-w-4xl w-full shadow-2xl border border-slate-200 overflow-hidden my-auto max-h-[95dvh] flex flex-col">
        {/* Top Header */}
        <div className="px-3.5 py-3 sm:px-5 sm:py-4 bg-gradient-to-r from-[#1E3A8A] via-[#1E40AF] to-[#0284C7] text-white flex items-center justify-between gap-2 shrink-0 shadow-md">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-white/15 backdrop-blur-xs flex items-center justify-center border border-white/20 shadow-inner shrink-0">
              <Briefcase className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-sm sm:text-lg font-black font-bengali tracking-tight leading-snug truncate">
                {isBn ? 'BBL SOMITI – অংশীদার ভর্তি আবেদন ফরম' : 'BBL SOMITI – Partner Admission Application'}
              </h2>
              <p className="text-[11px] sm:text-xs text-blue-100 font-sans truncate mt-0.5">
                {formData.id
                  ? isBn
                    ? `১০ ধাপ ডিজিটাল ফরম · আবেদন কোড: ${formData.id}`
                    : `10-Step Digital Form · Application Code: ${formData.id}`
                  : isBn
                  ? '১০ ধাপ ডিজিটাল ফরম · সম্পূর্ণ ফি-মুক্ত ও স্বচ্ছ আবেদন প্রক্রিয়া'
                  : '10-Step Digital Form · Fee-Free & Transparent Application Process'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[36px] min-h-[36px] flex items-center justify-center text-white/80 hover:text-white rounded-full hover:bg-white/10 transition-colors cursor-pointer shrink-0"
            title={isBn ? 'বন্ধ করুন' : 'Close'}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Success Screen after Final Submission (Printable Receipt) */}
        {submittedApp ? (
          <div className="p-6 sm:p-10 text-center space-y-6 overflow-y-auto flex-1 font-sans">
            <div className="w-20 h-20 rounded-full bg-emerald-100 text-emerald-600 mx-auto flex items-center justify-center shadow-inner ring-8 ring-emerald-50">
              <CheckCircle2 className="w-12 h-12" />
            </div>

            <div className="space-y-1">
              <h3 className="text-xl sm:text-2xl font-black text-slate-900 font-bengali">
                {activatedPartnerInfo
                  ? isBn
                    ? 'পার্টনার অ্যাকাউন্ট সফলভাবে তৈরি ও সক্রিয় হয়েছে!'
                    : 'Partner Account Created & Activated Successfully!'
                  : isBn
                  ? 'অংশীদারিত্ব আবেদন সফলভাবে জমা হয়েছে!'
                  : 'Partnership Application Submitted Successfully!'}
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 font-bengali max-w-lg mx-auto">
                {activatedPartnerInfo
                  ? isBn
                    ? 'পার্টনার অ্যাকাউন্টটি ডিরেক্টরিতে যুক্ত হয়েছে এবং নিচের ইউজার আইডি ও পাসওয়ার্ড দিয়ে লগইন করা যাবে।'
                    : 'The partner account has been added to the directory and can log in using the credentials below.'
                  : isBn
                  ? 'আপনার আবেদনপত্রটি সফলভাবে দাখিল হয়েছে। কোনো ভর্তি ফি বা ডিপোজিট গ্রহণ করা হয়নি।'
                  : 'Your application has been submitted successfully. No admission fee or deposit was collected.'}
              </p>
            </div>

            {/* Printable Application Receipt Voucher */}
            <div className="p-4 sm:p-6 bg-slate-50 border-2 border-slate-300 rounded-2xl max-w-lg mx-auto text-left space-y-3.5 shadow-sm print:m-0 print:border-none">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <span className="text-xs font-bold text-slate-500 font-bengali">
                  {isBn ? 'ইউনিক আবেদন আইডি:' : 'Unique Application ID:'}
                </span>
                <span className="font-mono font-black text-blue-800 text-sm sm:text-base">{submittedApp.id}</span>
              </div>

              {activatedPartnerInfo && (
                <div className="p-3 bg-emerald-50 border border-emerald-300 rounded-xl space-y-2 text-xs font-bengali">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-emerald-800">{isBn ? 'পার্টনার আইডি:' : 'Partner ID:'}</span>
                    <span className="font-mono font-black text-sm text-emerald-900 bg-white px-2.5 py-0.5 rounded-lg border border-emerald-300">
                      {activatedPartnerInfo.partnerId}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-emerald-800">{isBn ? 'লগইন ইউজার আইডি:' : 'Login User ID:'}</span>
                    <span className="font-mono font-bold text-slate-900">{activatedPartnerInfo.loginUserId}</span>
                  </div>
                  {activatedPartnerInfo.initialPassword && (
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-emerald-800">{isBn ? 'লগইন পাসওয়ার্ড:' : 'Login Password:'}</span>
                      <span className="font-mono font-bold text-slate-900">{activatedPartnerInfo.initialPassword}</span>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 text-xs border-b border-slate-200 pb-3 font-bengali">
                <div>
                  <span className="text-slate-400 block text-xs">{isBn ? 'আবেদনকারীর নাম' : 'Applicant Name'}</span>
                  <span className="font-bold text-slate-900 text-sm">
                    {isBn ? submittedApp.fullNameBn : (submittedApp.fullNameEn || submittedApp.fullNameBn)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-xs">{isBn ? 'মোবাইল নম্বর' : 'Mobile Number'}</span>
                  <span className="font-mono font-bold text-slate-900">{submittedApp.primaryMobile}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-xs">{isBn ? 'জাতীয় পরিচয়পত্র (NID)' : 'National ID (NID)'}</span>
                  <span className="font-mono font-bold text-slate-800">{submittedApp.nid}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-xs">{isBn ? 'আবেদনের তারিখ' : 'Submission Date'}</span>
                  <span className="font-mono text-slate-700 text-xs">
                    {new Date(submittedApp.submissionTimestamp || submittedApp.createdAt).toLocaleDateString(
                      isBn ? 'bn-BD' : 'en-US'
                    )}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-xs font-bold text-slate-600 font-bengali">
                  {isBn ? 'আবেদনের বর্তমান অবস্থা:' : 'Current Status:'}
                </span>
                {activatedPartnerInfo ? (
                  <span className="px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 font-black font-mono text-xs border border-emerald-300 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-600"></span>
                    {isBn ? 'ACTIVE (সক্রিয় অ্যাকাউন্ট)' : 'ACTIVE (Active Account)'}
                  </span>
                ) : (
                  <span className="px-3 py-1 rounded-full bg-amber-100 text-amber-800 font-black font-mono text-xs border border-amber-300 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse"></span>
                    {isBn ? 'PENDING (যাচাইকরণাধীন)' : 'PENDING (Under Review)'}
                  </span>
                )}
              </div>

              <div className="p-3 bg-blue-50/80 rounded-xl border border-blue-200 text-xs text-blue-900 font-bengali leading-relaxed">
                {activatedPartnerInfo ? (
                  <>
                    ✅ <span className="font-bold">{isBn ? 'সক্রিয়:' : 'Active:'}</span>{' '}
                    {isBn
                      ? 'পার্টনার এখন ডিরেক্টরিতে দৃশ্যমান এবং পোর্টালে লগইন করতে পারবেন।'
                      : 'The partner is now visible in the directory and can log in to the portal.'}
                  </>
                ) : (
                  <>
                    💡 <span className="font-bold">{isBn ? 'গুরুত্বপূর্ণ তথ্য:' : 'Important Note:'}</span>{' '}
                    {isBn
                      ? 'আবেদনটি "ভর্তি ও আবেদন" ট্যাবে PENDING অবস্থায় সংরক্ষিত হয়েছে। সমিতির পরিচালনা পর্ষদ অনুমোদন দিলেই এটি সক্রিয় পার্টনার হিসেবে ডিরেক্টরিতে দেখাবে এবং লগইন করা যাবে।'
                      : 'The application is saved as PENDING under "Admissions & Applications". Once approved by the Managing Authority, it will appear in the active Partner Directory for portal login.'}
                  </>
                )}
              </div>
            </div>

            <div className="pt-2 flex flex-wrap items-center justify-center gap-3 font-bengali">
              <button
                onClick={() => window.print()}
                className="px-6 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold flex items-center gap-2 border border-slate-300 cursor-pointer shadow-xs"
              >
                <Printer className="w-4 h-4 text-slate-600" />
                <span>{isBn ? 'প্রাপ্তিস্বীকার রসিদ প্রিন্ট করুন' : 'Print Acknowledgment Receipt'}</span>
              </button>
              <button
                onClick={onClose}
                className="px-8 py-2.5 bg-[#10B981] hover:bg-[#059669] text-white rounded-xl text-xs font-bold cursor-pointer shadow-md"
              >
                {isBn ? 'ড্যাশবোর্ডে ফিরে যান' : 'Back to Dashboard'}
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* 10-Step Connected Progress Bar */}
            <div className="bg-slate-50 border-b border-slate-200 px-2.5 sm:px-6 py-2.5 sm:py-3.5 shrink-0 overflow-x-auto scrollbar-none">
              <div className="min-w-[820px] flex items-start justify-between relative px-3 sm:px-4">
                {/* Connecting Background Line */}
                <div className="absolute left-8 right-8 top-3.5 sm:top-4 h-0.5 bg-slate-300 -z-0" />
                {/* Connecting Active Fill Line */}
                <div
                  className="absolute left-8 top-3.5 sm:top-4 h-0.5 bg-[#10B981] -z-0 transition-all duration-300"
                  style={{
                    width: `${((currentStep - 1) / (totalSteps - 1)) * (100 - (16 / 820) * 100)}%`,
                  }}
                />

                {stepMeta.map((s) => {
                  const isCompleted = s.num < currentStep;
                  const isActive = s.num === currentStep;

                  return (
                    <div
                      key={s.num}
                      onClick={() => {
                        if (s.num < currentStep) setCurrentStep(s.num);
                      }}
                      className={`flex flex-col items-center relative z-10 select-none ${
                        s.num < currentStep ? 'cursor-pointer group' : 'cursor-default'
                      }`}
                      style={{ width: `${100 / totalSteps}%` }}
                    >
                      {/* Circle Node */}
                      <div
                        className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center font-bold text-xs transition-all duration-200 shadow-xs shrink-0 ${
                          isCompleted
                            ? 'bg-[#10B981] text-white ring-2 ring-[#10B981]/30'
                            : isActive
                            ? 'bg-[#1E3A8A] text-white ring-4 ring-blue-500/20 scale-105'
                            : 'bg-white text-slate-500 border-2 border-slate-300'
                        }`}
                      >
                        {isCompleted ? <Check className="w-3.5 h-3.5 stroke-[3]" /> : s.num}
                      </div>

                      {/* Label underneath */}
                      <div className="mt-1.5 text-center leading-tight px-0.5">
                        <span
                          className={`block text-[11px] sm:text-xs font-bengali font-bold whitespace-nowrap ${
                            isActive
                              ? 'text-blue-900'
                              : isCompleted
                              ? 'text-[#10B981]'
                              : 'text-slate-400'
                          }`}
                        >
                          {s.title}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Error / Success Toast Banner */}
            {message && (
              <div
                className={`px-4 py-2.5 text-xs font-bengali font-bold flex items-center justify-between shrink-0 ${
                  message.type === 'error'
                    ? 'bg-rose-50 text-rose-800 border-b border-rose-200'
                    : 'bg-emerald-50 text-emerald-800 border-b border-emerald-200'
                }`}
              >
                <div className="flex items-center gap-2">
                  {message.type === 'error' ? (
                    <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                  )}
                  <span>{message.text}</span>
                </div>
                <button onClick={() => setMessage(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* STEP FORM BODY */}
            <div className="p-3 sm:p-6 overflow-y-auto flex-1 font-sans text-xs bg-slate-50/40">
              {/* STEP 01 – ব্যক্তিগত তথ্য */}
              {currentStep === 1 && (
                <div className="bg-white p-3.5 sm:p-5 rounded-xl sm:rounded-2xl border border-slate-200 shadow-xs space-y-3.5 sm:space-y-4 font-bengali">
                  <div className="border-b border-slate-100 pb-2.5">
                    <h4 className="font-extrabold text-sm sm:text-base text-slate-900 flex items-center gap-2">
                      <User className="w-4 h-4 text-blue-700" />
                      <span>{isBn ? 'ধাপ ০১ – ব্যক্তিগত তথ্য' : 'STEP 01 – Personal Information'}</span>
                    </h4>
                    <p className="text-xs text-slate-500">
                      {isBn
                        ? 'আপনার জাতীয় পরিচয়পত্র অনুযায়ী সঠিক তথ্য দিন।'
                        : 'Please enter accurate information matching your National ID.'}
                    </p>
                  </div>

                  {/* Full Names */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="font-bold text-slate-800 block mb-1">
                        {isBn ? 'পূর্ণ নাম (বাংলা) *' : 'Full Name (Bengali) *'}
                      </label>
                      <input
                        type="text"
                        value={formData.fullNameBn || ''}
                        onChange={(e) => setFormData({ ...formData, fullNameBn: e.target.value })}
                        placeholder={isBn ? 'যেমন: মোঃ কামরুল ইসলাম' : 'e.g. মোঃ কামরুল ইসলাম'}
                        className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-900 focus:bg-white focus:border-blue-500 outline-none"
                        required
                      />
                    </div>

                    <div>
                      <label className="font-bold text-slate-800 block mb-1">
                        {isBn ? 'পূর্ণ নাম (ইংরেজি) *' : 'Full Name (English) *'}
                      </label>
                      <input
                        type="text"
                        value={formData.fullNameEn || ''}
                        onChange={(e) => setFormData({ ...formData, fullNameEn: e.target.value.toUpperCase() })}
                        placeholder="MD. KAMRUL ISLAM"
                        className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono uppercase font-bold text-slate-900 focus:bg-white focus:border-blue-500 outline-none"
                        required
                      />
                    </div>
                  </div>

                  {/* Parents Names */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="font-bold text-slate-800 block mb-1">
                        {isBn ? 'পিতার নাম *' : "Father's Name *"}
                      </label>
                      <input
                        type="text"
                        value={formData.fatherName || ''}
                        onChange={(e) => setFormData({ ...formData, fatherName: e.target.value })}
                        placeholder={isBn ? 'পিতার নাম' : "Father's Name"}
                        className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold"
                        required
                      />
                    </div>

                    <div>
                      <label className="font-bold text-slate-800 block mb-1">
                        {isBn ? 'মাতার নাম *' : "Mother's Name *"}
                      </label>
                      <input
                        type="text"
                        value={formData.motherName || ''}
                        onChange={(e) => setFormData({ ...formData, motherName: e.target.value })}
                        placeholder={isBn ? 'মাতার নাম' : "Mother's Name"}
                        className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold"
                        required
                      />
                    </div>
                  </div>

                  {/* DOB, Gender & Marital Status */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    <div>
                      <label className="font-bold text-slate-800 block mb-1">
                        {isBn ? 'জন্মতারিখ *' : 'Date of Birth *'}
                      </label>
                      <input
                        type="date"
                        value={formData.dob || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setFormData({ ...formData, dob: val, age: calculateAge(val) });
                        }}
                        className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold"
                        required
                      />
                      <span className="text-xs text-slate-400 block mt-0.5 font-sans">
                        {isBn ? `বয়স: ${formData.age ?? 0} বছর` : `Age: ${formData.age ?? 0} Years`}
                      </span>
                    </div>

                    <div>
                      <label className="font-bold text-slate-800 block mb-1">{isBn ? 'লিঙ্গ *' : 'Gender *'}</label>
                      <div className="flex gap-3 p-2 bg-slate-50 border border-slate-200 rounded-xl">
                        {(['পুরুষ', 'মহিলা', 'অন্যান্য'] as const).map((g) => (
                          <label key={g} className="flex items-center gap-1.5 cursor-pointer font-bold text-slate-700">
                            <input
                              type="radio"
                              name="gender"
                              value={g}
                              checked={formData.gender === g}
                              onChange={() => setFormData({ ...formData, gender: g })}
                              className="text-blue-600 focus:ring-blue-500"
                            />
                            <span>
                              {g === 'পুরুষ'
                                ? isBn
                                  ? 'পুরুষ'
                                  : 'Male'
                                : g === 'মহিলা'
                                ? isBn
                                  ? 'মহিলা'
                                  : 'Female'
                                : isBn
                                ? 'অন্যান্য'
                                : 'Other'}
                            </span>
                          </label>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="font-bold text-slate-800 block mb-1">
                        {isBn ? 'বৈবাহিক অবস্থা *' : 'Marital Status *'}
                      </label>
                      <select
                        value={formData.maritalStatus || 'বিবাহিত'}
                        onChange={(e) => setFormData({ ...formData, maritalStatus: e.target.value as any })}
                        className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold"
                      >
                        <option value="বিবাহিত">{isBn ? 'বিবাহিত' : 'Married'}</option>
                        <option value="অবিবাহিত">{isBn ? 'অবিবাহিত' : 'Unmarried'}</option>
                        <option value="অন্যান্য">{isBn ? 'অন্যান্য' : 'Other'}</option>
                      </select>
                    </div>
                  </div>

                  {/* Occupation & Mobile Number */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="font-bold text-slate-800 block mb-1">
                        {isBn ? 'পেশা *' : 'Occupation *'}
                      </label>
                      <input
                        type="text"
                        value={formData.occupation || ''}
                        onChange={(e) => setFormData({ ...formData, occupation: e.target.value })}
                        placeholder={isBn ? 'যেমন: ব্যবসায়ী / চাকরিজীবী' : 'e.g. Business / Service'}
                        className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold"
                        required
                      />
                    </div>

                    <div>
                      <label className="font-bold text-slate-800 block mb-1">
                        {isBn ? 'মোবাইল নম্বর *' : 'Mobile Number *'}
                      </label>
                      <input
                        type="tel"
                        maxLength={11}
                        value={formData.primaryMobile || ''}
                        onChange={(e) => {
                          const val = e.target.value.replace(/\D/g, '');
                          setFormData({ ...formData, primaryMobile: val });
                        }}
                        placeholder="01XXXXXXXXX"
                        className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold text-slate-900"
                        required
                      />
                      <span className="text-xs text-slate-400 block mt-0.5 font-sans">
                        {isBn ? 'প্রাথমিক মোবাইল নম্বর (১১ ডিজিট)' : 'Primary Phone Number (11 Digits)'}
                      </span>
                    </div>
                  </div>

                  {/* Profile Photo */}
                  <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200">
                    <label className="font-bold text-slate-800 block mb-2">
                      {isBn ? 'প্রোফাইল ছবি *' : 'Profile Photo *'}
                    </label>
                    <div className="flex flex-wrap items-center gap-4">
                      {formData.photoUrl ? (
                        <div className="relative">
                          <img
                            src={formData.photoUrl}
                            alt="Profile"
                            className="w-20 h-24 rounded-xl object-cover border-2 border-blue-600 shadow-md"
                          />
                          <button
                            type="button"
                            onClick={() => setFormData({ ...formData, photoUrl: '' })}
                            className="absolute -top-2 -right-2 bg-rose-600 text-white rounded-full p-1 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="w-20 h-24 rounded-xl bg-slate-200 border-2 border-dashed border-slate-300 flex flex-col items-center justify-center text-slate-400">
                          <User className="w-8 h-8 text-slate-400 mb-1" />
                          <span className="text-xs">{isBn ? 'ছবি নির্বাচন' : 'Select Photo'}</span>
                        </div>
                      )}
                      <div className="space-y-1 flex-1 min-w-0">
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => handleFileUpload('photoUrl', e)}
                          className="w-full max-w-full text-xs file:mr-2.5 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-blue-600 file:text-white hover:file:bg-blue-700 cursor-pointer"
                        />
                        <span className="text-xs text-slate-500 block font-sans">
                          {isBn
                            ? 'সদ্য তোলা পাসপোর্ট সাইজ ছবি (JPG/PNG, সর্বোচ্চ ৮ MB)'
                            : 'Recent passport-size photo (JPG/PNG, max 8 MB)'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 02 – ঠিকানা */}
              {currentStep === 2 && (
                <div className="bg-white p-3.5 sm:p-5 rounded-xl sm:rounded-2xl border border-slate-200 shadow-xs space-y-3.5 sm:space-y-4 font-bengali">
                  <div className="border-b border-slate-100 pb-2.5">
                    <h4 className="font-extrabold text-sm sm:text-base text-slate-900 flex items-center gap-2">
                      <MapPin className="w-4 h-4 text-blue-700" />
                      <span>{isBn ? 'ধাপ ০২ – ঠিকানা' : 'STEP 02 – Address Information'}</span>
                    </h4>
                    <p className="text-xs text-slate-500">
                      {isBn ? 'বর্তমান এবং স্থায়ী ঠিকানার তথ্য দিন।' : 'Provide your current and permanent address.'}
                    </p>
                  </div>

                  {/* Current Address */}
                  <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
                    <span className="font-bold text-slate-900 text-xs block border-b border-slate-200 pb-1.5">
                      {isBn ? '১. বর্তমান ঠিকানা' : '1. Current Address'}
                    </span>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="font-bold text-slate-700 block mb-1">{isBn ? 'দেশ *' : 'Country *'}</label>
                        <input
                          type="text"
                          value={formData.currentCountry || (isBn ? 'বাংলাদেশ' : 'Bangladesh')}
                          onChange={(e) => setFormData({ ...formData, currentCountry: e.target.value })}
                          className="w-full p-2.5 bg-white border border-slate-300 rounded-xl font-bold"
                          required
                        />
                      </div>
                      <div>
                        <label className="font-bold text-slate-700 block mb-1">{isBn ? 'জেলা *' : 'District *'}</label>
                        <input
                          type="text"
                          value={formData.currentDistrict || (isBn ? 'ঢাকা' : 'Dhaka')}
                          onChange={(e) => setFormData({ ...formData, currentDistrict: e.target.value })}
                          className="w-full p-2.5 bg-white border border-slate-300 rounded-xl font-bold"
                          required
                        />
                      </div>
                      <div>
                        <label className="font-bold text-slate-700 block mb-1">
                          {isBn ? 'উপজেলা / থানা *' : 'Upazila / Thana *'}
                        </label>
                        <input
                          type="text"
                          value={formData.currentUpazila || ''}
                          onChange={(e) => setFormData({ ...formData, currentUpazila: e.target.value })}
                          placeholder={isBn ? 'যেমন: মিরপুর / সদর' : 'e.g. Mirpur / Sadar'}
                          className="w-full p-2.5 bg-white border border-slate-300 rounded-xl font-bold"
                          required
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="font-bold text-slate-700 block mb-1">
                          {isBn ? 'গ্রাম / এলাকা *' : 'Village / Area *'}
                        </label>
                        <input
                          type="text"
                          value={formData.currentVillageArea || ''}
                          onChange={(e) => setFormData({ ...formData, currentVillageArea: e.target.value })}
                          placeholder={isBn ? 'গ্রাম, পাড়া বা এলাকা' : 'Village, neighborhood, or area'}
                          className="w-full p-2.5 bg-white border border-slate-300 rounded-xl font-bold"
                          required
                        />
                      </div>
                      <div>
                        <label className="font-bold text-slate-700 block mb-1">
                          {isBn ? 'সম্পূর্ণ বর্তমান ঠিকানা (স্বয়ংক্রিয়)' : 'Full Current Address (Auto Compiled)'}
                        </label>
                        <input
                          type="text"
                          value={formData.currentAddress || ''}
                          readOnly
                          className="w-full p-2.5 bg-slate-100 border border-slate-200 rounded-xl text-slate-700 font-medium"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Auto Copy Checkbox */}
                  <div className="p-3 bg-blue-50/70 rounded-xl border border-blue-200 flex items-center justify-between">
                    <label className="flex items-center gap-2 cursor-pointer text-slate-900 font-bold text-xs select-none">
                      <input
                        type="checkbox"
                        checked={formData.isPermanentSameAsCurrent}
                        onChange={(e) => setFormData({ ...formData, isPermanentSameAsCurrent: e.target.checked })}
                        className="w-4 h-4 text-blue-600 rounded cursor-pointer"
                      />
                      <span>{isBn ? 'বর্তমান ও স্থায়ী ঠিকানা একই' : 'Permanent address is same as current address'}</span>
                    </label>
                    <span className="text-xs text-blue-800 font-mono font-bold">
                      {formData.isPermanentSameAsCurrent
                        ? isBn
                          ? 'স্বয়ংক্রিয় কপি সক্রিয়'
                          : 'Auto-copy active'
                        : isBn
                        ? 'আলাদা পূরণ করুন'
                        : 'Fill separately'}
                    </span>
                  </div>

                  {/* Permanent Address (if different) */}
                  {!formData.isPermanentSameAsCurrent && (
                    <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3 animate-fadeIn">
                      <span className="font-bold text-slate-900 text-xs block border-b border-slate-200 pb-1.5">
                        {isBn ? '২. স্থায়ী ঠিকানা' : '2. Permanent Address'}
                      </span>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="font-bold text-slate-700 block mb-1">{isBn ? 'দেশ *' : 'Country *'}</label>
                          <input
                            type="text"
                            value={formData.permCountry || (isBn ? 'বাংলাদেশ' : 'Bangladesh')}
                            onChange={(e) => setFormData({ ...formData, permCountry: e.target.value })}
                            className="w-full p-2.5 bg-white border border-slate-300 rounded-xl font-bold"
                            required
                          />
                        </div>
                        <div>
                          <label className="font-bold text-slate-700 block mb-1">{isBn ? 'জেলা *' : 'District *'}</label>
                          <input
                            type="text"
                            value={formData.permDistrict || (isBn ? 'ঢাকা' : 'Dhaka')}
                            onChange={(e) => setFormData({ ...formData, permDistrict: e.target.value })}
                            className="w-full p-2.5 bg-white border border-slate-300 rounded-xl font-bold"
                            required
                          />
                        </div>
                        <div>
                          <label className="font-bold text-slate-700 block mb-1">
                            {isBn ? 'উপজেলা / থানা *' : 'Upazila / Thana *'}
                          </label>
                          <input
                            type="text"
                            value={formData.permUpazila || ''}
                            onChange={(e) => setFormData({ ...formData, permUpazila: e.target.value })}
                            className="w-full p-2.5 bg-white border border-slate-300 rounded-xl font-bold"
                            required
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="font-bold text-slate-700 block mb-1">
                            {isBn ? 'গ্রাম / এলাকা *' : 'Village / Area *'}
                          </label>
                          <input
                            type="text"
                            value={formData.permVillageArea || ''}
                            onChange={(e) => setFormData({ ...formData, permVillageArea: e.target.value })}
                            className="w-full p-2.5 bg-white border border-slate-300 rounded-xl font-bold"
                            required
                          />
                        </div>
                        <div>
                          <label className="font-bold text-slate-700 block mb-1">
                            {isBn ? 'সম্পূর্ণ স্থায়ী ঠিকানা' : 'Full Permanent Address'}
                          </label>
                          <input
                            type="text"
                            value={formData.permanentAddress || ''}
                            readOnly
                            className="w-full p-2.5 bg-slate-100 border border-slate-200 rounded-xl text-slate-700 font-medium"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* STEP 03 – পরিচয়পত্র */}
              {currentStep === 3 && (
                <div className="bg-white p-3.5 sm:p-5 rounded-xl sm:rounded-2xl border border-slate-200 shadow-xs space-y-3.5 sm:space-y-4 font-bengali">
                  <div className="border-b border-slate-100 pb-2.5">
                    <h4 className="font-extrabold text-sm sm:text-base text-slate-900 flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-blue-700" />
                      <span>{isBn ? 'ধাপ ০৩ – পরিচয়পত্র (NID)' : 'STEP 03 – Identity & NID'}</span>
                    </h4>
                    <p className="text-xs text-slate-500">
                      {isBn
                        ? 'জাতীয় পরিচয়পত্র নম্বর (১০, ১৩ বা ১৭ ডিজিট) ও ছবি দিন।'
                        : 'Enter your National ID number (10, 13, or 17 digits) and upload photos.'}
                    </p>
                  </div>

                  <div>
                    <label className="font-bold text-slate-800 block mb-1">
                      {isBn ? 'জাতীয় পরিচয়পত্র (NID) নম্বর *' : 'National ID (NID) Number *'}
                    </label>
                    <input
                      type="text"
                      maxLength={17}
                      value={formData.nid || ''}
                      onChange={(e) => {
                        const nextNid = e.target.value.trim();
                        setFormData({ ...formData, nid: nextNid });
                        if (nextNid.length === 10 || nextNid.length === 13 || nextNid.length === 17) {
                          const match = partnerApplicationService.findExistingByNid(nextNid, formData.id);
                          if (match?.type === 'PARTNER') {
                            setDuplicateNidMatch({
                              type: 'PARTNER',
                              id: match.partner.id,
                              name: match.partner.partnerName,
                            });
                          } else if (match?.type === 'APPLICATION') {
                            setDuplicateNidMatch({
                              type: 'APPLICATION',
                              id: match.application.id,
                              name: match.application.fullNameBn,
                              status: match.application.status,
                            });
                          } else {
                            setDuplicateNidMatch(null);
                          }
                        } else {
                          setDuplicateNidMatch(null);
                        }
                      }}
                      placeholder={isBn ? '১০, ১৩ বা ১৭ ডিজিটের NID নম্বর' : '10, 13, or 17-digit NID number'}
                      className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono font-black text-sm tracking-wider text-slate-900 focus:bg-white focus:border-blue-500 outline-none"
                      required
                    />
                    <div className="flex items-center justify-between mt-1 text-xs text-slate-500 font-sans">
                      <span>
                        {isBn
                          ? 'স্ট্যান্ডার্ড ১০-ডিজিট স্মার্ট NID অথবা ১৩/১৭-ডিজিট পুরোনো NID'
                          : 'Standard 10-digit Smart NID, 13-digit, or 17-digit old NID'}
                      </span>
                      <span className="font-mono">
                        {isBn ? `দৈর্ঘ্য: ${formData.nid?.length || 0} ডিজিট` : `Length: ${formData.nid?.length || 0} digits`}
                      </span>
                    </div>

                    {duplicateNidMatch && (
                      <div className="mt-2.5 p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 space-y-2">
                        <div className="flex items-start gap-2 font-bold">
                          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                          <span>
                            {duplicateNidMatch.type === 'PARTNER'
                              ? isBn
                                ? `এই NID নম্বর দিয়ে ইতিমধ্যে সক্রিয় পার্টনার "${duplicateNidMatch.name}" (${duplicateNidMatch.id}) নিবন্ধিত আছে।`
                                : `Active partner "${duplicateNidMatch.name}" (${duplicateNidMatch.id}) is already registered with this NID.`
                              : isBn
                              ? `এই NID নম্বর দিয়ে আবেদন #${duplicateNidMatch.id} (${duplicateNidMatch.name}) [${duplicateNidMatch.status}] আগে থেকেই জমা রয়েছে।`
                              : `Application #${duplicateNidMatch.id} (${duplicateNidMatch.name}) [${duplicateNidMatch.status}] already exists with this NID.`}
                          </span>
                        </div>
                        {duplicateNidMatch.type === 'APPLICATION' && (
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => handleLoadExistingApplication(duplicateNidMatch.id)}
                              className="px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-bold text-xs cursor-pointer"
                            >
                              {isBn ? 'আগের আবেদন লোড ও সংশোধন করুন' : 'Load & Edit Existing Application'}
                            </button>
                            {isAdminMode && onOpenAdmissionApp && (
                              <button
                                type="button"
                                onClick={() => onOpenAdmissionApp(duplicateNidMatch.id)}
                                className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs cursor-pointer"
                              >
                                {isBn ? 'ভর্তি ও আবেদন ট্যাবে গিয়ে অনুমোদন করুন' : 'Open Admissions Tab to Approve'}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                    <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-2">
                      <label className="font-bold text-slate-800 block">
                        {isBn ? 'NID সামনের ছবি' : 'NID Front View'}
                      </label>
                      {formData.nidFrontUrl ? (
                        <div className="relative">
                          <img
                            src={formData.nidFrontUrl}
                            alt="NID Front"
                            className="h-28 w-full object-cover rounded-xl border border-slate-300 shadow-xs"
                          />
                          <button
                            type="button"
                            onClick={() => setFormData({ ...formData, nidFrontUrl: '' })}
                            className="absolute top-2 right-2 bg-rose-600 text-white rounded-full p-1 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="h-28 rounded-xl bg-slate-100 border-2 border-dashed border-slate-300 flex flex-col items-center justify-center text-slate-400">
                          <FileText className="w-6 h-6 mb-1 text-slate-400" />
                          <span className="text-xs">
                            {isBn ? 'সামনের পৃষ্ঠার ছবি নির্বাচন করুন' : 'Select front page image'}
                          </span>
                        </div>
                      )}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleFileUpload('nidFrontUrl', e)}
                        className="text-xs file:mr-2 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:bg-blue-600 file:text-white cursor-pointer w-full"
                      />
                    </div>

                    <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-2">
                      <label className="font-bold text-slate-800 block">
                        {isBn ? 'NID পেছনের ছবি' : 'NID Back View'}
                      </label>
                      {formData.nidBackUrl ? (
                        <div className="relative">
                          <img
                            src={formData.nidBackUrl}
                            alt="NID Back"
                            className="h-28 w-full object-cover rounded-xl border border-slate-300 shadow-xs"
                          />
                          <button
                            type="button"
                            onClick={() => setFormData({ ...formData, nidBackUrl: '' })}
                            className="absolute top-2 right-2 bg-rose-600 text-white rounded-full p-1 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="h-28 rounded-xl bg-slate-100 border-2 border-dashed border-slate-300 flex flex-col items-center justify-center text-slate-400">
                          <FileText className="w-6 h-6 mb-1 text-slate-400" />
                          <span className="text-xs">
                            {isBn ? 'পেছনের পৃষ্ঠার ছবি নির্বাচন করুন' : 'Select back page image'}
                          </span>
                        </div>
                      )}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleFileUpload('nidBackUrl', e)}
                        className="text-xs file:mr-2 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:bg-blue-600 file:text-white cursor-pointer w-full"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 04 – পারিবারিক তথ্য */}
              {currentStep === 4 && (
                <div className="bg-white p-3.5 sm:p-5 rounded-xl sm:rounded-2xl border border-slate-200 shadow-xs space-y-3.5 sm:space-y-4 font-bengali">
                  <div className="border-b border-slate-100 pb-2.5">
                    <h4 className="font-extrabold text-sm sm:text-base text-slate-900 flex items-center gap-2">
                      <Heart className="w-4 h-4 text-blue-700" />
                      <span>{isBn ? 'ধাপ ০৪ – পারিবারিক তথ্য' : 'STEP 04 – Family Information'}</span>
                    </h4>
                    <p className="text-xs text-slate-500">
                      {isBn ? 'স্বামী / স্ত্রী সংক্রান্ত তথ্য (প্রযোজ্য হলে)।' : 'Spouse details (if applicable).'}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="font-bold text-slate-800 block mb-1">
                        {isBn ? 'স্বামী / স্ত্রীর নাম (যদি প্রযোজ্য হয়)' : 'Spouse Name (if applicable)'}
                      </label>
                      <input
                        type="text"
                        value={formData.spouseName || ''}
                        onChange={(e) => setFormData({ ...formData, spouseName: e.target.value })}
                        placeholder={isBn ? 'স্বামী বা স্ত্রীর পূর্ণ নাম' : 'Full name of spouse'}
                        className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold"
                      />
                    </div>

                    <div>
                      <label className="font-bold text-slate-800 block mb-1">
                        {isBn ? 'মোবাইল নম্বর (ঐচ্ছিক)' : 'Mobile Number (Optional)'}
                      </label>
                      <input
                        type="tel"
                        value={formData.spouseMobile || ''}
                        onChange={(e) => setFormData({ ...formData, spouseMobile: e.target.value })}
                        placeholder="01XXXXXXXXX"
                        className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 05 – নমিনি তথ্য */}
              {currentStep === 5 && (
                <div className="bg-white p-3.5 sm:p-5 rounded-xl sm:rounded-2xl border border-slate-200 shadow-xs space-y-3.5 sm:space-y-4 font-bengali">
                  <div className="border-b border-slate-100 pb-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="font-extrabold text-sm sm:text-base text-slate-900 flex items-center gap-2">
                        <Users className="w-4 h-4 text-blue-700" />
                        <span>{isBn ? 'ধাপ ০৫ – নমিনি তথ্য' : 'STEP 05 – Nominee Information'}</span>
                      </h4>
                      <p className="text-xs text-slate-500">
                        {isBn
                          ? 'একাধিক নমিনি যোগ করার সুবিধা রয়েছে। সকল নমিনির অংশের যোগফল ১০০% হতে হবে।'
                          : 'Multiple nominees are supported. Total nominee share must equal 100%.'}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={handleAddNominee}
                      className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{isBn ? 'নমিনি যোগ করুন' : 'Add Nominee'}</span>
                    </button>
                  </div>

                  {/* Share Sum Indicator */}
                  {(() => {
                    const totalShare = (formData.nominees || []).reduce(
                      (acc, curr) => acc + (Number(curr.sharePercentage) || 0),
                      0
                    );
                    const isValid = totalShare === 100;

                    return (
                      <div
                        className={`p-3 rounded-xl border flex items-center justify-between text-xs font-bold ${
                          isValid
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                            : 'bg-amber-50 border-amber-300 text-amber-800'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          {isValid ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          ) : (
                            <AlertTriangle className="w-4 h-4 text-amber-600" />
                          )}
                          <span>
                            {isBn
                              ? `মোট নমিনি: ${formData.nominees?.length || 0} জন | মোট অংশের হার:`
                              : `Total Nominees: ${formData.nominees?.length || 0} | Total Share:`}{' '}
                            <strong className="font-mono text-sm">{totalShare}%</strong>
                          </span>
                        </div>
                        <span>
                          {isValid
                            ? isBn
                              ? '✅ অংশের যোগফল সঠিক (১০০%)'
                              : '✅ Share total valid (100%)'
                            : isBn
                            ? '⚠️ মোট যোগফল ১০০% হতে হবে'
                            : '⚠️ Total share must equal 100%'}
                        </span>
                      </div>
                    );
                  })()}

                  {/* Nominees List */}
                  <div className="space-y-4">
                    {formData.nominees?.map((nominee, idx) => (
                      <div
                        key={nominee.id}
                        className="p-4 bg-slate-50 rounded-2xl border-2 border-slate-200 space-y-3 relative"
                      >
                        <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                          <span className="font-bold text-slate-900 text-xs flex items-center gap-2">
                            <span className="w-5 h-5 rounded-full bg-blue-700 text-white flex items-center justify-center text-xs font-mono">
                              {idx + 1}
                            </span>
                            <span>{isBn ? `নমিনি #${idx + 1}-এর বিবরণ` : `Nominee #${idx + 1} Details`}</span>
                          </span>

                          {formData.nominees && formData.nominees.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveNominee(nominee.id)}
                              className="text-rose-600 hover:text-rose-800 text-xs font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>{isBn ? 'মুছে ফেলুন' : 'Remove'}</span>
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="font-bold text-slate-700 block mb-1">
                              {isBn ? 'নমিনির নাম *' : 'Nominee Name *'}
                            </label>
                            <input
                              type="text"
                              value={nominee.fullName}
                              onChange={(e) => handleNomineeChange(nominee.id, 'fullName', e.target.value)}
                              placeholder={isBn ? 'নমিনির নাম' : 'Nominee name'}
                              className="w-full p-2 bg-white border border-slate-300 rounded-xl font-bold"
                              required
                            />
                          </div>

                          <div>
                            <label className="font-bold text-slate-700 block mb-1">
                              {isBn ? 'সম্পর্ক *' : 'Relationship *'}
                            </label>
                            <select
                              value={nominee.relation}
                              onChange={(e) => handleNomineeChange(nominee.id, 'relation', e.target.value)}
                              className="w-full p-2 bg-white border border-slate-300 rounded-xl font-bold"
                            >
                              <option value="স্ত্রী">{isBn ? 'স্ত্রী' : 'Wife'}</option>
                              <option value="স্বামী">{isBn ? 'স্বামী' : 'Husband'}</option>
                              <option value="পুত্র">{isBn ? 'পুত্র' : 'Son'}</option>
                              <option value="কন্যা">{isBn ? 'কন্যা' : 'Daughter'}</option>
                              <option value="পিতা">{isBn ? 'পিতা' : 'Father'}</option>
                              <option value="মাতা">{isBn ? 'মাতা' : 'Mother'}</option>
                              <option value="ভাই">{isBn ? 'ভাই' : 'Brother'}</option>
                              <option value="বোন">{isBn ? 'বোন' : 'Sister'}</option>
                              <option value="অন্যান্য">{isBn ? 'অন্যান্য' : 'Other'}</option>
                            </select>
                          </div>

                          <div>
                            <label className="font-bold text-slate-700 block mb-1">
                              {isBn ? 'নমিনির অংশের হার (%) *' : 'Nominee Share (%) *'}
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={100}
                              value={nominee.sharePercentage}
                              onChange={(e) =>
                                handleNomineeChange(nominee.id, 'sharePercentage', Number(e.target.value))
                              }
                              className="w-full p-2 bg-white border border-slate-300 rounded-xl font-mono font-bold text-blue-700"
                              required
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="font-bold text-slate-700 block mb-1">
                              {isBn ? 'জন্মতারিখ *' : 'Date of Birth *'}
                            </label>
                            <input
                              type="date"
                              value={nominee.dob}
                              onChange={(e) => handleNomineeChange(nominee.id, 'dob', e.target.value)}
                              className="w-full p-2 bg-white border border-slate-300 rounded-xl font-mono"
                              required
                            />
                          </div>

                          <div>
                            <label className="font-bold text-slate-700 block mb-1">
                              {isBn ? 'মোবাইল নম্বর' : 'Mobile Number'}
                            </label>
                            <input
                              type="tel"
                              value={nominee.mobile}
                              onChange={(e) => handleNomineeChange(nominee.id, 'mobile', e.target.value)}
                              placeholder="01XXXXXXXXX"
                              className="w-full p-2 bg-white border border-slate-300 rounded-xl font-mono"
                            />
                          </div>

                          <div>
                            <label className="font-bold text-slate-700 block mb-1">
                              {isBn ? 'NID নম্বর *' : 'NID Number *'}
                            </label>
                            <input
                              type="text"
                              value={nominee.nidNumber}
                              onChange={(e) => handleNomineeChange(nominee.id, 'nidNumber', e.target.value)}
                              placeholder={isBn ? 'NID নম্বর' : 'NID number'}
                              className="w-full p-2 bg-white border border-slate-300 rounded-xl font-mono font-bold"
                              required
                            />
                          </div>
                        </div>

                        {/* Nominee Photo & NID front/back */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                          <div className="p-2.5 bg-white rounded-xl border border-slate-200">
                            <label className="font-bold text-slate-700 block text-xs mb-1">
                              {isBn ? 'নমিনির ছবি' : 'Nominee Photo'}
                            </label>
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) => handleNomineeFileUpload(nominee.id, 'photoUrl', e)}
                              className="text-xs file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:bg-blue-50 file:text-blue-700 cursor-pointer w-full"
                            />
                          </div>

                          <div className="p-2.5 bg-white rounded-xl border border-slate-200">
                            <label className="font-bold text-slate-700 block text-xs mb-1">
                              {isBn ? 'NID সামনের ছবি' : 'NID Front Image'}
                            </label>
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) => handleNomineeFileUpload(nominee.id, 'nidFrontUrl', e)}
                              className="text-xs file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:bg-blue-50 file:text-blue-700 cursor-pointer w-full"
                            />
                          </div>

                          <div className="p-2.5 bg-white rounded-xl border border-slate-200">
                            <label className="font-bold text-slate-700 block text-xs mb-1">
                              {isBn ? 'NID পেছনের ছবি' : 'NID Back Image'}
                            </label>
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) => handleNomineeFileUpload(nominee.id, 'nidBackUrl', e)}
                              className="text-xs file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:bg-blue-50 file:text-blue-700 cursor-pointer w-full"
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* STEP 06 – জরুরি যোগাযোগ */}
              {currentStep === 6 && (
                <div className="bg-white p-3.5 sm:p-5 rounded-xl sm:rounded-2xl border border-slate-200 shadow-xs space-y-3.5 sm:space-y-4 font-bengali">
                  <div className="border-b border-slate-100 pb-2.5">
                    <h4 className="font-extrabold text-sm sm:text-base text-slate-900 flex items-center gap-2">
                      <Phone className="w-4 h-4 text-blue-700" />
                      <span>{isBn ? 'ধাপ ০৬ – জরুরি যোগাযোগ' : 'STEP 06 – Emergency Contact'}</span>
                    </h4>
                    <p className="text-xs text-slate-500">
                      {isBn
                        ? 'জরুরি প্রয়োজনে যোগাযোগের জন্য নিকটস্থ ব্যক্তির তথ্য দিন।'
                        : 'Provide details of a close person to contact in case of emergency.'}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    <div>
                      <label className="font-bold text-slate-800 block mb-1">
                        {isBn ? 'ব্যক্তির নাম *' : 'Contact Name *'}
                      </label>
                      <input
                        type="text"
                        value={formData.emergencyContactName || ''}
                        onChange={(e) => setFormData({ ...formData, emergencyContactName: e.target.value })}
                        placeholder={isBn ? 'ব্যক্তির নাম' : 'Contact name'}
                        className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold"
                        required
                      />
                    </div>

                    <div>
                      <label className="font-bold text-slate-800 block mb-1">
                        {isBn ? 'সম্পর্ক *' : 'Relationship *'}
                      </label>
                      <input
                        type="text"
                        value={formData.emergencyContactRelation || ''}
                        onChange={(e) => setFormData({ ...formData, emergencyContactRelation: e.target.value })}
                        placeholder={isBn ? 'যেমন: ভাই / বন্ধু / পিতা' : 'e.g. Brother / Friend / Father'}
                        className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold"
                        required
                      />
                    </div>

                    <div>
                      <label className="font-bold text-slate-800 block mb-1">
                        {isBn ? 'মোবাইল নম্বর *' : 'Mobile Number *'}
                      </label>
                      <input
                        type="tel"
                        maxLength={11}
                        value={formData.emergencyContactMobile || ''}
                        onChange={(e) =>
                          setFormData({ ...formData, emergencyContactMobile: e.target.value.replace(/\D/g, '') })
                        }
                        placeholder="01XXXXXXXXX"
                        className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold"
                        required
                      />
                    </div>
                  </div>

                  <div>
                    <label className="font-bold text-slate-800 block mb-1">{isBn ? 'ঠিকানা' : 'Address'}</label>
                    <textarea
                      value={formData.emergencyContactAddress || ''}
                      onChange={(e) => setFormData({ ...formData, emergencyContactAddress: e.target.value })}
                      rows={2}
                      placeholder={
                        isBn ? 'জরুরি যোগাযোগের ব্যক্তির পূর্ণ ঠিকানা' : 'Full address of emergency contact'
                      }
                      className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl"
                    />
                  </div>
                </div>
              )}

              {/* STEP 07 – পেশাগত তথ্য */}
              {currentStep === 7 && (
                <div className="bg-white p-3.5 sm:p-5 rounded-xl sm:rounded-2xl border border-slate-200 shadow-xs space-y-3.5 sm:space-y-4 font-bengali">
                  <div className="border-b border-slate-100 pb-2.5">
                    <h4 className="font-extrabold text-sm sm:text-base text-slate-900 flex items-center gap-2">
                      <Briefcase className="w-4 h-4 text-blue-700" />
                      <span>{isBn ? 'ধাপ ০৭ – পেশাগত তথ্য' : 'STEP 07 – Professional Information'}</span>
                    </h4>
                    <p className="text-xs text-slate-500">
                      {isBn ? 'আপনার পেশা ও কর্মক্ষেত্রের বিবরণ দিন।' : 'Provide your profession and workplace details.'}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="font-bold text-slate-800 block mb-1">
                        {isBn ? 'পেশা *' : 'Occupation *'}
                      </label>
                      <input
                        type="text"
                        value={formData.occupation || ''}
                        onChange={(e) => setFormData({ ...formData, occupation: e.target.value })}
                        placeholder={isBn ? 'যেমন: ব্যবসায়ী / কর্মকর্তা' : 'e.g. Businessman / Executive'}
                        className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold"
                        required
                      />
                    </div>

                    <div>
                      <label className="font-bold text-slate-800 block mb-1">
                        {isBn ? 'প্রতিষ্ঠানের নাম (প্রযোজ্য হলে)' : 'Organization Name (if applicable)'}
                      </label>
                      <input
                        type="text"
                        value={formData.companyName || ''}
                        onChange={(e) => setFormData({ ...formData, companyName: e.target.value })}
                        placeholder={isBn ? 'প্রতিষ্ঠানের নাম' : 'Organization or business name'}
                        className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="font-bold text-slate-800 block mb-1">
                      {isBn ? 'কর্মস্থল অথবা ব্যবসার ঠিকানা' : 'Workplace or Business Address'}
                    </label>
                    <textarea
                      value={formData.companyAddress || ''}
                      onChange={(e) => setFormData({ ...formData, companyAddress: e.target.value })}
                      rows={2}
                      placeholder={isBn ? 'ব্যবসা বা কর্মস্থলের বিস্তারিত ঠিকানা' : 'Detailed workplace or business address'}
                      className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl"
                    />
                  </div>
                </div>
              )}

              {/* STEP 08 – পার্টনারশিপ সম্মতি */}
              {currentStep === 8 && (
                <div className="bg-white p-3.5 sm:p-5 rounded-xl sm:rounded-2xl border border-slate-200 shadow-xs space-y-3.5 sm:space-y-4 font-bengali">
                  <div className="border-b border-slate-100 pb-2.5">
                    <h4 className="font-extrabold text-sm sm:text-base text-slate-900 flex items-center gap-2">
                      <FileText className="w-4 h-4 text-blue-700" />
                      <span>
                        {isBn
                          ? 'ধাপ ০৮ – পার্টনারশিপ সম্মতি ও অঙ্গীকার'
                          : 'STEP 08 – Partnership Consent & Signature'}
                      </span>
                    </h4>
                    <p className="text-xs text-slate-500">
                      {isBn
                        ? 'নিয়মাবলী ও চুক্তিপত্র পাঠ করে সম্মতি দিন।'
                        : 'Read the society rules and partnership deed and confirm consent.'}
                    </p>
                  </div>

                  {/* CRITICAL NOTICE: NO PAYMENT REQUIRED */}
                  <div className="p-3.5 bg-emerald-50 border-2 border-emerald-300 rounded-2xl text-emerald-950 flex items-start gap-3">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-black text-xs block">
                        {isBn
                          ? 'ভর্তি ফরমে কোনো ফি, টাকা জমা বা পেমেন্টের অপশন নেই'
                          : 'No Fee, Deposit, or Payment Required in Admission Form'}
                      </span>
                      <p className="text-xs text-emerald-900 leading-relaxed font-sans">
                        {isBn
                          ? 'BBL SOMITI-তে আবেদন ফি সম্পূর্ণ শূন্য (৳০)। পরিচালনা পর্ষদের অনুমোদনের পর অ্যাকাউন্ট সক্রিয় হবে এবং নির্ধারিত ডিপোজিট আলাদা ফিন্যান্সিয়াল ডিপোজিট মডিউলে প্রক্রিয়া হবে।'
                          : 'Application fee at BBL SOMITI is zero (৳0). After approval by the Managing Authority, your account will be activated and capital deposits are processed separately.'}
                      </p>
                    </div>
                  </div>

                  {/* Action Buttons to View Rules and Deed */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setShowRulesModal(true)}
                      className="p-3 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-xl text-blue-900 font-bold text-xs flex items-center justify-between cursor-pointer transition-colors"
                    >
                      <span className="flex items-center gap-2">
                        <Eye className="w-4 h-4 text-blue-700" />
                        <span>{isBn ? '১. সমিতির নিয়মাবলি দেখুন' : '1. View Society Rules'}</span>
                      </span>
                      <ArrowRight className="w-4 h-4 text-blue-700" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowDeedModal(true)}
                      className="p-3 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-xl text-blue-900 font-bold text-xs flex items-center justify-between cursor-pointer transition-colors"
                    >
                      <span className="flex items-center gap-2">
                        <FileCheck className="w-4 h-4 text-blue-700" />
                        <span>{isBn ? '২. চুক্তিপত্র দেখুন' : '2. View Partnership Deed'}</span>
                      </span>
                      <ArrowRight className="w-4 h-4 text-blue-700" />
                    </button>
                  </div>

                  {/* Checkbox Consents */}
                  <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-2.5">
                    <label className="flex items-start gap-2.5 cursor-pointer text-slate-800 text-xs">
                      <input
                        type="checkbox"
                        checked={formData.rulesAgreed}
                        onChange={(e) => setFormData({ ...formData, rulesAgreed: e.target.checked })}
                        className="mt-0.5 w-4 h-4 text-blue-600 rounded cursor-pointer"
                      />
                      <span>
                        {isBn ? (
                          <>
                            <strong>নিয়মাবলি ও চুক্তিপত্রে সম্মতি:</strong> আমি BBL SOMITI-এর সকল গঠনতন্ত্র, নিয়মাবলি ও অংশীদারিত্ব চুক্তিপত্র পাঠ করেছি এবং মেনে চলার পূর্ণ সম্মতি জ্ঞাপন করছি। *
                          </>
                        ) : (
                          <>
                            <strong>Agreement to Rules & Deed:</strong> I have read and fully agree to abide by the constitution, rules, and partnership deed of BBL SOMITI. *
                          </>
                        )}
                      </span>
                    </label>

                    <label className="flex items-start gap-2.5 cursor-pointer text-slate-800 text-xs">
                      <input
                        type="checkbox"
                        checked={formData.declarationAccepted}
                        onChange={(e) => setFormData({ ...formData, declarationAccepted: e.target.checked })}
                        className="mt-0.5 w-4 h-4 text-blue-600 rounded cursor-pointer"
                      />
                      <span>
                        {isBn ? (
                          <>
                            <strong>তথ্য সঠিক হওয়ার ঘোষণা:</strong> আমি শপথপূর্বক অঙ্গীকার করছি যে, আবেদনে প্রদত্ত সকল তথ্য ও প্রমাণ্য দলিল সম্পূর্ণ সত্য ও সঠিক। কোনো অসত্য তথ্য প্রমাণিত হলে আবেদন বা সদস্যপদ বাতিল হবে। *
                          </>
                        ) : (
                          <>
                            <strong>Declaration of Accuracy:</strong> I solemnly declare that all information and supporting documents provided in this application are true and accurate. Any false information will result in cancellation. *
                          </>
                        )}
                      </span>
                    </label>
                  </div>

                  {/* Digital Signature */}
                  <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
                    <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                      <span className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
                        <PenTool className="w-3.5 h-3.5 text-blue-600" />
                        <span>{isBn ? 'আবেদনকারীর স্বাক্ষর *' : 'Applicant Signature *'}</span>
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setSignatureMode('DRAW')}
                          className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                            signatureMode === 'DRAW'
                              ? 'bg-blue-600 text-white'
                              : 'bg-slate-200 text-slate-700'
                          }`}
                        >
                          {isBn ? 'পর্দায় স্বাক্ষর আঁকুন' : 'Draw Signature'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setSignatureMode('UPLOAD')}
                          className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                            signatureMode === 'UPLOAD'
                              ? 'bg-blue-600 text-white'
                              : 'bg-slate-200 text-slate-700'
                          }`}
                        >
                          {isBn ? 'স্বাক্ষর আপলোড' : 'Upload Signature'}
                        </button>
                      </div>
                    </div>

                    {signatureMode === 'DRAW' ? (
                      <div className="space-y-2">
                        <div className="border-2 border-dashed border-blue-400 bg-white rounded-xl overflow-hidden relative touch-none">
                          <canvas
                            ref={canvasRef}
                            width={500}
                            height={120}
                            onMouseDown={startDrawing}
                            onMouseMove={draw}
                            onMouseUp={stopDrawing}
                            onMouseLeave={stopDrawing}
                            onTouchStart={startDrawing}
                            onTouchMove={draw}
                            onTouchEnd={stopDrawing}
                            className="w-full h-28 cursor-crosshair block"
                          />
                          {!formData.applicantSignatureUrl && (
                            <div className="absolute inset-0 pointer-events-none flex items-center justify-center text-slate-300 text-xs">
                              {isBn ? 'এখানে মাউস বা আঙ্গুল দিয়ে স্বাক্ষর আঁকুন' : 'Draw signature here using mouse or touch'}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-xs text-slate-400">
                            {isBn ? 'ডিজিটাল ক্যানভাস স্বাক্ষর' : 'Digital Canvas Signature'}
                          </span>
                          <button
                            type="button"
                            onClick={clearCanvas}
                            className="px-3 py-1 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>{isBn ? 'মুছে আবার লিখুন' : 'Clear & Redraw'}</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {formData.applicantSignatureUrl && (
                          <div className="p-2 bg-white rounded-xl border border-slate-200 inline-block">
                            <img
                              src={formData.applicantSignatureUrl}
                              alt="Signature"
                              className="h-16 w-auto object-contain"
                            />
                          </div>
                        )}
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => handleFileUpload('applicantSignatureUrl', e)}
                          className="text-xs file:mr-2 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:bg-blue-600 file:text-white cursor-pointer"
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* STEP 09 – তথ্য যাচাই */}
              {currentStep === 9 && (
                <div className="bg-white p-3.5 sm:p-5 rounded-xl sm:rounded-2xl border border-slate-200 shadow-xs space-y-3.5 sm:space-y-4 font-bengali">
                  <div className="border-b border-slate-100 pb-2.5">
                    <h4 className="font-extrabold text-sm sm:text-base text-slate-900 flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-blue-700" />
                      <span>{isBn ? 'ধাপ ০৯ – তথ্য যাচাই' : 'STEP 09 – Information Verification'}</span>
                    </h4>
                    <p className="text-xs text-slate-500">
                      {isBn
                        ? 'সকল তথ্যের প্রিভিউ ও আপলোড করা ছবি পরীক্ষা করুন। কোনো ভুল থাকলে "সংশোধন" বাটনে ক্লিক করে ঠিক করুন।'
                        : 'Review all entered details and uploaded images. Click "Edit" to correct anything if needed.'}
                    </p>
                  </div>

                  <div className="space-y-3">
                    {/* Section 1: Personal */}
                    <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-start gap-3">
                        {formData.photoUrl ? (
                          <img
                            src={formData.photoUrl}
                            alt="Applicant"
                            className="w-12 h-14 object-cover rounded-lg border border-slate-300 shrink-0"
                          />
                        ) : (
                          <div className="w-12 h-14 bg-slate-200 rounded-lg flex items-center justify-center text-slate-400 shrink-0">
                            <User className="w-5 h-5" />
                          </div>
                        )}
                        <div>
                          <span className="font-bold text-slate-900 block text-xs">
                            {isBn ? '১. ব্যক্তিগত তথ্য' : '1. Personal Information'}
                          </span>
                          <span className="text-xs text-slate-600">
                            {formData.fullNameBn} ({formData.fullNameEn}) | {isBn ? 'মোবাইল:' : 'Mobile:'}{' '}
                            {formData.primaryMobile}
                          </span>
                          <span className="text-xs text-slate-400 block">
                            {isBn
                              ? `পিতা: ${formData.fatherName} • মাতা: ${formData.motherName} • জন্ম: ${formData.dob}`
                              : `Father: ${formData.fatherName} • Mother: ${formData.motherName} • DOB: ${formData.dob}`}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setCurrentStep(1)}
                        className="px-3 py-1 bg-white hover:bg-slate-100 text-blue-700 border border-slate-300 rounded-lg text-xs font-bold cursor-pointer shrink-0 self-end sm:self-center"
                      >
                        {isBn ? 'সংশোধন' : 'Edit'}
                      </button>
                    </div>

                    {/* Section 2: Address */}
                    <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between gap-3">
                      <div>
                        <span className="font-bold text-slate-900 block text-xs">
                          {isBn ? '২. ঠিকানা' : '2. Address'}
                        </span>
                        <span className="text-xs text-slate-600 line-clamp-1">
                          {isBn ? 'বর্তমান:' : 'Current:'} {formData.currentAddress || (isBn ? 'নেই' : 'N/A')}
                        </span>
                        <span className="text-xs text-slate-400 block line-clamp-1">
                          {isBn ? 'স্থায়ী:' : 'Permanent:'} {formData.permanentAddress || (isBn ? 'নেই' : 'N/A')}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setCurrentStep(2)}
                        className="px-3 py-1 bg-white hover:bg-slate-100 text-blue-700 border border-slate-300 rounded-lg text-xs font-bold cursor-pointer shrink-0"
                      >
                        {isBn ? 'সংশোধন' : 'Edit'}
                      </button>
                    </div>

                    {/* Section 3: Identity & NID Images */}
                    <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <span className="font-bold text-slate-900 block text-xs">
                          {isBn ? '৩. পরিচয়পত্র (NID)' : '3. Identity (NID)'}
                        </span>
                        <span className="text-xs font-mono font-bold text-slate-800">NID: {formData.nid}</span>
                        <div className="flex gap-2 mt-1">
                          {formData.nidFrontUrl && (
                            <img
                              src={formData.nidFrontUrl}
                              alt="Front"
                              className="h-8 w-12 object-cover rounded border"
                            />
                          )}
                          {formData.nidBackUrl && (
                            <img
                              src={formData.nidBackUrl}
                              alt="Back"
                              className="h-8 w-12 object-cover rounded border"
                            />
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setCurrentStep(3)}
                        className="px-3 py-1 bg-white hover:bg-slate-100 text-blue-700 border border-slate-300 rounded-lg text-xs font-bold cursor-pointer shrink-0 self-end sm:self-center"
                      >
                        {isBn ? 'সংশোধন' : 'Edit'}
                      </button>
                    </div>

                    {/* Section 4: Family */}
                    <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between gap-3">
                      <div>
                        <span className="font-bold text-slate-900 block text-xs">
                          {isBn ? '৪. পারিবারিক তথ্য' : '4. Family Information'}
                        </span>
                        <span className="text-xs text-slate-600">
                          {isBn ? 'স্বামী / স্ত্রী:' : 'Spouse:'} {formData.spouseName || (isBn ? 'প্রযোজ্য নয়' : 'N/A')} |{' '}
                          {isBn ? 'মোবাইল:' : 'Mobile:'} {formData.spouseMobile || '—'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setCurrentStep(4)}
                        className="px-3 py-1 bg-white hover:bg-slate-100 text-blue-700 border border-slate-300 rounded-lg text-xs font-bold cursor-pointer shrink-0"
                      >
                        {isBn ? 'সংশোধন' : 'Edit'}
                      </button>
                    </div>

                    {/* Section 5: Nominees */}
                    <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between gap-3">
                      <div>
                        <span className="font-bold text-slate-900 block text-xs">
                          {isBn ? '৫. নমিনি তথ্য' : '5. Nominee Information'}
                        </span>
                        <span className="text-xs text-slate-600">
                          {isBn
                            ? `নমিনী: ${formData.nominees?.length || 0} জন | মোট শেয়ার: 100%`
                            : `Nominees: ${formData.nominees?.length || 0} | Total Share: 100%`}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setCurrentStep(5)}
                        className="px-3 py-1 bg-white hover:bg-slate-100 text-blue-700 border border-slate-300 rounded-lg text-xs font-bold cursor-pointer shrink-0"
                      >
                        {isBn ? 'সংশোধন' : 'Edit'}
                      </button>
                    </div>

                    {/* Section 6: Emergency */}
                    <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between gap-3">
                      <div>
                        <span className="font-bold text-slate-900 block text-xs">
                          {isBn ? '৬. জরুরি যোগাযোগ' : '6. Emergency Contact'}
                        </span>
                        <span className="text-xs text-slate-600">
                          {formData.emergencyContactName} ({formData.emergencyContactRelation}) —{' '}
                          {formData.emergencyContactMobile}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setCurrentStep(6)}
                        className="px-3 py-1 bg-white hover:bg-slate-100 text-blue-700 border border-slate-300 rounded-lg text-xs font-bold cursor-pointer shrink-0"
                      >
                        {isBn ? 'সংশোধন' : 'Edit'}
                      </button>
                    </div>

                    {/* Section 7: Professional */}
                    <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between gap-3">
                      <div>
                        <span className="font-bold text-slate-900 block text-xs">
                          {isBn ? '৭. পেশাগত তথ্য' : '7. Professional Information'}
                        </span>
                        <span className="text-xs text-slate-600">
                          {isBn ? 'পেশা:' : 'Occupation:'} {formData.occupation} |{' '}
                          {isBn ? 'প্রতিষ্ঠান:' : 'Organization:'} {formData.companyName || (isBn ? 'ব্যক্তিগত' : 'Personal')}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setCurrentStep(7)}
                        className="px-3 py-1 bg-white hover:bg-slate-100 text-blue-700 border border-slate-300 rounded-lg text-xs font-bold cursor-pointer shrink-0"
                      >
                        {isBn ? 'সংশোধন' : 'Edit'}
                      </button>
                    </div>

                    {/* Section 8: Signature & Consent */}
                    <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        {formData.applicantSignatureUrl ? (
                          <img
                            src={formData.applicantSignatureUrl}
                            alt="Signature"
                            className="h-8 max-w-[120px] object-contain border-b border-slate-400"
                          />
                        ) : (
                          <span className="text-rose-600 font-bold text-xs">
                            {isBn ? 'স্বাক্ষর নেই' : 'No Signature'}
                          </span>
                        )}
                        <div>
                          <span className="font-bold text-slate-900 block text-xs">
                            {isBn ? '৮. পার্টনারশিপ সম্মতি ও স্বাক্ষর' : '8. Partnership Consent & Signature'}
                          </span>
                          <span className="text-xs text-emerald-700 font-bold">
                            {formData.rulesAgreed && formData.declarationAccepted
                              ? isBn
                                ? '✓ নিয়মাবলী ও ঘোষণায় সম্মত'
                                : '✓ Rules & Declaration Agreed'
                              : isBn
                              ? 'অসম্পূর্ণ'
                              : 'Incomplete'}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setCurrentStep(8)}
                        className="px-3 py-1 bg-white hover:bg-slate-100 text-blue-700 border border-slate-300 rounded-lg text-xs font-bold cursor-pointer shrink-0"
                      >
                        {isBn ? 'সংশোধন' : 'Edit'}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 10 – আবেদন জমা */}
              {currentStep === 10 && (
                <div className="bg-white p-3.5 sm:p-5 rounded-xl sm:rounded-2xl border border-slate-200 shadow-xs space-y-3.5 sm:space-y-4 font-bengali">
                  <div className="border-b border-slate-100 pb-2.5">
                    <h4 className="font-extrabold text-sm sm:text-base text-slate-900 flex items-center gap-2">
                      <Send className="w-4 h-4 text-blue-700" />
                      <span>
                        {isBn
                          ? 'ধাপ ১০ – আবেদন জমা (চূড়ান্ত প্রিভিউ)'
                          : 'STEP 10 – Final Application Preview & Submission'}
                      </span>
                    </h4>
                    <p className="text-xs text-slate-500">
                      {isBn
                        ? 'চূড়ান্তভাবে আবেদন দাখিল করার পর ইউনিক ট্র্যাকিং আইডি প্রদান করা হবে।'
                        : 'A unique tracking ID will be issued after final submission.'}
                    </p>
                  </div>

                  {/* Final Application Preview Card */}
                  <div className="p-5 bg-slate-50 border-2 border-slate-200 rounded-2xl space-y-4 text-xs font-sans">
                    <div className="flex items-center justify-between border-b border-slate-300 pb-3">
                      <div className="flex items-center gap-3">
                        {formData.photoUrl && (
                          <img
                            src={formData.photoUrl}
                            alt="Profile"
                            className="w-14 h-16 rounded-xl object-cover border-2 border-blue-600 shadow-xs"
                          />
                        )}
                        <div>
                          <h3 className="font-black text-base text-slate-900 font-bengali">
                            {isBn ? formData.fullNameBn : (formData.fullNameEn || formData.fullNameBn)}
                          </h3>
                          <p className="font-mono text-xs text-slate-600 uppercase font-bold">{formData.fullNameEn}</p>
                          <p className="text-xs text-slate-500 font-bengali">
                            {isBn ? 'পেশা:' : 'Occupation:'} {formData.occupation}
                          </p>
                        </div>
                      </div>

                      <div className="text-right">
                        <span className="text-xs text-slate-400 block">{isBn ? 'স্ট্যাটাস' : 'Status'}</span>
                        <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold text-xs font-mono">
                          PENDING
                        </span>
                        <span className="text-xs text-slate-400 block mt-1 font-mono">
                          {isBn ? 'তারিখ:' : 'Date:'} {formData.declarationDate}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3 font-bengali">
                      <div>
                        <span className="text-slate-400 text-xs block font-sans">
                          {isBn ? 'পিতা ও মাতা' : 'Parents'}
                        </span>
                        <span className="font-bold text-slate-800">
                          {formData.fatherName} {isBn ? 'ও' : '&'} {formData.motherName}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 text-xs block font-sans">{isBn ? 'মোবাইল' : 'Mobile'}</span>
                        <span className="font-mono font-bold text-slate-900">{formData.primaryMobile}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 text-xs block font-sans">
                          {isBn ? 'জাতীয় পরিচয়পত্র (NID)' : 'National ID (NID)'}
                        </span>
                        <span className="font-mono font-bold text-slate-800">{formData.nid}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 text-xs block font-sans">
                          {isBn ? 'জন্মতারিখ' : 'Date of Birth'}
                        </span>
                        <span className="font-mono font-bold text-slate-800">{formData.dob}</span>
                      </div>
                      <div className="col-span-2">
                        <span className="text-slate-400 text-xs block font-sans">
                          {isBn ? 'বর্তমান ঠিকানা' : 'Current Address'}
                        </span>
                        <span className="font-medium text-slate-800">{formData.currentAddress}</span>
                      </div>
                    </div>

                    {/* Nominees Summary */}
                    <div className="border-t border-slate-200 pt-2 font-bengali">
                      <span className="text-slate-500 text-xs font-bold block mb-1">
                        {isBn ? 'মনোনীত নমিনী বিবরণ:' : 'Nominated Beneficiaries:'}
                      </span>
                      <div className="space-y-1">
                        {formData.nominees?.map((n, i) => (
                          <div key={n.id} className="text-xs text-slate-700">
                            #{i + 1}: <strong>{n.fullName}</strong> ({n.relation}) — {isBn ? 'অংশের হার:' : 'Share:'}{' '}
                            <span className="font-mono text-blue-700 font-bold">{n.sharePercentage}%</span> | NID:{' '}
                            <span className="font-mono">{n.nidNumber}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Signature */}
                    {formData.applicantSignatureUrl && (
                      <div className="border-t border-slate-200 pt-2 flex items-center justify-between">
                        <span className="text-xs text-slate-500 font-bengali">
                          {isBn ? 'আবেদনকারীর ডিজিটাল স্বাক্ষর:' : 'Applicant Digital Signature:'}
                        </span>
                        <img
                          src={formData.applicantSignatureUrl}
                          alt="Signature"
                          className="h-8 max-w-[120px] object-contain border-b border-slate-400"
                        />
                      </div>
                    )}
                  </div>

                  {/* Optional Login Credentials Setup (Priority 3) */}
                  <div className="p-4 bg-blue-50/70 border border-blue-200 rounded-2xl space-y-3 font-sans">
                    <div className="flex items-center justify-between border-b border-blue-200/80 pb-2">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center shadow-xs">
                          <Lock className="w-4 h-4" />
                        </div>
                        <div>
                          <span className="font-bold text-xs text-blue-900 font-bengali block">
                            {isBn ? 'লগইন ক্রেডেনশিয়াল নির্ধারণ (ঐচ্ছিক)' : 'Set Login Credentials (Optional)'}
                          </span>
                          <span className="text-xs text-blue-700">
                            {isBn
                              ? 'আবেদনের সাথে এখনই নিজের পছন্দের ইউজার আইডি ও পাসওয়ার্ড সেট করতে পারেন'
                              : 'You can choose your preferred User ID and password right with your application'}
                          </span>
                        </div>
                      </div>
                      <span className="text-xs bg-blue-200/60 text-blue-800 font-bold px-2 py-0.5 rounded-full font-bengali">
                        {isBn ? 'ঐচ্ছিক' : 'Optional'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-bengali">
                      {/* Preferred User ID */}
                      <div className="sm:col-span-2">
                        <div className="flex items-center justify-between mb-1">
                          <label className="font-bold text-slate-700">
                            {isBn ? 'পছন্দের ইউজার আইডি' : 'Preferred User ID'}
                          </label>
                          {userIdStatus === 'AVAILABLE' && (
                            <span className="text-xs text-emerald-600 font-bold flex items-center gap-1 font-mono">
                              <CheckCircle2 className="w-3 h-3" />{' '}
                              {isBn ? 'আইডিটি ফাঁকা আছে' : 'ID Available'}
                            </span>
                          )}
                          {userIdStatus === 'TAKEN' && (
                            <span className="text-xs text-rose-600 font-bold flex items-center gap-1 font-mono">
                              <AlertCircle className="w-3 h-3" />{' '}
                              {isBn ? 'আইডিটি ইতিমধ্যে ব্যবহৃত' : 'ID Already Taken'}
                            </span>
                          )}
                        </div>
                        <input
                          type="text"
                          value={preferredUserId}
                          onChange={(e) => setPreferredUserId(e.target.value)}
                          placeholder={
                            isBn
                              ? 'যেমন: my_username বা partner_rakib (খালি রাখলে স্বয়ংক্রিয় বরাদ্দ হবে)'
                              : 'e.g. my_username or partner_rakib (auto-assigned if empty)'
                          }
                          className={`w-full p-2.5 bg-white border rounded-xl font-mono text-xs ${
                            userIdStatus === 'AVAILABLE'
                              ? 'border-emerald-400 ring-2 ring-emerald-100'
                              : userIdStatus === 'TAKEN'
                              ? 'border-rose-400 ring-2 ring-rose-100'
                              : 'border-slate-300'
                          }`}
                        />
                      </div>

                      {/* Preferred Password */}
                      <div>
                        <label className="font-bold text-slate-700 block mb-1">
                          {isBn ? 'পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর)' : 'Password (min 6 characters)'}
                        </label>
                        <div className="relative">
                          <input
                            type={showPass ? 'text' : 'password'}
                            value={preferredPassword}
                            onChange={(e) => setPreferredPassword(e.target.value)}
                            placeholder={isBn ? 'পাসওয়ার্ড দিন' : 'Enter password'}
                            className="w-full p-2.5 pr-9 bg-white border border-slate-300 rounded-xl font-mono text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPass(!showPass)}
                            className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                          >
                            {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>

                      {/* Confirm Password */}
                      <div>
                        <label className="font-bold text-slate-700 block mb-1">
                          {isBn ? 'পাসওয়ার্ড নিশ্চিত করুন' : 'Confirm Password'}
                        </label>
                        <input
                          type={showPass ? 'text' : 'password'}
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder={isBn ? 'পাসওয়ার্ড পুনরায় দিন' : 'Re-enter password'}
                          className="w-full p-2.5 bg-white border border-slate-300 rounded-xl font-mono text-xs"
                        />
                      </div>
                    </div>

                    <p className="text-xs text-slate-500 font-sans italic">
                      {isBn
                        ? '* দ্রষ্টব্য: পাসওয়ার্ড সুরক্ষিত SHA-256 হ্যাশ আকারে সংরক্ষিত হবে। আপনি এটি ফাঁকা রাখলে অনুমোদনের সময় স্বয়ংক্রিয় ডিফল্ট পাসওয়ার্ড প্রদান করা হবে।'
                        : '* Note: Passwords are stored securely as SHA-256 hashes. If left blank, a default password will be assigned upon approval.'}
                    </p>
                  </div>

                  {isAdminMode && (
                    <div className="p-3.5 sm:p-4 bg-emerald-50/80 border border-emerald-300 rounded-2xl space-y-3">
                      <label className="flex items-start gap-2.5 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={autoApproveAndActivate}
                          onChange={(e) => setAutoApproveAndActivate(e.target.checked)}
                          className="w-4 h-4 mt-0.5 text-emerald-600 rounded cursor-pointer shrink-0"
                        />
                        <div className="text-xs">
                          <span className="font-extrabold text-emerald-950 block">
                            {isBn
                              ? 'আবেদন জমার সাথে সাথেই সরাসরি সক্রিয় ও ডিরেক্টরিতে যুক্ত করুন (অটো-অ্যাপ্রুভাল)'
                              : 'Activate Immediately & Add to Partner Directory Upon Submission (Auto-Approve)'}
                          </span>
                          <span className="text-emerald-800 block mt-0.5">
                            {autoApproveAndActivate
                              ? isBn
                                ? 'চালু আছে — জমা দেওয়ার সাথে সাথেই পার্টনার আইডি (BBL100x) তৈরি হয়ে ডিরেক্টরিতে দেখাবে এবং লগইন করা যাবে।'
                                : 'Enabled — A Partner ID (BBL100x) will be created immediately upon submission for directory listing and login.'
                              : isBn
                              ? 'বন্ধ আছে — আবেদনটি "ভর্তি ও আবেদন" ট্যাবে PENDING অবস্থায় থাকবে এবং পরে অনুমোদন দিতে হবে।'
                              : 'Disabled — Application will remain PENDING in "Admissions & Applications" for later approval.'}
                          </span>
                        </div>
                      </label>

                      {autoApproveAndActivate && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2 border-t border-emerald-200 text-xs">
                          <div>
                            <label className="font-bold text-slate-700 block mb-1">
                              {isBn ? 'পদবী' : 'Designation'}
                            </label>
                            <select
                              value={autoDesignation}
                              onChange={(e) => setAutoDesignation(e.target.value)}
                              className="w-full p-2 bg-white border border-slate-300 rounded-xl font-bold text-xs"
                            >
                              {partnerService.getAllDesignations().map((d) => (
                                <option key={d.id} value={d.titleBn}>
                                  {isBn ? d.titleBn : (d.titleEn || d.titleBn)}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="font-bold text-slate-700 block mb-1">
                              {isBn ? 'শেয়ার শতকরা হার (%)' : 'Equity Share (%)'}
                            </label>
                            <input
                              type="number"
                              min={0.5}
                              max={100}
                              step={0.5}
                              value={autoSharePercent}
                              onChange={(e) => setAutoSharePercent(Number(e.target.value))}
                              className="w-full p-2 bg-white border border-slate-300 rounded-xl font-mono font-bold text-xs"
                            />
                          </div>
                          <div>
                            <label className="font-bold text-slate-700 block mb-1">
                              {isBn ? 'মোট মূলধন প্রতিশ্রুতি (৳)' : 'Total Capital Commitment (৳)'}
                            </label>
                            <input
                              type="number"
                              min={0}
                              value={autoTotalCapital}
                              onChange={(e) => setAutoTotalCapital(Number(e.target.value))}
                              className="w-full p-2 bg-white border border-slate-300 rounded-xl font-mono font-bold text-xs"
                            />
                          </div>
                          <div>
                            <label className="font-bold text-slate-700 block mb-1">
                              {isBn ? 'প্রাথমিক আমানত লক্ষ্য (৳)' : 'Initial Deposit Target (৳)'}
                            </label>
                            <input
                              type="number"
                              min={0}
                              value={autoInitialDeposit}
                              onChange={(e) => setAutoInitialDeposit(Number(e.target.value))}
                              className="w-full p-2 bg-white border border-slate-300 rounded-xl font-mono font-bold text-xs"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Bottom Controls (Previous, Next, Save Draft, Submit Application) */}
            <div className="px-3 py-2.5 sm:p-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-white border-t border-slate-200 shrink-0 flex flex-wrap items-center justify-between gap-2 font-bengali">
              <button
                type="button"
                onClick={handleSaveDraft}
                className="px-3 py-2 sm:px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-[11px] sm:text-xs font-bold flex items-center gap-1.5 cursor-pointer border border-slate-300 shadow-xs"
              >
                <Save className="w-3.5 h-3.5 shrink-0" />
                <span>{isBn ? 'খসড়া সংরক্ষণ' : 'Save Draft'}</span>
              </button>

              <div className="flex items-center gap-2 ml-auto">
                {currentStep > 1 && (
                  <button
                    type="button"
                    onClick={handlePrev}
                    className="px-3.5 py-2 sm:px-5 sm:py-2.5 bg-[#0EA5E9] hover:bg-[#0284C7] text-white rounded-xl text-[11px] sm:text-xs font-bold flex items-center gap-1 cursor-pointer shadow-xs"
                  >
                    <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                    <span>{isBn ? 'পূর্ববর্তী' : 'Previous'}</span>
                  </button>
                )}

                {currentStep < totalSteps ? (
                  <button
                    type="button"
                    onClick={handleNext}
                    className="px-4 py-2 sm:px-6 sm:py-2.5 bg-[#10B981] hover:bg-[#059669] text-white rounded-xl text-[11px] sm:text-xs font-black flex items-center gap-1 cursor-pointer shadow-md"
                  >
                    <span>{isBn ? 'পরবর্তী' : 'Next'}</span>
                    <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleFinalSubmit}
                    disabled={isSubmitting}
                    className="px-5 py-2 sm:px-8 sm:py-2.5 bg-[#10B981] hover:bg-[#059669] disabled:bg-slate-400 text-white rounded-xl text-[11px] sm:text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-lg hover:shadow-xl transition-all"
                  >
                    {isSubmitting ? (
                      <span>{isBn ? 'দাখিল করা হচ্ছে...' : 'Submitting...'}</span>
                    ) : (
                      <>
                        <Send className="w-3.5 h-3.5 shrink-0" />
                        <span>{isBn ? 'আবেদন জমা দিন' : 'Submit Application'}</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          </>
        )}

        {/* Modal: সমিতির নিয়মাবলি (Rules Modal) */}
        {showRulesModal && (
          <div className="fixed inset-0 z-[90] bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
            <div className="bg-white rounded-2xl max-w-lg w-full p-4 sm:p-6 space-y-4 max-h-[85vh] overflow-y-auto font-bengali shadow-2xl">
              <div className="flex items-center justify-between border-b pb-2">
                <h3 className="font-black text-base text-slate-900">
                  {isBn ? 'BBL SOMITI — অংশীদারিত্ব নিয়মাবলী' : 'BBL SOMITI — Partnership Rules'}
                </h3>
                <button
                  onClick={() => setShowRulesModal(false)}
                  className="p-1 rounded-full text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="text-xs space-y-2.5 text-slate-700 leading-relaxed font-sans">
                {isBn ? (
                  <>
                    <p>
                      <strong>১. সমবায় ও যৌথ অংশীদারিত্ব:</strong> এই সমিতির উদ্দেশ্য সমবায়ী নীতিতে যৌথ বিনিয়োগ ও বাণিজ্যিক প্রকল্পের মাধ্যমে অর্থনৈতিক অগ্রগতি নিশ্চিত করা।
                    </p>
                    <p>
                      <strong>২. ভর্তি ফি মুক্ত নীতি:</strong> ভর্তির সময় কোনো প্রকার ভর্তি ফি বা নগদ জমা নেয়া হয় না। পরিচালনা পর্ষদের অনুমোদনের পরেই কেবল সদস্যপদ সক্রিয় হবে।
                    </p>
                    <p>
                      <strong>৩. মূলধন ও লাভ-লোকসান:</strong> অংশীদারিত্ব চুক্তির শর্তানুযায়ী নির্ধারিত কিস্তিতে মূলধন ব্যাংকিং চ্যানেলে জমা হবে এবং সমহারে লাভ-লোকসান বণ্টিত হবে।
                    </p>
                    <p>
                      <strong>৪. প্রত্যাহার নীতি:</strong> যে কোনো অংশীদার গঠনতন্ত্রের বিধান মোতাবেক লিখিত নোটিশের মাধ্যমে মূলধন প্রত্যাহারের আবেদন করতে পারবেন।
                    </p>
                  </>
                ) : (
                  <>
                    <p>
                      <strong>1. Cooperative Partnership:</strong> This society aims to ensure sustainable economic growth through joint investments and commercial projects on cooperative principles.
                    </p>
                    <p>
                      <strong>2. Zero Admission Fee Policy:</strong> No admission fee or cash deposit is collected at the time of application. Membership activates only after Managing Authority approval.
                    </p>
                    <p>
                      <strong>3. Capital & Profit-Loss Sharing:</strong> Capital is deposited through verified banking channels as agreed, and profits or losses are distributed proportionally.
                    </p>
                    <p>
                      <strong>4. Withdrawal Policy:</strong> Any partner may apply for capital withdrawal via written notice in accordance with the society constitution.
                    </p>
                  </>
                )}
              </div>

              <button
                onClick={() => {
                  setShowRulesModal(false);
                  setFormData((prev) => ({ ...prev, rulesAgreed: true }));
                }}
                className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                {isBn ? 'পড়েছি ও সম্মত' : 'I Have Read & Agree'}
              </button>
            </div>
          </div>
        )}

        {/* Modal: চুক্তিপত্র (Partnership Deed Modal) */}
        {showDeedModal && (
          <div className="fixed inset-0 z-[90] bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
            <div className="bg-white rounded-2xl max-w-lg w-full p-4 sm:p-6 space-y-4 max-h-[85vh] overflow-y-auto font-bengali shadow-2xl">
              <div className="flex items-center justify-between border-b pb-2">
                <h3 className="font-black text-base text-slate-900">
                  {isBn ? 'BBL SOMITI — খসড়া অংশীদারিত্ব চুক্তিপত্র' : 'BBL SOMITI — Draft Partnership Deed'}
                </h3>
                <button
                  onClick={() => setShowDeedModal(false)}
                  className="p-1 rounded-full text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="text-xs space-y-2.5 text-slate-700 leading-relaxed font-sans">
                {isBn ? (
                  <>
                    <p>
                      <strong>চুক্তির পক্ষগণ:</strong> BBL SOMITI ব্যবস্থাপনা পরিষদ এবং অনুমোদিত অংশীদার (দ্বিতীয় পক্ষ)।
                    </p>
                    <p>
                      <strong>চুক্তির বিষয়বস্তু:</strong> সমিতির প্রকল্পের উন্নয়নে যৌথ মূলধনী অংশগ্রহণ এবং অর্জিত ব্যবসায়িক মুনাফা সমহারে বণ্টন।
                    </p>
                    <p>
                      <strong>অনুমোদন সাপেক্ষ কার্যকারিতা:</strong> অত্র চুক্তিটি সমিতির পরিচালনা পর্ষদ কর্তৃক আনুষ্ঠানিক চূড়ান্ত অনুমোদনের দিন থেকে কার্যকর হবে।
                    </p>
                    <p>
                      <strong>দায়বদ্ধতা:</strong> উভয় পক্ষ সমিতির গঠনতন্ত্র এবং পারস্পরিক স্বার্থ রক্ষায় সম্পূর্ণ দায়বদ্ধ থাকবে।
                    </p>
                  </>
                ) : (
                  <>
                    <p>
                      <strong>Parties to the Deed:</strong> The BBL SOMITI Managing Authority and the Approved Partner (Second Party).
                    </p>
                    <p>
                      <strong>Scope of Agreement:</strong> Joint equity participation in society projects and proportional distribution of realized business profits.
                    </p>
                    <p>
                      <strong>Effective Date:</strong> This agreement takes effect from the date of formal final approval by the Managing Authority.
                    </p>
                    <p>
                      <strong>Accountability:</strong> Both parties remain bound by the society constitution and committed to protecting mutual interests.
                    </p>
                  </>
                )}
              </div>

              <button
                onClick={() => {
                  setShowDeedModal(false);
                  setFormData((prev) => ({ ...prev, rulesAgreed: true }));
                }}
                className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                {isBn ? 'চুক্তির শর্তে একমত' : 'Agree to Deed Terms'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
    </ModalPortal>
  );
};
