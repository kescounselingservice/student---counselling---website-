import { initializeApp, getApps, getApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

export const firebaseConfig = {
  apiKey: "AIzaSyAvlP2UXDZbStQcISpsTXFtUrDPTG8yRl0",
  authDomain: "student-counselling-c6395.firebaseapp.com",
  projectId: "student-counselling-c6395",
  storageBucket: "student-counselling-c6395.firebasestorage.app",
  messagingSenderId: "959304254300",
  appId: "1:959304254300:web:e4161f9857aa39b8da7799",
  measurementId: "G-NYPXX2PXC9"
};

export const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

// Strictly two authorised counsellors using their official KES login IDs.
// Passwords are verified solely by Firebase Authentication; never stored in frontend code.
export const AUTHORISED_COUNSELLORS = Object.freeze({
  VAINAVI_MAM: {
    id: "VAINAVI MAM",
    counsellorId: "vainavi@kes.edu.in",
    authEmail: "vainavi@kes.edu.in",
    displayName: "Vainavi Kumta Ma’am",
    shortLabel: "Vainavi Ma'am (Vainavi Kumta)",
    aliases: [
      "VAINAVI@KES.EDU.IN",
      "VAINAVI MAM",
      "VAINAVI KUMTA",
      "VAINAVI.KUMTA",
      "VAINAVI.KHUMTA"
    ],
    role: "counsellor"
  },
  KINNARI_MAM: {
    id: "KINNARI MAM",
    counsellorId: "kinnari@kes.edu.in",
    authEmail: "kinnari@kes.edu.in",
    displayName: "Kinnari Mehta Ma’am",
    shortLabel: "Kinnari Ma'am (Kinnari Mehta)",
    aliases: [
      "KINNARI@KES.EDU.IN",
      "KINNARI MAM",
      "KINNARI MEHTA",
      "KINNARI.MEHTA"
    ],
    role: "counsellor"
  }
});

export function resolveCounsellorAccount(rawInput) {
  if (!rawInput || typeof rawInput !== "string") return null;
  const cleaned = rawInput.trim().toUpperCase();
  if (!cleaned) return null;

  for (const entry of Object.values(AUTHORISED_COUNSELLORS)) {
    if (entry.aliases.includes(cleaned)) {
      return entry;
    }
  }
  return null;
}

export function resolveCounsellorByEmail(email) {
  if (!email || typeof email !== "string") return null;
  const cleaned = email.trim().toLowerCase();
  for (const entry of Object.values(AUTHORISED_COUNSELLORS)) {
    if (entry.authEmail.toLowerCase() === cleaned) {
      return entry;
    }
  }
  return null;
}

export function resolveVerifiedRole({ email, firestoreRole, firestoreName }) {
  const matchedCounsellor = resolveCounsellorByEmail(email);
  if (matchedCounsellor) {
    return {
      role: "counsellor",
      name: matchedCounsellor.displayName,
      counsellorId: matchedCounsellor.id,
      counsellorEmail: matchedCounsellor.counsellorId
    };
  }

  return {
    role: firestoreRole === "counsellor" ? "student" : (firestoreRole || "student"),
    name: firestoreName || (email ? email.split("@")[0] : "Student"),
    counsellorId: null,
    counsellorEmail: null
  };
}
