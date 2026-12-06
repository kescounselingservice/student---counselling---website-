// auth.js — Complete Dual Authentication & Role Guard for KES MindSpace
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  sendPasswordResetEmail,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

import {
  doc,
  getDoc,
  setDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

import {
  auth,
  db,
  AUTHORISED_COUNSELLORS,
  resolveCounsellorAccount
} from "./firebase-config.js";

// DOM Elements
const backdrop = document.getElementById("msAuthBackdrop");
const closeBtn = document.getElementById("msCloseAuthBtn");
const alertBox = document.getElementById("msAuthAlert");
const tabButtons = document.querySelectorAll(".ms-tab-btn");
const panels = document.querySelectorAll(".ms-auth-panel");

const studentLoginForm = document.getElementById("msStudentLoginForm");
const studentSignupForm = document.getElementById("msStudentSignupForm");
const counsellorLoginForm = document.getElementById("msCounsellorLoginForm");
const forgotPassBtn = document.getElementById("msForgotPassBtn");

const staffUsernameInput = document.getElementById("staffUsername");
const staffPasscodeInput = document.getElementById("staffPasscode");
const quickAccessBtns = document.querySelectorAll(".ms-quick-btn");

// --- UI Helpers ---
function showAlert(message, type = "error") {
  if (!alertBox) return;
  alertBox.textContent = message;
  alertBox.className = `ms-alert is-${type}`;
}

function clearAlert() {
  if (!alertBox) return;
  alertBox.textContent = "";
  alertBox.className = "ms-alert";
}

export function openAuthModal(defaultTab = "counsellor-login") {
  if (!backdrop) return;
  switchTab(defaultTab);
  clearAlert();
  backdrop.classList.add("is-open");
}

export function closeAuthModal() {
  if (!backdrop) return;
  backdrop.classList.remove("is-open");
  clearAlert();
}

function switchTab(tabName) {
  clearAlert();
  tabButtons.forEach((btn) => {
    const active = btn.dataset.tab === tabName;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-selected", String(active));
  });
  panels.forEach((panel) => {
    panel.classList.toggle("is-active", panel.dataset.panel === tabName);
  });
}

// --- Modal Event Wiring ---
if (backdrop) {
  tabButtons.forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  closeBtn?.addEventListener("click", closeAuthModal);

  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) closeAuthModal();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && backdrop.classList.contains("is-open")) {
      closeAuthModal();
    }
  });

  // Show/Hide password toggles
  document.querySelectorAll(".ms-toggle-pass").forEach((toggle) => {
    toggle.addEventListener("click", () => {
      const target = document.getElementById(toggle.dataset.target);
      if (!target) return;
      const isHidden = target.type === "password";
      target.type = isHidden ? "text" : "password";
      toggle.textContent = isHidden ? "Hide" : "Show";
    });
  });

  // Quick-access buttons ONLY fill username — never bypass password authentication
  quickAccessBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const staffId = btn.dataset.staffId;
      staffUsernameInput.value = staffId;
      quickAccessBtns.forEach((b) => b.classList.remove("is-selected"));
      btn.classList.add("is-selected");
      clearAlert();
      staffPasscodeInput.focus();
    });
  });
}

// Bind any existing navbar/CTA buttons with [data-open-auth]
document.querySelectorAll("[data-open-auth]").forEach((trigger) => {
  trigger.addEventListener("click", (e) => {
    e.preventDefault();
    openAuthModal(trigger.dataset.openAuth || "student-login");
  });
});

// --- 1. Student Login ---
studentLoginForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  clearAlert();

  const email = document.getElementById("stuLoginEmail").value.trim().toLowerCase();
  const password = document.getElementById("stuLoginPass").value;

  if (!email || !password) {
    return showAlert("Please enter both your email and password.");
  }

  // Prevent counsellor internal emails from logging in via student tab
  if (email.endsWith("@kesmindspace.internal")) {
    return showAlert("Staff accounts must sign in through the Counsellor Login tab.");
  }

  const submitBtn = studentLoginForm.querySelector("button[type='submit']");
  submitBtn.disabled = true;

  try {
    const cred = await signInWithEmailAndPassword(auth, email, password);
    await ensureStudentProfile(cred.user);
    showAlert("Welcome back! Redirecting to your Student Dashboard...", "success");
    setTimeout(() => {
      window.location.href = "dashboard.html?role=student";
    }, 650);
  } catch (err) {
    showAlert(mapFirebaseError(err.code));
  } finally {
    submitBtn.disabled = false;
  }
});

// --- 2. Student Sign Up ---
studentSignupForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  clearAlert();

  const fullName = document.getElementById("stuSignupName").value.trim();
  const email = document.getElementById("stuSignupEmail").value.trim().toLowerCase();
  const password = document.getElementById("stuSignupPass").value;

  if (!fullName || !email || password.length < 6) {
    return showAlert("Please enter your full name, valid email, and a password of at least 6 characters.");
  }

  if (email.endsWith("@kesmindspace.internal")) {
    return showAlert("Reserved staff domain cannot be used for student registration.");
  }

  const submitBtn = studentSignupForm.querySelector("button[type='submit']");
  submitBtn.disabled = true;

  try {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    await updateProfile(cred.user, { displayName: fullName });

    // Role is strictly locked to 'student' — Firestore rules reject any client attempt to set 'counsellor'
    await setDoc(doc(db, "users", cred.user.uid), {
      uid: cred.user.uid,
      name: fullName,
      email: email,
      role: "student",
      createdAt: serverTimestamp()
    });

    showAlert("Account created! Opening your Student Dashboard...", "success");
    setTimeout(() => {
      window.location.href = "dashboard.html?role=student";
    }, 700);
  } catch (err) {
    showAlert(mapFirebaseError(err.code));
  } finally {
    submitBtn.disabled = false;
  }
});

