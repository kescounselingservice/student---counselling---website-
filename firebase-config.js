// firebase-config.js
import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

export const firebaseConfig = {
  apiKey: "AIzaSyAvlP2UXDZbStQcISpsTXFtUrDPTG8yRl0",
  authDomain: "student-counselling-c6395.firebaseapp.com",
  projectId: "student-counselling-c6395",
  storageBucket: "student-counselling-c6395.appspot.com",
  messagingSenderId: "959304254300",
  appId: "1:959304254300:web:e4161f9857aa39b8da7799"
};

const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

/**
 * STRICT ALLOWLIST: Only these two KES Shroff College counsellors are permitted.
 * Public sign-up for counsellors is completely disabled.
 * Create these two accounts once in Firebase Console -> Authentication -> Users
 * using your assigned passcodes (+917021198239akayda and +918169583603akayda).
 */
export const AUTHORISED_COUNSELLORS = Object.freeze({
  "KINNARI MAM": {
    id: "KINNARI MAM",
    displayName: "Kinnari Mehta Ma’am",
    shortLabel: "Kinnari Ma'am (Kinnari Mehta)",
    authEmail: "kinnari.mehta@kesmindspace.internal",
    role: "counsellor"
  },
  "VAINAVI MAM": {
    id: "VAINAVI MAM",
    displayName: "Vainavi Kumta Ma’am",
    shortLabel: "Vainavi Ma'am (Vainavi Kumta)",
    authEmail: "vainavi.kumta@kesmindspace.internal",
    role: "counsellor"
  }
});

// Helper to normalise quick-access or manual username entry
export function resolveCounsellorAccount(rawInput) {
  if (!rawInput) return null;
  const cleaned = rawInput.trim().toUpperCase();
  if (AUTHORISED_COUNSELLORS[cleaned]) return AUTHORISED_COUNSELLORS[cleaned];
  if (cleaned === "KINNARI.MEHTA" || cleaned === "KINNARI MEHTA") {
    return AUTHORISED_COUNSELLORS["KINNARI MAM"];
  }
  if (cleaned === "VAINAVI.KUMTA" || cleaned === "VAINAVI.KHUMTA" || cleaned === "VAINAVI KUMTA") {
    return AUTHORISED_COUNSELLORS["VAINAVI MAM"];
  }
  return null;
}
