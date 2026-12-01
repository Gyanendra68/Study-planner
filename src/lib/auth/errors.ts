import type { LanguageCode } from "@/types/study";

const ERROR_MESSAGES: Record<string, { en: string; hi: string }> = {
  "auth/email-already-in-use": {
    en: "An account with this email already exists. Try signing in instead.",
    hi: "इस ईमेल से पहले से एक खाता मौजूद है। कृपया साइन इन करें।",
  },
  "auth/invalid-credential": {
    en: "Incorrect email or password. Please check and try again.",
    hi: "गलत ईमेल या पासवर्ड। कृपया जांच कर पुनः प्रयास करें।",
  },
  "auth/user-not-found": {
    en: "No account found with this email address.",
    hi: "इस ईमेल पते से कोई खाता नहीं मिला।",
  },
  "auth/wrong-password": {
    en: "Incorrect password. Please try again or reset your password.",
    hi: "गलत पासवर्ड। कृपया पुनः प्रयास करें या पासवर्ड रीसेट करें।",
  },
  "auth/weak-password": {
    en: "Password is too weak. Please use at least 8 characters.",
    hi: "पासवर्ड बहुत कमज़ोर है। कृपया कम से कम 8 अक्षर उपयोग करें।",
  },
  "auth/too-many-requests": {
    en: "Too many attempts. Please wait a moment and try again.",
    hi: "बहुत अधिक प्रयास। कृपया कुछ देर प्रतीक्षा करें और पुनः प्रयास करें।",
  },
  "auth/network-request-failed": {
    en: "Network error while contacting authentication service. Check your connection.",
    hi: "नेटवर्क त्रुटि। कृपया अपना इंटरनेट कनेक्शन जांचें।",
  },
};

export function formatFirebaseAuthError(error: unknown, language: LanguageCode): string {
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? String((error as { code: unknown }).code)
      : "";

  const mapped = ERROR_MESSAGES[code];
  if (mapped) {
    return mapped[language];
  }

  return language === "hi"
    ? "प्रमाणीकरण विफल रहा। कृपया पुनः प्रयास करें।"
    : "Authentication failed. Please check your details and try again.";
}