// --- 3. Student Password Reset ---
forgotPassBtn?.addEventListener("click", async () => {
  clearAlert();
  const email = document.getElementById("stuLoginEmail").value.trim().toLowerCase();
  if (!email) {
    return showAlert("Enter your registered student email address first, then click Forgot password.");
  }
  if (email.endsWith("@kesmindspace.internal")) {
    return showAlert("Staff passcodes are managed by the KES MindSpace administrator.");
  }
  try {
    await sendPasswordResetEmail(auth, email);
    showAlert("Password reset link sent to your email inbox.", "success");
  } catch (err) {
    showAlert(mapFirebaseError(err.code));
  }
});

// --- 4. Restricted Counsellor Login (ONLY Vainavi Ma'am & Kinnari Ma'am) ---
counsellorLoginForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  clearAlert();

  const rawUsername = staffUsernameInput.value;
  const passcode = staffPasscodeInput.value;

  const matchedCounsellor = resolveCounsellorAccount(rawUsername);
  if (!matchedCounsellor) {
    return showAlert("Access Denied: Unauthorised Staff Username / ID.");
  }

  if (!passcode) {
    return showAlert("Please enter your administrator-assigned staff passcode.");
  }

  const submitBtn = counsellorLoginForm.querySelector("button[type='submit']");
  submitBtn.disabled = true;

  try {
    const cred = await signInWithEmailAndPassword(auth, matchedCounsellor.authEmail, passcode);

    // Server-verified Firestore role & allowlist check (never trust frontend state alone)
    const staffRef = doc(db, "counsellors", cred.user.uid);
    const staffSnap = await getDoc(staffRef);

    if (!staffSnap.exists() || staffSnap.data().role !== "counsellor" || staffSnap.data().active !== true) {
      await signOut(auth);
      return showAlert("Security Verification Failed: Counsellor profile not provisioned in Firestore.");
    }

    showAlert(`Verified: Welcome, ${matchedCounsellor.displayName}. Loading Staff Workspace...`, "success");
    setTimeout(() => {
      window.location.href = `dashboard.html?role=counsellor&staff=${encodeURIComponent(matchedCounsellor.id)}`;
    }, 650);
  } catch (err) {
    showAlert("Invalid Staff Passcode or unprovisioned administrator account.");
  } finally {
    submitBtn.disabled = false;
  }
});

// --- Route Protection & Global Auth State Listener ---
async function ensureStudentProfile(user) {
  const userRef = doc(db, "users", user.uid);
  const snap = await getDoc(userRef);
  if (!snap.exists()) {
    await setDoc(userRef, {
      uid: user.uid,
      name: user.displayName || "KES Student",
      email: user.email,
      role: "student",
      createdAt: serverTimestamp()
    });
  }
}

export async function logoutUser() {
  await signOut(auth);
  window.location.href = "index.html";
}

// Protect dashboard.html against unauthorised or cross-role access
onAuthStateChanged(auth, async (user) => {
  const isDashboard = window.location.pathname.endsWith("dashboard.html");

  if (!user) {
    if (isDashboard) {
      window.location.replace("index.html");
    }
    return;
  }

  // Verify true server-side role from Firestore
  const counsellorSnap = await getDoc(doc(db, "counsellors", user.uid));
  const isVerifiedCounsellor =
    counsellorSnap.exists() &&
    counsellorSnap.data().role === "counsellor" &&
    counsellorSnap.data().active === true &&
    Object.values(AUTHORISED_COUNSELLORS).some((c) => c.authEmail === user.email);

  const currentRole = isVerifiedCounsellor ? "counsellor" : "student";

  // Expose verified session globally so existing bookings, calendars, and polls keep working
  window.KES_MINDSPACE_USER = {
    uid: user.uid,
    email: user.email,
    role: currentRole,
    displayName: isVerifiedCounsellor
      ? counsellorSnap.data().displayName
      : (user.displayName || "KES Student"),
    counsellorId: isVerifiedCounsellor ? counsellorSnap.data().staffId : null
  };

  document.dispatchEvent(new CustomEvent("mindspace:auth-ready", { detail: window.KES_MINDSPACE_USER }));

  if (isDashboard) {
    const params = new URLSearchParams(window.location.search);
    const requestedRole = params.get("role");

    // Block students from accessing counsellor dashboard views
    if (currentRole === "student" && requestedRole === "counsellor") {
      window.location.replace("dashboard.html?role=student");
    }
  }
});

function mapFirebaseError(code) {
  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "Incorrect email or password. Please check your credentials and try again.";
    case "auth/email-already-in-use":
      return "An account with this email already exists. Please use Student Login.";
    case "auth/weak-password":
      return "Password must be at least 6 characters long.";
    case "auth/invalid-email":
      return "Please enter a valid email address.";
    case "auth/too-many-requests":
      return "Too many failed attempts. Please wait a moment and try again.";
    default:
      return "Authentication failed. Please verify your details and try again.";
  }
}

// Attach global logout handler to any #logoutBtn in dashboard.html or index.html
document.getElementById("logoutBtn")?.addEventListener("click", (e) => {
  e.preventDefault();
  logoutUser();
});
