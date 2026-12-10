import {
  collection,
  addDoc,
  query,
  where,
  onSnapshot,
  updateDoc,
  deleteDoc,
  doc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";
import { db } from "./firebase-config.js";

const BREATHING_PATTERNS = {
  box: {
    name: "Box Breathing (4-4-4-4)",
    desc: "Steady four-part rhythm to settle busy thoughts before study or a session.",
    phases: [
      { label: "Breathe In", seconds: 4, scale: 1.32 },
      { label: "Hold Gently", seconds: 4, scale: 1.32 },
      { label: "Breathe Out", seconds: 4, scale: 0.88 },
      { label: "Rest", seconds: 4, scale: 0.88 }
    ]
  },
  calm478: {
    name: "4-7-8 Wind-Down",
    desc: "Longer exhale designed for evening calm and unwinding.",
    phases: [
      { label: "Breathe In", seconds: 4, scale: 1.3 },
      { label: "Hold Softly", seconds: 7, scale: 1.3 },
      { label: "Slow Exhale", seconds: 8, scale: 0.85 }
    ]
  },
  meditation: {
    name: "Mindful Body & Breath",
    desc: "Gentle grounded awareness—notice your shoulders, jaw, and natural breathing.",
    phases: [
      { label: "Soft Inhale", seconds: 5, scale: 1.24 },
      { label: "Gentle Release", seconds: 5, scale: 0.92 }
    ]
  }
};

const YOGA_SLEEP_ROUTINES = [
  {
    id: "desk-neck-stretch",
    category: "Yoga & Stretching",
    title: "Neck, Shoulder & Back Unwind",
    durationMin: 5,
    steps: [
      "Sit tall in your chair with feet flat on the floor and drop your shoulders away from your ears.",
      "Slowly tilt your right ear toward your right shoulder for 30 seconds; switch sides.",
      "Interlace fingers, press palms forward gently, and round your upper back for 30 seconds.",
      "Finish with two slow shoulder rolls backward and a deep breath."
    ]
  },
  {
    id: "gentle-sun-reset",
    category: "Yoga & Stretching",
    title: "Beginner Morning / Study Break Flow",
    durationMin: 7,
    steps: [
      "Stand tall in Mountain Pose (Tadasana) and take 3 steady breaths.",
      "Sweep arms overhead on an inhale; soften knees and fold forward gently on an exhale.",
      "Step back into a gentle low lunge or Cat-Cow stretch on hands and knees for 1 minute.",
      "Return to standing and notice how your posture and energy feel."
    ]
  },
  {
    id: "sleep-body-scan",
    category: "Sleep & Relaxation",
    title: "Bedtime Body-Scan Relaxation",
    durationMin: 8,
    steps: [
      "Lie down comfortably in a dimly lit room and let your eyelids rest softly.",
      "Relax your forehead, jaw, and tongue—let them feel heavy.",
      "Move attention down through your arms, chest, hips, calves, and toes, releasing tension on each exhale.",
      "Allow thoughts to drift past like clouds without trying to solve them tonight."
    ]
  }
];

let activeSession = null;
let activities = [];
let unsubActivities = null;

// --- Stage 1: 30-Second Camera Mirror (Zero Recording / Zero Storage) ---
let cameraStream = null;
let cameraCountdownTimer = null;
let cameraSecondsLeft = 30;

function stopCameraMirror() {
  if (cameraCountdownTimer) {
    clearInterval(cameraCountdownTimer);
    cameraCountdownTimer = null;
  }
  if (cameraStream) {
    cameraStream.getTracks().forEach((track) => track.stop());
    cameraStream = null;
  }
  const videoEl = document.getElementById("camMirrorVideo");
  if (videoEl) {
    videoEl.srcObject = null;
  }
  const panel = document.getElementById("camMirrorPanel");
  const startBtn = document.getElementById("startCamCheckinBtn");
  const statusEl = document.getElementById("camMirrorStatus");
  if (panel) panel.style.display = "none";
  if (startBtn) startBtn.disabled = false;
  if (statusEl) statusEl.textContent = "";
}

async function startCameraMirror() {
  const statusEl = document.getElementById("camMirrorStatus");
  const panel = document.getElementById("camMirrorPanel");
  const timerEl = document.getElementById("camCountdownText");
  const videoEl = document.getElementById("camMirrorVideo");
  const startBtn = document.getElementById("startCamCheckinBtn");

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    if (statusEl) {
      statusEl.textContent =
        "Camera preview is unavailable in this browser. You can complete your check-in below without using the camera.";
    }
    return;
  }

  stopCameraMirror();
  if (startBtn) startBtn.disabled = true;

  try {
    // Request front camera live stream only; never recorded or captured as an image/frame.
    cameraStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user" },
      audio: false
    });

    if (videoEl) {
      videoEl.srcObject = cameraStream;
      await videoEl.play().catch(() => {});
    }

    cameraSecondsLeft = 30;
    if (panel) panel.style.display = "block";
    if (timerEl) timerEl.textContent = "00:30";
    if (statusEl) {
      statusEl.textContent =
        "Live mirror active for 30s — nothing is recorded, saved, or uploaded. Choose your mood below anytime.";
    }

    cameraCountdownTimer = setInterval(() => {
      cameraSecondsLeft -= 1;
      if (timerEl) {
        const mm = String(Math.floor(cameraSecondsLeft / 60)).padStart(2, "0");
        const ss = String(cameraSecondsLeft % 60).padStart(2, "0");
        timerEl.textContent = `${mm}:${ss}`;
      }
      if (cameraSecondsLeft <= 0) {
        stopCameraMirror();
        if (statusEl) {
          statusEl.textContent =
            "30-second reflection complete and camera stopped. Select your mood and save your check-in below.";
        }
      }
    }, 1000);
  } catch (err) {
    stopCameraMirror();
    if (statusEl) {
      statusEl.textContent =
        "Camera was not started. No worries—you can complete your full mood check-in without the camera.";
    }
  }
}

