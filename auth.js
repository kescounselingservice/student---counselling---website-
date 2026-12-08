import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  sendPasswordResetEmail,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";

import {
  doc,
  getDoc,
  setDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

import {
  auth,
  db,
  AUTHORISED_COUNSELLORS,
  resolveCounsellorAccount,
  resolveCounsellorByEmail,
  resolveVerifiedRole
} from "./firebase-config.js";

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
  document.body.classList.add("ms-modal-open");
}

export function closeAuthModal() {
  if (!backdrop) return;
  backdrop.classList.remove("is-open");
  document.body.classList.remove("ms-modal-open");
  clearAlert();
}

window.openAuthModal = openAuthModal;
window.closeAuthModal = closeAuthModal;

function isBookingPage() {
  return window.location.pathname.toLowerCase().endsWith("/book.html") ||
    window.location.pathname.toLowerCase() === "book.html";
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

  document.querySelectorAll(".ms-toggle-pass").forEach((toggle) => {
    toggle.addEventListener("click", () => {
      const target = document.getElementById(toggle.dataset.target);
      if (!target) return;
      const isHidden = target.type === "password";
      target.type = isHidden ? "text" : "password";
      toggle.textContent = isHidden ? "Hide" : "Show";
    });
  });

  // Quick-access buttons fill the official counsellor ID only — never bypass authentication
  quickAccessBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const selected = resolveCounsellorAccount(btn.dataset.staffId);
      if (staffUsernameInput && selected) {
        staffUsernameInput.value = selected.counsellorId;
      }
      quickAccessBtns.forEach((b) => b.classList.remove("is-selected"));
      btn.classList.add("is-selected");
      clearAlert();
      staffPasscodeInput?.focus();
    });
  });
}

document.addEventListener("click", (e) => {
  const trigger = e.target.closest("[data-open-auth]");
  if (!trigger) return;
  e.preventDefault();
  openAuthModal(trigger.dataset.openAuth || "student-login");
});

async function ensureStudentProfile(user, explicitName = "") {
  const userRef = doc(db, "users", user.uid);
  const snap = await getDoc(userRef);
  const resolvedName = explicitName || user.displayName || (user.email ? user.email.split("@")[0] : "Student");

  if (!snap.exists()) {
    await setDoc(userRef, {
      uid: user.uid,
      name: resolvedName,
      email: (user.email || "").toLowerCase(),
      course: "FYJC Arts",
      college: "KES Shroff College",
      role: "student",
      privacyConsent: true,
      createdAt: serverTimestamp()
    });
    return { name: resolvedName, course: "FYJC Arts", college: "KES Shroff College" };
  }

  return snap.data();
}

// 1. Student Login
studentLoginForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  clearAlert();

  const email = document.getElementById("stuLoginEmail").value.trim().toLowerCase();
  const password = document.getElementById("stuLoginPass").value;

  if (!email || !password) {
    return showAlert("Please enter both your email and password.");
  }

  if (Boolean(resolveCounsellorByEmail(email))) {
    return showAlert("Counsellor accounts must sign in through the Counsellor Login tab.");
  }

  const submitBtn = studentLoginForm.querySelector("button[type='submit']");
  submitBtn.disabled = true;

  try {
    const cred = await signInWithEmailAndPassword(auth, email, password);
    await ensureStudentProfile(cred.user);
    showAlert("Signed in! You can now continue.", "success");
    if (isBookingPage()) {
      setTimeout(() => {
        closeAuthModal();
      }, 350);
    } else {
      setTimeout(() => {
        window.location.href = "dashboard.html?role=student";
      }, 500);
    }
  } catch (err) {
    showAlert(mapFirebaseError(err.code));
  } finally {
    submitBtn.disabled = false;
  }
});

// 2. Student Sign Up
studentSignupForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  clearAlert();

  const fullName = document.getElementById("stuSignupName").value.trim();
  const email = document.getElementById("stuSignupEmail").value.trim().toLowerCase();
  const password = document.getElementById("stuSignupPass").value;

  if (!fullName || !email || password.length < 6) {
    return showAlert("Please enter your full name, email, and a password of at least 6 characters.");
  }

  if (Boolean(resolveCounsellorByEmail(email))) {
    return showAlert("Public counsellor sign-up is disabled. That ID is reserved for staff.");
  }

  const submitBtn = studentSignupForm.querySelector("button[type='submit']");
  submitBtn.disabled = true;

  try {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    await updateProfile(cred.user, { displayName: fullName });
    await ensureStudentProfile(cred.user, fullName);
    showAlert("Student account created! You can now book a session.", "success");
    if (isBookingPage()) {
      setTimeout(() => {
        closeAuthModal();
      }, 400);
    } else {
      setTimeout(() => {
        window.location.href = "dashboard.html?role=student";
      }, 600);
    }
  } catch (err) {
    showAlert(mapFirebaseError(err.code));
  } finally {
    submitBtn.disabled = false;
  }
});

// 3. Student Password Reset
forgotPassBtn?.addEventListener("click", async () => {
  clearAlert();
  const email = document.getElementById("stuLoginEmail").value.trim().toLowerCase();
  if (!email) {
    return showAlert("Enter your registered student email first, then click Forgot password.");
  }
  if (Boolean(resolveCounsellorByEmail(email))) {
    return showAlert("Staff passcodes are managed by the KES MindSpace administrator.");
  }
  try {
    await sendPasswordResetEmail(auth, email);
    showAlert("Password reset link sent to your email address.", "success");
  } catch (err) {
    showAlert(mapFirebaseError(err.code));
  }
});

