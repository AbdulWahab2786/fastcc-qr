export type WorkerLang = "en" | "hi" | "te" | "mr" | "ta";

export interface WorkerLangMeta {
  code: WorkerLang;
  label: string;
  shortLabel: string;
  legacyKey: string;
}

export const WORKER_LANGS: readonly WorkerLangMeta[] = [
  { code: "en", label: "English", shortLabel: "EN", legacyKey: "English" },
  { code: "hi", label: "हिन्दी", shortLabel: "हिन्दी", legacyKey: "Hindi" },
  { code: "te", label: "తెలుగు", shortLabel: "తెలుగు", legacyKey: "Telugu" },
  { code: "mr", label: "मराठी", shortLabel: "मराठी", legacyKey: "Marathi" },
  { code: "ta", label: "தமிழ்", shortLabel: "தமிழ்", legacyKey: "Tamil" },
] as const;

export function isWorkerLang(value: unknown): value is WorkerLang {
  return (
    value === "en" ||
    value === "hi" ||
    value === "te" ||
    value === "mr" ||
    value === "ta"
  );
}

export interface WorkerStrings {
  // Status badges
  statusOkBadge: string;
  statusMaintenanceBadge: string;
  statusFaultyBadge: string;
  lastInspected: string;
  justNow: string;

  // Schedule pills
  dailyCheck: string;
  weeklyCheck: string;
  monthlyCheck: string;
  inspectionOverdue: string;

  // Header & types
  videoSop: string;
  sopAndChecklist: string;
  digitalForm: string;
  operationalLink: string;
  shopFloorReference: string;
  translatingSop: string;

  // SOP & Checklist
  sopInstructions: string;
  noSopSteps: string;
  criticalStep: string;
  checklist: string;
  checkedCountSuffix: string;
  required: string;

  // Paper form
  inspectionFields: string;
  passLabel: string;
  failLabel: string;
  enterObservation: string;
  tapToCapturePhoto: string;
  capturedPrefix: string;

  // URL / File
  verifiedOperationalDest: string;
  openLink: string;
  documentInstructions: string;
  openFile: string;

  // Inspection form
  submitInspection: string;
  zeroLoginSignoff: string;
  workerName: string;
  workerNamePlaceholder: string;
  equipmentStatus: string;
  ok: string;
  needsMaintenance: string;
  faulty: string;
  photoProof: string;
  liveCameraProofBadge: string;
  takePhotoProof: string;
  stampingTimeGps: string;
  photoAttachedPrefix: string;
  notesObservations: string;
  notesPlaceholder: string;
  quickIssueChips: readonly [string, string, string, string, string, string];
  workerDigitalSignature: string;
  signedBadge: string;
  clear: string;
  signHereHint: string;
  submitting: string;

  // Validation errors
  errWorkerNameRequired: string;
  errChecklistRequired: string;
  errFieldRequiredPrefix: string;

  // Confirmation & WhatsApp
  loggedSuccessfully: string;
  inspectionRecordedFor: string;
  statusLabel: string;
  timestampLabel: string;
  workerSignatureLabel: string;
  faultReportedTitle: string;
  maintenanceNeededTitle: string;
  sendWhatsappAlert: string;
  submitAnotherLog: string;

  // Staff PIN gate & Photo verification
  pinGateTitle: string;
  pinGateSubtitle: string;
  pinGateReadOnlyNotice: string;
  unlockWithPin: string;
  verifyingPin: string;
  clearPin: string;
  invalidPinError: string;
  tooManyAttemptsError: string;
  verifiedStaffBadge: string;
  duplicatePhotoWarning: string;

  // IPQC Inspection
  ipqcBadge: string;
  ipqcActiveProduct: string;
  ipqcSwitchProduct: string;
  ipqcCustomProduct: string;
  ipqcProductMaster: string;
  ipqcProductionDetails: string;
  ipqcBatchLotNo: string;
  ipqcShift: string;
  ipqcActualWeight: string;
  ipqcSampleQty: string;
  ipqcOperatorName: string;
  ipqcVisualDefects: string;
  ipqcMarkAllOk: string;
  ipqcAffectedPcs: string;
  ipqcDefectSummary: string;
  ipqcInspectedPcs: string;
  ipqcRejectedPcs: string;
  ipqcAcceptedPcs: string;
  ipqcRejectionPct: string;
  ipqcDimensions: string;
  ipqcFitmentChecks: string;
  ipqcPhotoCompare: string;
  ipqcRemarksSection: string;
  ipqcDispositionTitle: string;
  ipqcAcceptedBtn: string;
  ipqcHoldBtn: string;
  ipqcRejectedBtn: string;
  ipqcCheckedBySig: string;
  ipqcSubmitReport: string;
  ipqcReportNoLabel: string;
  ipqcErrBatchRequired: string;
  ipqcErrDispositionRequired: string;
}