document.getElementById("startCamCheckinBtn")?.addEventListener("click", startCameraMirror);
document.getElementById("cancelCamCheckinBtn")?.addEventListener("click", () => {
  stopCameraMirror();
  const statusEl = document.getElementById("camMirrorStatus");
  if (statusEl) {
    statusEl.textContent = "Camera cancelled and turned off. Continue with your check-in below.";
  }
});
window.addEventListener("pagehide", stopCameraMirror);
document.addEventListener("visibilitychange", () => {
  if (document.hidden && cameraStream) {
    stopCameraMirror();
  }
});

// --- Stage 1 Enhancement: Withdraw / Toggle Sharing on Existing Mood Entries ---
async function toggleEntrySharing(entryId, shareWithCounsellor) {
  if (!activeSession || activeSession.role !== "student") return;
  try {
    await updateDoc(doc(db, "mood_entries", entryId), {
      shareWithCounsellor,
      shareNoteWithCounsellor: shareWithCounsellor ? undefined : false,
      studentName: shareWithCounsellor ? activeSession.displayName : "Private",
      updatedAt: serverTimestamp()
    });
  } catch (err) {
    console.warn("Could not update sharing preference:", err.message);
  }
}

function enhanceMoodHistoryWithConsentControls() {
  const historyList = document.getElementById("moodHistoryList");
  if (!historyList || !activeSession || activeSession.role !== "student") return;

  const observer = new MutationObserver(() => {
    const items = historyList.querySelectorAll(".mood-history-item");
    items.forEach((item) => {
      if (item.dataset.consentEnhanced === "1") return;
      const delBtn = item.querySelector("[data-del-mood]");
      const entryId = delBtn?.getAttribute("data-del-mood");
      if (!entryId) return;

      const isCurrentlyShared = item.innerHTML.includes("Shared with Counsellor");
      const btnRow = delBtn?.parentElement;
      if (btnRow) {
        const consentBtn = document.createElement("button");
        consentBtn.type = "button";
        consentBtn.className = "btn btn-soft btn-sm";
        consentBtn.textContent = isCurrentlyShared ? "Withdraw Sharing" : "Share with Counsellor";
        consentBtn.addEventListener("click", () => {
          toggleEntrySharing(entryId, !isCurrentlyShared);
        });
        btnRow.insertBefore(consentBtn, delBtn);
        item.dataset.consentEnhanced = "1";
      }
    });
  });

  observer.observe(historyList, { childList: true, subtree: true });
}

// --- Stage 2: Breathing & Meditation Timer ---
let breathTimerInterval = null;
let breathRemainingSec = 180;
let breathPhaseIndex = 0;
let breathPhaseSecLeft = 4;
let breathRunning = false;