// 4. Restricted Counsellor Login (vainavi@kes.edu.in & kinnari@kes.edu.in only)
counsellorLoginForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  clearAlert();

  const rawId = staffUsernameInput?.value || "";
  const passcode = staffPasscodeInput?.value || "";

  const matchedCounsellor = resolveCounsellorAccount(rawId);
  if (!matchedCounsellor) {
    return showAlert("Access Denied: Invalid or unauthorised Counsellor ID.");
  }

  if (!passcode) {
    return showAlert("Please enter your administrator-assigned staff passcode.");
  }

  const submitBtn = counsellorLoginForm.querySelector("button[type='submit']");
  submitBtn.disabled = true;

  try {
    const cred = await signInWithEmailAndPassword(auth, matchedCounsellor.authEmail, passcode);

    if ((cred.user.email || "").toLowerCase() !== matchedCounsellor.authEmail.toLowerCase()) {
      await signOut(auth);
      return showAlert("Account mismatch detected. Access denied.");
    }

    const staffSnap = await getDoc(doc(db, "counsellors", cred.user.uid));
    if (
      !staffSnap.exists() ||
      staffSnap.data().role !== "counsellor" ||
      staffSnap.data().active !== true
    ) {
      await signOut(auth);
      return showAlert("Counsellor account is not active in Firestore (/counsellors/{uid}).");
    }

    showAlert(`Welcome, ${matchedCounsellor.displayName}. Opening your Counsellor Workspace...`, "success");
    setTimeout(() => {
      window.location.href = `dashboard.html?role=counsellor&staff=${encodeURIComponent(matchedCounsellor.id)}`;
    }, 550);
  } catch (err) {
    showAlert("Invalid Counsellor ID or passcode.");
  } finally {
    submitBtn.disabled = false;
  }
});

export async function logoutUser() {
  try {
    localStorage.removeItem("kes_currentUser");
  } catch {}
  await signOut(auth);
  window.location.href = "index.html";
}

onAuthStateChanged(auth, async (user) => {
  const isDashboard = window.location.pathname.endsWith("dashboard.html");

  if (!user) {
    window.KES_MINDSPACE_USER = null;
    document.dispatchEvent(new CustomEvent("mindspace:auth-ready", { detail: null }));
    return;
  }

  const matchedByEmail = resolveCounsellorByEmail(user.email);
  let firestoreRole = "student";
  let firestoreName = user.displayName || (user.email ? user.email.split("@")[0] : "Student");
  let profileData = {};

  const counsellorSnap = await getDoc(doc(db, "counsellors", user.uid));
  const isVerifiedCounsellor =
    Boolean(matchedByEmail) &&
    counsellorSnap.exists() &&
    counsellorSnap.data().role === "counsellor" &&
    counsellorSnap.data().active === true;

  if (isVerifiedCounsellor) {
    firestoreRole = "counsellor";
    firestoreName = matchedByEmail.displayName;
    profileData = counsellorSnap.data();
  } else {
    profileData = await ensureStudentProfile(user);
    firestoreRole = "student";
    firestoreName = profileData.name || firestoreName;
  }

  const verified = resolveVerifiedRole({
    email: user.email,
    firestoreRole,
    firestoreName
  });

  if (isDashboard) {
    const params = new URLSearchParams(window.location.search);
    const requestedRole = params.get("role");

    if (verified.role === "student" && requestedRole === "counsellor") {
      window.location.replace("dashboard.html?role=student");
      return;
    }

    if (verified.role === "counsellor" && requestedRole === "counsellor") {
      const requestedStaff = (params.get("staff") || "").toUpperCase();
      if (requestedStaff && requestedStaff !== verified.counsellorId) {
        window.location.replace(
          `dashboard.html?role=counsellor&staff=${encodeURIComponent(verified.counsellorId)}`
        );
        return;
      }
    }
  }

  const sessionPayload = {
    uid: user.uid,
    email: user.email,
    role: verified.role,
    displayName: verified.name,
    counsellorId: verified.counsellorId || null,
    counsellorEmail: verified.counsellorEmail || null,
    course: profileData.course || "FYJC Arts",
    college: profileData.college || "KES Shroff College"
  };

  window.KES_MINDSPACE_USER = sessionPayload;
  document.dispatchEvent(new CustomEvent("mindspace:auth-ready", { detail: sessionPayload }));
});

function mapFirebaseError(code) {
  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "Incorrect email or password. Please check your details and try again.";
    case "auth/email-already-in-use":
      return "This email is already registered. Please sign in under Student Login.";
    case "auth/weak-password":
      return "Password must be at least 6 characters.";
    case "auth/invalid-email":
      return "Please enter a valid email address.";
    case "auth/too-many-requests":
      return "Too many attempts. Please wait a short while and try again.";
    default:
      return "Authentication failed. Please try again.";
  }
}

document.getElementById("logoutBtn")?.addEventListener("click", (e) => {
  e.preventDefault();
  logoutUser();
});