const DICTIONARY: Record<WorkerLang, WorkerStrings> = {
  en: {
    statusOkBadge: "OPERATIONAL (OK)",
    statusMaintenanceBadge: "NEEDS MAINTENANCE",
    statusFaultyBadge: "FAULTY — DO NOT USE",
    lastInspected: "Last inspected",
    justNow: "Just now",

    dailyCheck: "Daily Check",
    weeklyCheck: "Weekly Check",
    monthlyCheck: "Monthly Check",
    inspectionOverdue: "Inspection Overdue",

    videoSop: "Video SOP",
    sopAndChecklist: "SOP & Checklist",
    digitalForm: "Digital Form",
    operationalLink: "Operational Link",
    shopFloorReference: "Shop-Floor Reference",
    translatingSop: "Translating SOP...",

    sopInstructions: "SOP Instructions",
    noSopSteps:
      "No SOP steps attached yet. Complete the QC checklist below to log your inspection.",
    criticalStep: "Critical Safety / Quality Step",
    checklist: "Checklist",
    checkedCountSuffix: "checked",
    required: "Required",

    inspectionFields: "Inspection Fields",
    passLabel: "PASS",
    failLabel: "FAIL",
    enterObservation: "Enter observation...",
    tapToCapturePhoto: "Tap to Capture Photo",
    capturedPrefix: "Captured:",

    verifiedOperationalDest: "Verified Operational Destination",
    openLink: "Open Link",
    documentInstructions: "Document / Instructions",
    openFile: "Open File",

    submitInspection: "Submit Inspection",
    zeroLoginSignoff: "Zero-login sign-off — timestamped automatically.",
    workerName: "Worker Name",
    workerNamePlaceholder: "e.g. Rajesh Kumar",
    equipmentStatus: "Equipment Status",
    ok: "OK",
    needsMaintenance: "Needs Maintenance",
    faulty: "Faulty",
    photoProof: "Photo Proof",
    liveCameraProofBadge: "Live Camera Proof • Auto-stamped with Time & GPS",
    takePhotoProof: "Take Photo Proof",
    stampingTimeGps: "Stamping Time & GPS...",
    photoAttachedPrefix: "Photo attached:",
    notesObservations: "Notes / Observations",
    notesPlaceholder: "Any defect or shift note...",
    quickIssueChips: [
      "Leakage",
      "Unusual Noise",
      "Damaged Part",
      "Power / Electrical",
      "Calibration Needed",
      "Safety Hazard",
    ],
    workerDigitalSignature: "Worker Digital Signature",
    signedBadge: "Signed",
    clear: "Clear",
    signHereHint: "Sign here with finger or mouse",
    submitting: "Submitting...",

    errWorkerNameRequired: "Please enter your name before submitting the log.",
    errChecklistRequired:
      "Please complete all required QC checklist items before submitting.",
    errFieldRequiredPrefix: "Please complete required field:",

    loggedSuccessfully: "Logged Successfully",
    inspectionRecordedFor: "Inspection recorded for",
    statusLabel: "Status",
    timestampLabel: "Timestamp",
    workerSignatureLabel: "Worker Signature",
    faultReportedTitle: "Fault Reported — Alert Manager Now",
    maintenanceNeededTitle: "Maintenance Needed — Notify Manager",
    sendWhatsappAlert: "Send Instant Alert on WhatsApp",
    submitAnotherLog: "Submit Another Log",
    pinGateTitle: "Staff PIN Required",
    pinGateSubtitle:
      "Enter your 4-digit staff PIN to unlock inspection logging on this device for 30 days.",
    pinGateReadOnlyNotice:
      "SOP instructions are visible below in read-only mode until unlocked.",
    unlockWithPin: "Unlock Inspection Form",
    verifyingPin: "Verifying PIN...",
    clearPin: "Clear",
    invalidPinError: "Invalid 4-digit PIN. Please try again.",
    tooManyAttemptsError: "Too many failed attempts. Locked for 15 minutes.",
    verifiedStaffBadge: "Verified Staff",
    duplicatePhotoWarning:
      "Duplicate photo detected and flagged for manager review.",

    ipqcBadge: "IPQC Inspection",
    ipqcActiveProduct: "Active Product",
    ipqcSwitchProduct: "Switch Product",
    ipqcCustomProduct: "Custom Product",
    ipqcProductMaster: "Product Master Specs",
    ipqcProductionDetails: "Production Details",
    ipqcBatchLotNo: "Batch / Lot No.",
    ipqcShift: "Shift",
    ipqcActualWeight: "Actual Weight (g)",
    ipqcSampleQty: "Sample Qty",
    ipqcOperatorName: "Operator / Inspector",
    ipqcVisualDefects: "Visual Moulding Defects",
    ipqcMarkAllOk: "Mark All OK",
    ipqcAffectedPcs: "Affected pcs",
    ipqcDefectSummary: "Defect Summary",
    ipqcInspectedPcs: "Inspected pcs",
    ipqcRejectedPcs: "Rejected pcs",
    ipqcAcceptedPcs: "Accepted pcs",
    ipqcRejectionPct: "Rejection %",
    ipqcDimensions: "Critical Dimensions",
    ipqcFitmentChecks: "Assembly / Fitment / Gauge",
    ipqcPhotoCompare: "Master vs. Live Photo",
    ipqcRemarksSection: "Remarks & Corrective Action",
    ipqcDispositionTitle: "Disposition & Sign-Off",
    ipqcAcceptedBtn: "Accepted / Continue production",
    ipqcHoldBtn: "Hold",
    ipqcRejectedBtn: "Rejected",
    ipqcCheckedBySig: "Checked By Signature",
    ipqcSubmitReport: "Submit IPQC Report",
    ipqcReportNoLabel: "Report No.",
    ipqcErrBatchRequired: "Please enter the Batch / Lot No. before submitting.",
    ipqcErrDispositionRequired:
      "Please select a disposition (Accepted, Hold, or Rejected).",
  },
  hi: {
    statusOkBadge: "चालू हालत (OK)",
    statusMaintenanceBadge: "सर्विस / मरम्मत ज़रूरी",
    statusFaultyBadge: "खराब — इस्तेमाल न करें",
    lastInspected: "पिछली जाँच",
    justNow: "अभी",

    dailyCheck: "रोज़ाना जाँच",
    weeklyCheck: "साप्ताहिक जाँच",
    monthlyCheck: "मासिक जाँच",
    inspectionOverdue: "जाँच बाकी है",

    videoSop: "वीडियो SOP",
    sopAndChecklist: "SOP और चेकलिस्ट",
    digitalForm: "डिजिटल फ़ॉर्म",
    operationalLink: "ऑपरेशनल लिंक",
    shopFloorReference: "शॉप-फ़्लोर गाइड",
    translatingSop: "SOP अनुवाद हो रहा है...",

    sopInstructions: "SOP निर्देश",
    noSopSteps:
      "अभी कोई SOP चरण नहीं जुड़े हैं। लॉग जमा करने के लिए नीचे दी गई चेकलिस्ट पूरी करें।",
    criticalStep: "जरूरी सुरक्षा / क्वालिटी चरण",
    checklist: "चेकलिस्ट",
    checkedCountSuffix: "पूरे हुए",
    required: "ज़रूरी",

    inspectionFields: "जाँच के बिंदु",
    passLabel: "सही (PASS)",
    failLabel: "खराब (FAIL)",
    enterObservation: "अपना विवरण लिखें...",
    tapToCapturePhoto: "फ़ोटो खींचने के लिए दबाएं",
    capturedPrefix: "फ़ोटो ली गई:",

    verifiedOperationalDest: "सत्यापित कार्य लिंक",
    openLink: "लिंक खोलें",
    documentInstructions: "दस्तावेज़ / निर्देश",
    openFile: "फ़ाइल खोलें",

    submitInspection: "जाँच जमा करें",
    zeroLoginSignoff: "बिना लॉगिन के — समय अपने आप दर्ज होगा।",
    workerName: "कर्मचारी का नाम",
    workerNamePlaceholder: "जैसे राजेश कुमार",
    equipmentStatus: "मशीन की स्थिति",
    ok: "सही (OK)",
    needsMaintenance: "मरम्मत ज़रूरी",
    faulty: "खराब",
    photoProof: "फ़ोटो सबूत",
    liveCameraProofBadge: "लाइव कैमरा प्रूफ़ • समय और GPS ऑटो-स्टैम्प",
    takePhotoProof: "फ़ोटो खींचें",
    stampingTimeGps: "समय और GPS लग रहा है...",
    photoAttachedPrefix: "फ़ोटो जुड़ी:",
    notesObservations: "नोट्स / टिप्पणी",
    notesPlaceholder: "कोई खराबी या शिफ्ट की बात लिखें...",
    quickIssueChips: [
      "लीकेज / रिसाव",
      "अजीब आवाज़",
      "टूटा हुआ हिस्सा",
      "बिजली / पावर खराबी",
      "कैलिब्रेशन ज़रूरी",
      "सुरक्षा खतरा",
    ],
    workerDigitalSignature: "कर्मचारी के डिजिटल हस्ताक्षर",
    signedBadge: "हस्ताक्षर हो गए",
    clear: "साफ़ करें",
    signHereHint: "यहाँ उंगली या माउस से साइन करें",
    submitting: "जमा हो रहा है...",

    errWorkerNameRequired: "कृपया लॉग जमा करने से पहले अपना नाम लिखें।",
    errChecklistRequired:
      "कृपया जमा करने से पहले सभी ज़रूरी चेकलिस्ट आइटम पूरे करें।",
    errFieldRequiredPrefix: "कृपया यह ज़रूरी फ़ील्ड भरें:",

    loggedSuccessfully: "सफलतापूर्वक दर्ज हुआ",
    inspectionRecordedFor: "इनके लिए जाँच दर्ज की गई:",
    statusLabel: "स्थिति",
    timestampLabel: "समय",
    workerSignatureLabel: "कर्मचारी के हस्ताक्षर",
    faultReportedTitle: "खराबी दर्ज — अभी मैनेजर को सूचना दें",
    maintenanceNeededTitle: "मरम्मत ज़रूरी — मैनेजर को बताएं",
    sendWhatsappAlert: "WhatsApp पर तुरंत अलर्ट भेजें",
    submitAnotherLog: "एक और जाँच दर्ज करें",
    pinGateTitle: "स्टाफ़ PIN आवश्यक है",
    pinGateSubtitle:
      "इस डिवाइस पर 30 दिनों के लिए निरीक्षण लॉग अनलॉक करने हेतु अपना 4-अंकीय PIN दर्ज करें।",
    pinGateReadOnlyNotice:
      "अनलॉक होने तक नीचे SOP निर्देश केवल पढ़ने के लिए दिखाई दे रहे हैं।",
    unlockWithPin: "निरीक्षण फ़ॉर्म अनलॉक करें",
    verifyingPin: "PIN जाँचा जा रहा है...",
    clearPin: "साफ़ करें",
    invalidPinError: "अमान्य 4-अंकीय PIN। कृपया पुनः प्रयास करें।",
    tooManyAttemptsError: "बहुत अधिक गलत प्रयास। 15 मिनट के लिए लॉक।",
    verifiedStaffBadge: "सत्यापित स्टाफ़",
    duplicatePhotoWarning:
      "डुप्लिकेट फ़ोटो की पहचान हुई और प्रबंधक समीक्षा के लिए चिह्नित किया गया।",

    ipqcBadge: "IPQC जाँच",
    ipqcActiveProduct: "सक्रिय प्रोडक्ट",
    ipqcSwitchProduct: "प्रोडक्ट बदलें",
    ipqcCustomProduct: "कस्टम प्रोडक्ट",
    ipqcProductMaster: "प्रोडक्ट मास्टर विवरण",
    ipqcProductionDetails: "प्रोडक्शन विवरण",
    ipqcBatchLotNo: "बैच / लॉट नंबर",
    ipqcShift: "शिफ्ट",
    ipqcActualWeight: "वास्तविक वज़न (g)",
    ipqcSampleQty: "सैंपल मात्रा",
    ipqcOperatorName: "ऑपरेटर / निरीक्षक",
    ipqcVisualDefects: "विजुअल मोल्डिंग दोष",
    ipqcMarkAllOk: "सभी OK करें",
    ipqcAffectedPcs: "प्रभावित पीस",
    ipqcDefectSummary: "दोष सारांश",
    ipqcInspectedPcs: "जाँचे गए पीस",
    ipqcRejectedPcs: "रिजेक्ट पीस",
    ipqcAcceptedPcs: "स्वीकृत पीस",
    ipqcRejectionPct: "रिजेक्शन %",
    ipqcDimensions: "मुख्य माप (Dimensions)",
    ipqcFitmentChecks: "फिटमेंट / गेज जाँच",
    ipqcPhotoCompare: "मास्टर बनाम लाइव फ़ोटो",
    ipqcRemarksSection: "टिप्पणी और सुधारात्मक कार्रवाई",
    ipqcDispositionTitle: "निर्णय और हस्ताक्षर",
    ipqcAcceptedBtn: "स्वीकृत / उत्पादन जारी रखें",
    ipqcHoldBtn: "रोकें (Hold)",
    ipqcRejectedBtn: "अस्वीकृत (Rejected)",
    ipqcCheckedBySig: "जाँचकर्ता के हस्ताक्षर",
    ipqcSubmitReport: "IPQC रिपोर्ट जमा करें",
    ipqcReportNoLabel: "रिपोर्ट नंबर",
    ipqcErrBatchRequired: "कृपया जमा करने से पहले बैच / लॉट नंबर दर्ज करें।",
    ipqcErrDispositionRequired:
      "कृपया निर्णय चुनें (स्वीकृत, होल्ड, या अस्वीकृत)।",
  },
  te: {
    statusOkBadge: "పనిచేస్తోంది (OK)",
    statusMaintenanceBadge: "మరమ్మత్తు అవసరం",
    statusFaultyBadge: "చెడిపోయింది — వాడవద్దు",
    lastInspected: "చివరి తనిఖీ",
    justNow: "ఇప్పుడే",

    dailyCheck: "రోజువారీ తనిఖీ",
    weeklyCheck: "వారపు తనిఖీ",
    monthlyCheck: "నెలవారీ తనిఖీ",
    inspectionOverdue: "తనిఖీ ఆలస్యమైంది",

    videoSop: "వీడియో SOP",
    sopAndChecklist: "SOP & చెక్‌లిస్ట్",
    digitalForm: "డిజిటల్ ఫారం",
    operationalLink: "పని లింక్",
    shopFloorReference: "షాప్-ఫ్లోర్ గైడ్",
    translatingSop: "SOP అనువాదం అవుతోంది...",

    sopInstructions: "SOP సూచనలు",
    noSopSteps:
      "ఇంకా SOP దశలు లేవు. తనిఖీ నమోదు చేయడానికి కింది చెక్‌లిస్ట్ పూర్తి చేయండి.",
    criticalStep: "ముఖ్యమైన భద్రత / నాణ్యత దశ",
    checklist: "చెక్‌లిస్ట్",
    checkedCountSuffix: "పూర్తయ్యాయి",
    required: "తప్పనిసరి",

    inspectionFields: "తనిఖీ అంశాలు",
    passLabel: "సరిగ్గా ఉంది (PASS)",
    failLabel: "లోపం (FAIL)",
    enterObservation: "వివరాలు రాయండి...",
    tapToCapturePhoto: "ఫోటో తీయడానికి నొక్కండి",
    capturedPrefix: "ఫోటో తీసింది:",

    verifiedOperationalDest: "ధృవీకరించబడిన పని లింక్",
    openLink: "లింక్ తెరవండి",
    documentInstructions: "పత్రం / సూచనలు",
    openFile: "ఫైల్ తెరవండి",

    submitInspection: "తనిఖీ సమర్పించండి",
    zeroLoginSignoff: "లాగిన్ అవసరం లేదు — సమయం ఆటోమేటిక్‌గా నమోదవుతుంది.",
    workerName: "ఉద్యోగి పేరు",
    workerNamePlaceholder: "ఉదా. రాజేష్ కుమార్",
    equipmentStatus: "యంత్రం స్థితి",
    ok: "బాగుంది (OK)",
    needsMaintenance: "మరమ్మత్తు అవసరం",
    faulty: "చెడిపోయింది",
    photoProof: "ఫోటో రుజువు",
    liveCameraProofBadge: "లైవ్ కెమెరా ప్రూఫ్ • సమయం & GPS ఆటో-స్టాంప్",
    takePhotoProof: "ఫోటో తీయండి",
    stampingTimeGps: "సమయం & GPS జోడిస్తోంది...",
    photoAttachedPrefix: "ఫోటో జతచేయబడింది:",
    notesObservations: "గమనికలు / పరిశీలనలు",
    notesPlaceholder: "ఏదైనా లోపం లేదా షిఫ్ట్ నోట్ రాయండి...",
    quickIssueChips: [
      "లీకేజ్",
      "అసాధారణ శబ్దం",
      "దెబ్బతిన్న భాగం",
      "పవర్ / ఎలక్ట్రికల్",
      "కాలిబ్రేషన్ అవసరం",
      "భద్రతా ప్రమాదం",
    ],
    workerDigitalSignature: "ఉద్యోగి డిజిటల్ సంతకం",
    signedBadge: "సంతకం అయింది",
    clear: "తొలగించు",
    signHereHint: "ఇక్కడ వేలితో లేదా మౌస్‌తో సంతకం చేయండి",
    submitting: "సమర్పిస్తోంది...",

    errWorkerNameRequired: "దయచేసి సమర్పించే ముందు మీ పేరు రాయండి.",
    errChecklistRequired:
      "దయచేసి సమర్పించే ముందు అన్ని తప్పనిసరి చెక్‌లిస్ట్ అంశాలను పూర్తి చేయండి.",
    errFieldRequiredPrefix: "దయచేసి ఈ తప్పనిసరి ఫీల్డ్ పూర్తి చేయండి:",

    loggedSuccessfully: "విజయవంతంగా నమోదైంది",
    inspectionRecordedFor: "వీరి కోసం తనిఖీ నమోదైంది:",
    statusLabel: "స్థితి",
    timestampLabel: "సమయం",
    workerSignatureLabel: "ఉద్యోగి సంతకం",
    faultReportedTitle: "లోపం నమోదైంది — వెంటనే మేనేజర్‌కు తెలపండి",
    maintenanceNeededTitle: "మరమ్మత్తు అవసరం — మేనేజర్‌కు తెలపండి",
    sendWhatsappAlert: "WhatsApp లో వెంటనే అలర్ట్ పంపండి",
    submitAnotherLog: "మరో తనిఖీ నమోదు చేయండి",
    pinGateTitle: "సిబ్బంది PIN అవసరం",
    pinGateSubtitle:
      "ఈ పరికరంలో 30 రోజుల పాటు తనిఖీ లాగింగ్ అన్‌లాక్ చేయడానికి మీ 4-అంకెల PIN నమోదు చేయండి.",
    pinGateReadOnlyNotice:
      "అన్‌లాక్ అయ్యే వరకు దిగువ SOP సూచనలు చదవడానికి మాత్రమే కనిపిస్తాయి.",
    unlockWithPin: "తనిఖీ ఫారమ్ అన్‌లాక్ చేయండి",
    verifyingPin: "PIN ధృవీకరిస్తోంది...",
    clearPin: "క్లియర్",
    invalidPinError: "తప్పు 4-అంకెల PIN. దయచేసి మళ్లీ ప్రయత్నించండి.",
    tooManyAttemptsError: "చాలా తప్పు ప్రయత్నాలు. 15 నిమిషాలు లాక్ చేయబడింది.",
    verifiedStaffBadge: "ధృవీకరించబడిన సిబ్బంది",
    duplicatePhotoWarning:
      "నకిలీ ఫోటో గుర్తించబడింది మరియు మేనేజర్ సమీక్షకు ఫ్లాగ్ చేయబడింది.",

    ipqcBadge: "IPQC తనిఖీ",
    ipqcActiveProduct: "ప్రస్తుత ప్రొడక్ట్",
    ipqcSwitchProduct: "ప్రొడక్ట్ మార్చండి",
    ipqcCustomProduct: "కస్టమ్ ప్రొడక్ట్",
    ipqcProductMaster: "ప్రొడక్ట్ మాస్టర్ వివరాలు",
    ipqcProductionDetails: "ప్రొడక్షన్ వివరాలు",
    ipqcBatchLotNo: "బ్యాచ్ / లాట్ నం.",
    ipqcShift: "షిఫ్ట్",
    ipqcActualWeight: "అసలు బరువు (g)",
    ipqcSampleQty: "శాంపిల్ సంఖ్య",
    ipqcOperatorName: "ఆపరేటర్ / ఇన్‌స్పెక్టర్",
    ipqcVisualDefects: "విజువల్ మౌల్డింగ్ లోపాలు",
    ipqcMarkAllOk: "అన్నీ OK చేయండి",
    ipqcAffectedPcs: "లోపం ఉన్న పీసులు",
    ipqcDefectSummary: "లోపాల సారాంశం",
    ipqcInspectedPcs: "తనిఖీ చేసిన పీసులు",
    ipqcRejectedPcs: "తిరస్కరించిన పీసులు",
    ipqcAcceptedPcs: "ఆమోదించిన పీసులు",
    ipqcRejectionPct: "రిజెక్షన్ %",
    ipqcDimensions: "ముఖ్య కొలతలు (Dimensions)",
    ipqcFitmentChecks: "ఫిట్‌మెంట్ / గేజ్ తనిఖీ",
    ipqcPhotoCompare: "మాస్టర్ vs లైవ్ ఫోటో",
    ipqcRemarksSection: "గమనికలు & దిద్దుబాటు చర్య",
    ipqcDispositionTitle: "నిర్ణయం & సంతకం",
    ipqcAcceptedBtn: "ఆమోదించబడింది / ఉత్పత్తి కొనసాగించండి",
    ipqcHoldBtn: "హోల్డ్ (Hold)",
    ipqcRejectedBtn: "తిరస్కరించబడింది (Rejected)",
    ipqcCheckedBySig: "తనిఖీ చేసిన వారి సంతకం",
    ipqcSubmitReport: "IPQC నివేదిక సమర్పించండి",
    ipqcReportNoLabel: "నివేదిక నం.",
    ipqcErrBatchRequired: "దయచేసి సమర్పించే ముందు బ్యాచ్ / లాట్ నం. నమోదు చేయండి.",
    ipqcErrDispositionRequired:
      "దయచేసి ఒక నిర్ణయాన్ని ఎంచుకోండి (Accepted, Hold, లేదా Rejected).",
  },
  mr: {
    statusOkBadge: "चालू स्थिती (OK)",
    statusMaintenanceBadge: "दुरुस्ती आवश्यक",
    statusFaultyBadge: "बंद / खराब — वापरू नका",
    lastInspected: "शेवटची तपासणी",
    justNow: "आत्ताच",

    dailyCheck: "दैनिक तपासणी",
    weeklyCheck: "साप्ताहिक तपासणी",
    monthlyCheck: "मासिक तपासणी",
    inspectionOverdue: "तपासणी बाकी आहे",

    videoSop: "व्हिडिओ SOP",
    sopAndChecklist: "SOP आणि चेकलिस्ट",
    digitalForm: "डिजिटल फॉर्म",
    operationalLink: "कामाची लिंक",
    shopFloorReference: "शॉप-फ्लोर माहिती",
    translatingSop: "SOP भाषांतर होत आहे...",

    sopInstructions: "SOP सूचना",
    noSopSteps:
      "अद्याप SOP पायऱ्या जोडलेल्या नाहीत. नोंद करण्यासाठी खालील चेकलिस्ट पूर्ण करा.",
    criticalStep: "महत्त्वाची सुरक्षा / गुणवत्ता पायरी",
    checklist: "चेकलिस्ट",
    checkedCountSuffix: "पूर्ण",
    required: "आवश्यक",

    inspectionFields: "तपासणी मुद्दे",
    passLabel: "योग्य (PASS)",
    failLabel: "दोष (FAIL)",
    enterObservation: "निरीक्षण लिहा...",
    tapToCapturePhoto: "फोटो काढण्यासाठी दाबा",
    capturedPrefix: "फोटो घेतला:",

    verifiedOperationalDest: "पडताळलेली कामाची लिंक",
    openLink: "लिंक उघडा",
    documentInstructions: "दस्तऐवज / सूचना",
    openFile: "फाइल उघडा",

    submitInspection: "तपासणी सबमिट करा",
    zeroLoginSignoff: "लॉगिनशिवाय — वेळ आपोआप नोंदवली जाईल.",
    workerName: "कामगाराचे नाव",
    workerNamePlaceholder: "उदा. राजेश कुमार",
    equipmentStatus: "मशीनची स्थिती",
    ok: "ठीक (OK)",
    needsMaintenance: "दुरुस्ती आवश्यक",
    faulty: "खराब",
    photoProof: "फोटो पुरावा",
    liveCameraProofBadge: "लाइव्ह कॅमेरा पुरावा • वेळ आणि GPS ऑटो-स्टॅम्प",
    takePhotoProof: "फोटो काढा",
    stampingTimeGps: "वेळ आणि GPS जोडत आहे...",
    photoAttachedPrefix: "फोटो जोडला:",
    notesObservations: "नोंदी / निरीक्षणे",
    notesPlaceholder: "काही दोष किंवा शिफ्टची नोंद लिहा...",
    quickIssueChips: [
      "गळती / लीकेज",
      "असामान्य आवाज",
      "खराब / तुटलेला भाग",
      "वीज / इलेक्ट्रिकल",
      "कॅलिब्रेशन आवश्यक",
      "सुरक्षा धोका",
    ],
    workerDigitalSignature: "कामगाराची डिजिटल सही",
    signedBadge: "सही झाली",
    clear: "पुसा",
    signHereHint: "येथे बोटाने किंवा माउसने सही करा",
    submitting: "सबमिट होत आहे...",

    errWorkerNameRequired: "कृपया सबमिट करण्यापूर्वी तुमचे नाव लिहा.",
    errChecklistRequired:
      "कृपया सबमिट करण्यापूर्वी सर्व आवश्यक चेकलिस्ट पूर्ण करा.",
    errFieldRequiredPrefix: "कृपया हे आवश्यक रकाने भरा:",

    loggedSuccessfully: "यशस्वीरित्या नोंदवले",
    inspectionRecordedFor: "यांच्यासाठी तपासणी नोंदवली:",
    statusLabel: "स्थिती",
    timestampLabel: "वेळ",
    workerSignatureLabel: "कामगाराची सही",
    faultReportedTitle: "दोष आढळला — लगेच मॅनेजरला कळवा",
    maintenanceNeededTitle: "दुरुस्ती आवश्यक — मॅनेजरला कळवा",
    sendWhatsappAlert: "WhatsApp वर तात्काळ अलर्ट पाठवा",
    submitAnotherLog: "दुसरी तपासणी नोंदवा",
    pinGateTitle: "कर्मचारी PIN आवश्यक आहे",
    pinGateSubtitle:
      "या डिव्हाइसवर 30 दिवसांसाठी तपासणी लॉग अनलॉक करण्यासाठी तुमचा 4-अंकी PIN टाका.",
    pinGateReadOnlyNotice:
      "अनलॉक होईपर्यंत खालील SOP सूचना फक्त वाचण्यासाठी दिसतील.",
    unlockWithPin: "तपासणी फॉर्म अनलॉक करा",
    verifyingPin: "PIN तपासत आहे...",
    clearPin: "पुसा",
    invalidPinError: "चुकीचा 4-अंकी PIN. कृपया पुन्हा प्रयत्न करा.",
    tooManyAttemptsError: "खूप चुकीचे प्रयत्न. 15 मिनिटांसाठी लॉक केले आहे.",
    verifiedStaffBadge: "सत्यापित कर्मचारी",
    duplicatePhotoWarning:
      "डुप्लिकेट फोटो आढळला आणि व्यवस्थापक तपासणीसाठी चिन्हांकित केला.",

    ipqcBadge: "IPQC तपासणी",
    ipqcActiveProduct: "सक्रिय उत्पादन",
    ipqcSwitchProduct: "उत्पादन बदला",
    ipqcCustomProduct: "कस्टम उत्पादन",
    ipqcProductMaster: "उत्पादन मास्टर तपशील",
    ipqcProductionDetails: "उत्पादन तपशील",
    ipqcBatchLotNo: "बॅच / लॉट क्र.",
    ipqcShift: "शिफ्ट",
    ipqcActualWeight: "प्रत्यक्ष वजन (g)",
    ipqcSampleQty: "नमुना संख्या",
    ipqcOperatorName: "ऑपरेटर / निरीक्षक",
    ipqcVisualDefects: "दिसणारे मोल्डिंग दोष",
    ipqcMarkAllOk: "सर्व OK करा",
    ipqcAffectedPcs: "प्रभावित नग",
    ipqcDefectSummary: "दोष सारांश",
    ipqcInspectedPcs: "तपासलेले नग",
    ipqcRejectedPcs: "नाकारलेले नग",
    ipqcAcceptedPcs: "स्वीकारलेले नग",
    ipqcRejectionPct: "नाकारलेले %",
    ipqcDimensions: "महत्त्वाची मोजमापे (Dimensions)",
    ipqcFitmentChecks: "फिटमेंट / गेज तपासणी",
    ipqcPhotoCompare: "मास्टर विरुद्ध लाइव्ह फोटो",
    ipqcRemarksSection: "शेरा आणि सुधारात्मक कार्यवाही",
    ipqcDispositionTitle: "निर्णय आणि स्वाक्षरी",
    ipqcAcceptedBtn: "स्वीकृत / उत्पादन सुरू ठेवा",
    ipqcHoldBtn: "थांबवा (Hold)",
    ipqcRejectedBtn: "नाकारले (Rejected)",
    ipqcCheckedBySig: "तपासणी करणाऱ्याची स्वाक्षरी",
    ipqcSubmitReport: "IPQC अहवाल सबमिट करा",
    ipqcReportNoLabel: "अहवाल क्र.",
    ipqcErrBatchRequired: "कृपया सबमिट करण्यापूर्वी बॅच / लॉट क्र. टाका.",
    ipqcErrDispositionRequired:
      "कृपया निर्णय निवडा (स्वीकृत, होल्ड, किंवा नाकारले).",
  },
  ta: {
    statusOkBadge: "இயங்கும் நிலை (OK)",
    statusMaintenanceBadge: "பராமரிப்பு தேவை",
    statusFaultyBadge: "பழுது — பயன்படுத்த வேண்டாம்",
    lastInspected: "கடைசி ஆய்வு",
    justNow: "இப்போது",

    dailyCheck: "தினசரி ஆய்வு",
    weeklyCheck: "வாராந்திர ஆய்வு",
    monthlyCheck: "மாதாந்திர ஆய்வு",
    inspectionOverdue: "ஆய்வு தாமதமானது",

    videoSop: "வீடியோ SOP",
    sopAndChecklist: "SOP & சரிபார்ப்புப் பட்டியல்",
    digitalForm: "டிஜிட்டல் படிவம்",
    operationalLink: "பணி இணைப்பு",
    shopFloorReference: "பணித்தள வழிகாட்டி",
    translatingSop: "SOP மொழிபெயர்க்கப்படுகிறது...",

    sopInstructions: "SOP வழிமுறைகள்",
    noSopSteps:
      "SOP படிகள் இன்னும் சேர்க்கப்படவில்லை. பதிவு செய்ய கீழே உள்ள சரிபார்ப்புப் பட்டியலை முடிக்கவும்.",
    criticalStep: "முக்கிய பாதுகாப்பு / தரப் படி",
    checklist: "சரிபார்ப்புப் பட்டியல்",
    checkedCountSuffix: "முடிந்தது",
    required: "கட்டாயம்",

    inspectionFields: "ஆய்வு விவரங்கள்",
    passLabel: "சரி (PASS)",
    failLabel: "தவறு (FAIL)",
    enterObservation: "குறிப்பை உள்ளிடவும்...",
    tapToCapturePhoto: "புகைப்படம் எடுக்க அழுத்தவும்",
    capturedPrefix: "எடுக்கப்பட்டது:",

    verifiedOperationalDest: "சரிபார்க்கப்பட்ட பணி இணைப்பு",
    openLink: "இணைப்பைத் திற",
    documentInstructions: "ஆவணம் / வழிமுறைகள்",
    openFile: "கோப்பைத் திற",

    submitInspection: "ஆய்வைச் சமர்ப்பி",
    zeroLoginSignoff: "உள்நுழைவு தேவையில்லை — நேரம் தானாகப் பதிவாகும்.",
    workerName: "பணியாளர் பெயர்",
    workerNamePlaceholder: "எ.கா. ராஜேஷ் குமார்",
    equipmentStatus: "இயந்திர நிலை",
    ok: "நன்று (OK)",
    needsMaintenance: "பராமரிப்பு தேவை",
    faulty: "பழுது",
    photoProof: "புகைப்பட ஆதாரம்",
    liveCameraProofBadge: "நேரடி கேமரா ஆதாரம் • நேரம் & GPS தானியங்கி முத்திரை",
    takePhotoProof: "புகைப்படம் எடு",
    stampingTimeGps: "நேரம் & GPS சேர்க்கப்படுகிறது...",
    photoAttachedPrefix: "புகைப்படம் இணைக்கப்பட்டது:",
    notesObservations: "குறிப்புகள் / அவதானிப்புகள்",
    notesPlaceholder: "ஏதேனும் பழுது அல்லது ஷிப்ட் குறிப்பு...",
    quickIssueChips: [
      "கசிவு",
      "அசாதாரண சத்தம்",
      "சேதமடைந்த பாகம்",
      "மின்சாரம் / பவர்",
      "அளவுத்திருத்தம் தேவை",
      "பாதுகாப்பு அபாயம்",
    ],
    workerDigitalSignature: "பணியாளர் டிஜிட்டல் கையொப்பம்",
    signedBadge: "கையொப்பமிடப்பட்டது",
    clear: "அழி",
    signHereHint: "இங்கே விரல் அல்லது மவுஸ் மூலம் கையொப்பமிடவும்",
    submitting: "சமர்ப்பிக்கிறது...",

    errWorkerNameRequired: "சமர்ப்பிக்கும் முன் உங்கள் பெயரை உள்ளிடவும்.",
    errChecklistRequired:
      "சமர்ப்பிக்கும் முன் அனைத்து கட்டாய சரிபார்ப்புப் பட்டியல் உருப்படிகளையும் முடிக்கவும்.",
    errFieldRequiredPrefix: "இந்தக் கட்டாயப் புலத்தை நிரப்பவும்:",

    loggedSuccessfully: "வெற்றிகரமாகப் பதிவானது",
    inspectionRecordedFor: "இவருக்கான ஆய்வுப் பதிவு:",
    statusLabel: "நிலை",
    timestampLabel: "நேரம்",
    workerSignatureLabel: "பணியாளர் கையொப்பம்",
    faultReportedTitle: "பழுது பதிவானது — மேலாளருக்கு உடனே தெரிவிக்கவும்",
    maintenanceNeededTitle: "பராமரிப்பு தேவை — மேலாளருக்குத் தெரிவிக்கவும்",
    sendWhatsappAlert: "WhatsApp-இல் உடனடி எச்சரிக்கை அனுப்பு",
    submitAnotherLog: "மற்றொரு ஆய்வைப் பதிவு செய்",
    pinGateTitle: "பணியாளர் PIN தேவை",
    pinGateSubtitle:
      "இந்த சாதனத்தில் 30 நாட்களுக்கு ஆய்வுப் பதிவைத் திறக்க உங்கள் 4-இலக்க PIN-ஐ உள்ளிடவும்.",
    pinGateReadOnlyNotice:
      "திறக்கப்படும் வரை கீழே உள்ள SOP வழிமுறைகள் படிக்க மட்டுமே தெரியும்.",
    unlockWithPin: "ஆய்வுப் படிவத்தைத் திறக்கவும்",
    verifyingPin: "PIN சரிபார்க்கப்படுகிறது...",
    clearPin: "அழி",
    invalidPinError: "தவறான 4-இலக்க PIN. மீண்டும் முயற்சிக்கவும்.",
    tooManyAttemptsError: "அதிக தவறான முயற்சிகள். 15 நிமிடங்களுக்கு பூட்டப்பட்டது.",
    verifiedStaffBadge: "சரிபார்க்கப்பட்ட பணியாளர்",
    duplicatePhotoWarning:
      "நகல் புகைப்படம் கண்டறியப்பட்டு மேலாளர் மதிப்பாய்வுக்குக் குறிக்கப்பட்டது.",

    ipqcBadge: "IPQC ஆய்வு",
    ipqcActiveProduct: "தற்போதைய தயாரிப்பு",
    ipqcSwitchProduct: "தயாரிப்பை மாற்று",
    ipqcCustomProduct: "தனிப்பயன் தயாரிப்பு",
    ipqcProductMaster: "தயாரிப்பு மாஸ்டர் விவரங்கள்",
    ipqcProductionDetails: "உற்பத்தி விவரங்கள்",
    ipqcBatchLotNo: "பேட்ச் / லாட் எண்",
    ipqcShift: "ஷிப்ட்",
    ipqcActualWeight: "உண்மையான எடை (g)",
    ipqcSampleQty: "மாதிரி எண்ணிக்கை",
    ipqcOperatorName: "ஆபரேட்டர் / ஆய்வாளர்",
    ipqcVisualDefects: "காட்சி மோல்டிங் குறைபாடுகள்",
    ipqcMarkAllOk: "அனைத்தையும் OK செய்",
    ipqcAffectedPcs: "பாதிக்கப்பட்ட எண்ணிக்கை",
    ipqcDefectSummary: "குறைபாடு சுருக்கம்",
    ipqcInspectedPcs: "ஆய்வு செய்தவை",
    ipqcRejectedPcs: "நிராகரித்தவை",
    ipqcAcceptedPcs: "ஏற்றவை",
    ipqcRejectionPct: "நிராகரிப்பு %",
    ipqcDimensions: "முக்கிய அளவீடுகள் (Dimensions)",
    ipqcFitmentChecks: "பொருத்தம் / கேஜ் ஆய்வு",
    ipqcPhotoCompare: "மாஸ்டர் vs நேரடி புகைப்படம்",
    ipqcRemarksSection: "குறிப்புகள் & திருத்த நடவடிக்கை",
    ipqcDispositionTitle: "முடிவு & கையொப்பம்",
    ipqcAcceptedBtn: "ஏற்கப்பட்டது / உற்பத்தியைத் தொடரவும்",
    ipqcHoldBtn: "நிறுத்திவை (Hold)",
    ipqcRejectedBtn: "நிராகரிக்கப்பட்டது (Rejected)",
    ipqcCheckedBySig: "ஆய்வாளர் கையொப்பம்",
    ipqcSubmitReport: "IPQC அறிக்கையைச் சமர்ப்பி",
    ipqcReportNoLabel: "அறிக்கை எண்",
    ipqcErrBatchRequired:
      "சமர்ப்பிக்கும் முன் பேட்ச் / லாட் எண்ணை உள்ளிடவும்.",
    ipqcErrDispositionRequired:
      "ஒரு முடிவைத் தேர்ந்தெடுக்கவும் (Accepted, Hold, அல்லது Rejected).",
  },
};

export function getWorkerStrings(lang: WorkerLang): WorkerStrings {
  return DICTIONARY[lang];
}