function stopBreathingSession() {
  if (breathTimerInterval) {
    clearInterval(breathTimerInterval);
    breathTimerInterval = null;
  }
  breathRunning = false;
  const circle = document.getElementById("breathCircle");
  const startBtn = document.getElementById("breathStartBtn");
  if (circle) circle.style.transform = "scale(1)";
  if (startBtn) startBtn.textContent = "Start Session";
}

function formatClock(sec) {
  const safe = Math.max(0, sec);
  const m = String(Math.floor(safe / 60)).padStart(2, "0");
  const s = String(safe % 60).padStart(2, "0");
  return `${m}:${s}`;
}

function syncBreathingDisplay() {
  const patternKey = document.getElementById("breathPatternSelect")?.value || "box";
  const pattern = BREATHING_PATTERNS[patternKey] || BREATHING_PATTERNS.box;
  const phase = pattern.phases[breathPhaseIndex % pattern.phases.length];

  const descEl = document.getElementById("breathPatternDesc");
  const phaseEl = document.getElementById("breathPhaseLabel");
  const clockEl = document.getElementById("breathClockText");
  const circle = document.getElementById("breathCircle");

  if (descEl) descEl.textContent = pattern.desc;
  if (phaseEl) phaseEl.textContent = `${phase.label} (${breathPhaseSecLeft}s)`;
  if (clockEl) clockEl.textContent = formatClock(breathRemainingSec);
  if (circle) {
    circle.style.transform = breathRunning ? `scale(${phase.scale})` : "scale(1)";
  }
}

function resetBreathingFromSelect() {
  stopBreathingSession();
  const mins = Number(document.getElementById("breathDurationSelect")?.value || 3);
  const patternKey = document.getElementById("breathPatternSelect")?.value || "box";
  const pattern = BREATHING_PATTERNS[patternKey] || BREATHING_PATTERNS.box;

  breathRemainingSec = mins * 60;
  breathPhaseIndex = 0;
  breathPhaseSecLeft = pattern.phases[0].seconds;
  syncBreathingDisplay();
}

document.getElementById("breathPatternSelect")?.addEventListener("change", resetBreathingFromSelect);
document.getElementById("breathDurationSelect")?.addEventListener("change", resetBreathingFromSelect);

document.getElementById("breathStartBtn")?.addEventListener("click", () => {
  if (breathRunning) {
    stopBreathingSession();
    syncBreathingDisplay();
    return;
  }

  if (breathRemainingSec <= 0) {
    resetBreathingFromSelect();
  }

  breathRunning = true;
  const startBtn = document.getElementById("breathStartBtn");
  if (startBtn) startBtn.textContent = "Pause";
  syncBreathingDisplay();

  breathTimerInterval = setInterval(async () => {
    breathRemainingSec -= 1;
    breathPhaseSecLeft -= 1;

    const patternKey = document.getElementById("breathPatternSelect")?.value || "box";
    const pattern = BREATHING_PATTERNS[patternKey] || BREATHING_PATTERNS.box;

    if (breathPhaseSecLeft <= 0) {
      breathPhaseIndex = (breathPhaseIndex + 1) % pattern.phases.length;
      breathPhaseSecLeft = pattern.phases[breathPhaseIndex].seconds;
    }

    syncBreathingDisplay();

    if (breathRemainingSec <= 0) {
      const mins = Number(document.getElementById("breathDurationSelect")?.value || 3);
      stopBreathingSession();
      resetBreathingFromSelect();
      await logWellbeingActivity({
        category: "Breathing & Meditation",
        title: `${pattern.name}`,
        durationMin: mins
      });
    }
  }, 1000);
});

document.getElementById("breathCompleteNowBtn")?.addEventListener("click", async () => {
  const mins = Number(document.getElementById("breathDurationSelect")?.value || 3);
  const patternKey = document.getElementById("breathPatternSelect")?.value || "box";
  const pattern = BREATHING_PATTERNS[patternKey] || BREATHING_PATTERNS.box;
  stopBreathingSession();
  resetBreathingFromSelect();
  await logWellbeingActivity({
    category: "Breathing & Meditation",
    title: `${pattern.name}`,
    durationMin: mins
  });
});

// --- Stage 3: Relaxing Ambient Soundscape + Yoga, Stretching & Sleep Routines ---
let audioCtx = null;
let ambientGain = null;
let ambientNodes = [];
let activeSoundKey = null;

function stopAmbientSound() {
  ambientNodes.forEach((n) => {
    try {
      n.stop?.();
      n.disconnect?.();
    } catch {}
  });
  ambientNodes = [];
  activeSoundKey = null;
  document.querySelectorAll("[data-sound-preset]").forEach((btn) => {
    btn.classList.remove("is-selected");
  });
  const label = document.getElementById("activeSoundStatus");
  if (label) label.textContent = "Soundscape off — tap a gentle tone to listen.";
}

function startAmbientSound(presetKey) {
  stopAmbientSound();
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return;

  if (!audioCtx) {
    audioCtx = new AudioContextClass();
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }

  ambientGain = audioCtx.createGain();
  ambientGain.gain.value = 0.04;
  ambientGain.connect(audioCtx.destination);

  // Soft harmonic chords tailored to each preset
  const freqs =
    presetKey === "rain"
      ? [174.61, 220.0, 261.63]
      : presetKey === "focus"
      ? [196.0, 293.66, 392.0]
      : [146.83, 220.0, 293.66]; // sleep

  freqs.forEach((f) => {
    const osc = audioCtx.createOscillator();
    osc.type = "sine";
    osc.frequency.value = f;
    osc.connect(ambientGain);
    osc.start();
    ambientNodes.push(osc);
  });

  activeSoundKey = presetKey;
  document.querySelectorAll(`[data-sound-preset="${presetKey}"]`).forEach((btn) => {
    btn.classList.add("is-selected");
  });

  const names = {
    rain: "Soft Rain & Calm",
    focus: "Gentle Study Focus",
    sleep: "Deep Evening Wind-Down"
  };
  const label = document.getElementById("activeSoundStatus");
  if (label) label.textContent = `Playing soft ambient tone: ${names[presetKey] || presetKey}`;
}

function renderRoutinesList() {
  const container = document.getElementById("yogaSleepList");
  if (!container) return;
  container.innerHTML = "";

  YOGA_SLEEP_ROUTINES.forEach((r) => {
    const card = document.createElement("div");
    card.className = "mood-history-item";
    card.innerHTML = `
      <div class="mood-history-top">
        <div>
          <span class="badge badge-blue">${r.category}</span>
          <strong style="margin-left:6px;">${r.title}</strong>
          <span class="session-meta"> • ${r.durationMin} min</span>
        </div>
        <button type="button" class="btn btn-soft btn-sm" data-log-routine="${r.id}">Mark Completed</button>
      </div>
      <ol style="margin:8px 0 0 18px;font-size:0.82rem;color:var(--text-muted);line-height:1.5;">
        ${r.steps.map((s) => `<li>${s}</li>`).join("")}
      </ol>
    `;
    card.querySelector("[data-log-routine]")?.addEventListener("click", async () => {
      await logWellbeingActivity({
        category: r.category,
        title: r.title,
        durationMin: r.durationMin
      });
    });
    container.appendChild(card);
  });
}

// --- Stage 4: Progress Tracking, Activity Log & Personalised Recommendations ---
async function logWellbeingActivity({ category, title, durationMin }) {
  if (!activeSession || !activeSession.uid) return;
  const feedbackEl = document.getElementById("wellbeingActivityFeedback");
  try {
    await addDoc(collection(db, "wellbeing_activities"), {
      studentUid: activeSession.uid,
      category,
      title,
      durationMin: Number(durationMin) || 5,
      completedAt: serverTimestamp(),
      completedAtMs: Date.now()
    });
    if (feedbackEl) {
      feedbackEl.textContent = `Logged "${title}" (${durationMin} min) to your wellbeing progress!`;
      feedbackEl.className = "status-msg ok";
      setTimeout(() => {
        feedbackEl.className = "status-msg";
      }, 3500);
    }
  } catch (err) {
    console.warn("Activity log notice:", err.message);
  }
}

function renderProgressAndRecommendations() {
  const weeklyStatEl = document.getElementById("wbWeeklyMinutes");
  const monthlyStatEl = document.getElementById("wbMonthlySessions");
  const historyEl = document.getElementById("wbActivityHistory");
  const recListEl = document.getElementById("wbRecommendationsList");
  const barsEl = document.getElementById("wbCategoryBars");

  const now = Date.now();
  const weekAgo = now - 7 * 24 * 60 * 60 * 1000;
  const monthAgo = now - 30 * 24 * 60 * 60 * 1000;

  const weekActs = activities.filter((a) => (a.completedAtMs || 0) >= weekAgo);
  const monthActs = activities.filter((a) => (a.completedAtMs || 0) >= monthAgo);

  const weekMins = weekActs.reduce((sum, a) => sum + (Number(a.durationMin) || 0), 0);
  if (weeklyStatEl) weeklyStatEl.textContent = `${weekMins} min`;
  if (monthlyStatEl) monthlyStatEl.textContent = `${monthActs.length} done`;

  if (barsEl) {
    barsEl.innerHTML = "";
    const cats = ["Breathing & Meditation", "Yoga & Stretching", "Sleep & Relaxation"];
    const total = Math.max(1, monthActs.length);
    cats.forEach((cat) => {
      const cnt = monthActs.filter((a) => a.category === cat).length;
      const pct = Math.round((cnt / total) * 100);
      const row = document.createElement("div");
      row.className = "mood-bar-row";
      row.innerHTML = `
        <div class="mood-bar-label">${cat.split(" ")[0]}</div>
        <div class="mood-bar-track">
          <div class="mood-bar-fill" style="width:${pct}%; background: var(--primary);"></div>
        </div>
        <div class="mood-bar-val">${cnt} (${pct}%)</div>
      `;
      barsEl.appendChild(row);
    });
  }

  if (historyEl) {
    if (!activities.length) {
      historyEl.innerHTML = `<p class="session-meta">Completed breathing, stretching, or relaxation sessions will appear here.</p>`;
    } else {
      historyEl.innerHTML = "";
      activities.slice(0, 8).forEach((a) => {
        const dt =
          a.completedAt && typeof a.completedAt.toDate === "function"
            ? a.completedAt.toDate()
            : new Date(a.completedAtMs || Date.now());
        const row = document.createElement("div");
        row.className = "session-item";
        row.innerHTML = `
          <div>
            <strong>${a.title}</strong> • <span class="badge badge-purple">${a.category}</span>
            <div class="session-meta">${a.durationMin || 5} min • ${dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short" })}</div>
          </div>
          <button type="button" class="btn btn-soft btn-sm" data-del-act="${a.id}">Remove</button>
        `;
        row.querySelector("[data-del-act]")?.addEventListener("click", async () => {
          await deleteDoc(doc(db, "wellbeing_activities", a.id));
        });
        historyEl.appendChild(row);
      });
    }
  }

  // Personalised non-diagnostic suggestions based on recent activity
  if (recListEl) {
    const suggestions = [];
    if (weekMins < 15) {
      suggestions.push("Try a 3-minute Box Breathing pause between study blocks this week.");
    } else {
      suggestions.push("Great consistency this week—keep pairing short breaks with steady focus.");
    }
    suggestions.push("Doing a 5-minute neck & shoulder stretch helps after long screen sessions.");
    suggestions.push("If you ever want extra support, booking a 1-hour chat with a KES counsellor is always available.");

    recListEl.innerHTML = suggestions
      .map((s) => `<li style="margin-bottom:6px;font-size:0.84rem;color:var(--text-main);">${s}</li>`)
      .join("");
  }
}

document.querySelectorAll("[data-sound-preset]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const key = btn.dataset.soundPreset;
    if (activeSoundKey === key) {
      stopAmbientSound();
    } else {
      startAmbientSound(key);
    }
  });
});

document.getElementById("stopSoundBtn")?.addEventListener("click", stopAmbientSound);

resetBreathingFromSelect();
renderRoutinesList();
enhanceMoodHistoryWithConsentControls();
renderProgressAndRecommendations();

document.addEventListener("mindspace:auth-ready", (e) => {
  activeSession = e.detail;
  stopCameraMirror();
  stopBreathingSession();
  stopAmbientSound();

  if (typeof unsubActivities === "function") unsubActivities();
  unsubActivities = null;
  activities = [];

  const wellbeingSection = document.getElementById("wellbeingSuiteSection");
  if (!activeSession || activeSession.role !== "student") {
    if (wellbeingSection) wellbeingSection.style.display = "none";
    return;
  }

  if (wellbeingSection) wellbeingSection.style.display = "block";

  const q = query(
    collection(db, "wellbeing_activities"),
    where("studentUid", "==", activeSession.uid)
  );
  unsubActivities = onSnapshot(q, (snap) => {
    activities = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.completedAtMs || 0) - (a.completedAtMs || 0));
    renderProgressAndRecommendations();
  });
});
