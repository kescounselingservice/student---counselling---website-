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

const MOODS = [
  { key: "happy", emoji: "😊", label: "Happy", score: 5, color: "#22c55e" },
  { key: "excited", emoji: "🤩", label: "Excited", score: 5, color: "#ec4899" },
  { key: "calm", emoji: "😌", label: "Calm", score: 4, color: "#3b82f6" },
  { key: "okay", emoji: "😐", label: "Okay", score: 3, color: "#8b5cf6" },
  { key: "tired", emoji: "😴", label: "Tired", score: 2, color: "#64748b" },
  { key: "anxious", emoji: "😟", label: "Anxious", score: 2, color: "#f59e0b" },
  { key: "stressed", emoji: "😕", label: "Stressed", score: 2, color: "#f97316" },
  { key: "sad", emoji: "😔", label: "Sad", score: 1, color: "#6366f1" },
  { key: "angry", emoji: "😡", label: "Angry", score: 1, color: "#ef4444" }
];

const WELLBEING_TIPS = {
  happy: "Celebrate what went well today! Writing down one gratitude highlight helps lock in positive momentum.",
  excited: "Channel that energy into a creative goal or share your enthusiasm with a friend on campus.",
  calm: "You're in a steady headspace. Take 2 quiet minutes to appreciate this balance before your next task.",
  okay: "Neutral days are completely normal. A short walk outside or a glass of water can give you a gentle lift.",
  tired: "Listen to your body—prioritise rest tonight, step away from screens 30 minutes early, and hydrate.",
  anxious: "Try the 4-7-8 breathing exercise: inhale for 4 seconds, hold for 7, exhale slowly for 8. You don't have to carry everything at once.",
  stressed: "Break your workload into one tiny 15-minute task right now. If things feel heavy, our KES counsellors are here to talk.",
  sad: "Be gentle with yourself today. Reaching out to a trusted friend or booking a confidential chat at KES MindSpace can help.",
  angry: "Pause and give yourself space to cool down—try a brisk walk or journaling unfiltered thoughts before responding."
};

let currentSession = null;
let selectedMoodKey = "happy";
let editingEntryId = null;
let studentEntries = [];
let calendarCursor = new Date();
let unsubMoods = null;

function toLocalDateKey(dateObj = new Date()) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getMoodMeta(key) {
  return MOODS.find((m) => m.key === key) || MOODS[3];
}

function formatEntryDateTime(entry) {
  const d =
    entry.createdAt && typeof entry.createdAt.toDate === "function"
      ? entry.createdAt.toDate()
      : new Date(entry.createdAtMs || Date.now());
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true
  });
}

function renderMoodButtons() {
  const grid = document.getElementById("moodEmojiGrid");
  if (!grid) return;
  grid.innerHTML = "";

  MOODS.forEach((m) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `mood-choice-btn ${selectedMoodKey === m.key ? "is-selected" : ""}`;
    btn.innerHTML = `<span class="mood-emoji">${m.emoji}</span><span class="mood-name">${m.label}</span>`;
    btn.addEventListener("click", () => {
      selectedMoodKey = m.key;
      renderMoodButtons();
      updateWellbeingSuggestion(m.key);
    });
    grid.appendChild(btn);
  });
}

function updateWellbeingSuggestion(moodKey) {
  const tipEl = document.getElementById("moodWellbeingTip");
  if (!tipEl) return;
  const meta = getMoodMeta(moodKey);
  tipEl.innerHTML = `<strong>${meta.emoji} Wellbeing Note:</strong> ${WELLBEING_TIPS[moodKey] || WELLBEING_TIPS.okay}`;
}

function renderSummaryWidget() {
  const todayKey = toLocalDateKey();
  const latest = studentEntries[0] || null;
  const checkedInToday = studentEntries.some((e) => e.dateKey === todayKey);

  const widgetEmoji = document.getElementById("widgetLatestMoodEmoji");
  const widgetLabel = document.getElementById("widgetLatestMoodLabel");
  const widgetMeta = document.getElementById("widgetLatestMoodMeta");
  const reminderBanner = document.getElementById("moodReminderBanner");

  if (reminderBanner) {
    reminderBanner.style.display = checkedInToday ? "none" : "flex";
  }

  if (!latest) {
    if (widgetEmoji) widgetEmoji.textContent = "🌈";
    if (widgetLabel) widgetLabel.textContent = "No check-in yet";
    if (widgetMeta) widgetMeta.textContent = "Log how you feel today";
    return;
  }

  const meta = getMoodMeta(latest.moodKey);
  if (widgetEmoji) widgetEmoji.textContent = meta.emoji;
  if (widgetLabel) widgetLabel.textContent = `${meta.label} (${latest.intensity}/5)`;
  if (widgetMeta) widgetMeta.textContent = formatEntryDateTime(latest);
}

function renderCalendar() {
  const grid = document.getElementById("moodCalendarGrid");
  const monthLabel = document.getElementById("moodCalendarMonthLabel");
  if (!grid || !monthLabel) return;

  const year = calendarCursor.getFullYear();
  const month = calendarCursor.getMonth();
  monthLabel.textContent = calendarCursor.toLocaleString("en-IN", {
    month: "long",
    year: "numeric"
  });

  // Map dateKey -> latest mood entry of that day
  const byDay = {};
  [...studentEntries].reverse().forEach((entry) => {
    if (entry.dateKey) byDay[entry.dateKey] = entry;
  });

  grid.innerHTML = "";
  ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].forEach((dayName) => {
    const hd = document.createElement("div");
    hd.className = "mood-cal-head";
    hd.textContent = dayName;
    grid.appendChild(hd);
  });

  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  for (let i = 0; i < firstDay; i++) {
    const empty = document.createElement("div");
    empty.className = "mood-cal-cell is-empty";
    grid.appendChild(empty);
  }

  const todayKey = toLocalDateKey();
  for (let day = 1; day <= daysInMonth; day++) {
    const dateKey = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const entry = byDay[dateKey];
    const cell = document.createElement("div");
    cell.className = `mood-cal-cell ${dateKey === todayKey ? "is-today" : ""} ${entry ? "has-mood" : ""}`;
    if (entry) {
      const meta = getMoodMeta(entry.moodKey);
      cell.title = `${dateKey}: ${meta.label} (${entry.intensity}/5)`;
      cell.innerHTML = `<span class="cal-day-num">${day}</span><span class="cal-day-emoji">${meta.emoji}</span>`;
    } else {
      cell.innerHTML = `<span class="cal-day-num">${day}</span>`;
    }
    grid.appendChild(cell);
  }
}

function renderAnalytics() {
  const chartContainer = document.getElementById("moodAnalyticsBars");
  const weeklyAvgEl = document.getElementById("moodWeeklyAvg");
  const monthlyCountEl = document.getElementById("moodMonthlyCount");
  const topMoodEl = document.getElementById("moodTopEmotion");
  if (!chartContainer) return;

  const now = Date.now();
  const sevenDaysAgo = now - 7 * 24 * 60 * 60 * 1000;
  const thirtyDaysAgo = now - 30 * 24 * 60 * 60 * 1000;

  const weeklyEntries = studentEntries.filter((e) => (e.createdAtMs || 0) >= sevenDaysAgo);
  const monthlyEntries = studentEntries.filter((e) => (e.createdAtMs || 0) >= thirtyDaysAgo);

  if (weeklyAvgEl) {
    if (weeklyEntries.length) {
      const avg =
        weeklyEntries.reduce((sum, e) => sum + Number(e.intensity || 3), 0) / weeklyEntries.length;
      weeklyAvgEl.textContent = `${avg.toFixed(1)} / 5`;
    } else {
      weeklyAvgEl.textContent = "—";
    }
  }

  if (monthlyCountEl) {
    monthlyCountEl.textContent = `${monthlyEntries.length} check-ins`;
  }

  // Frequency breakdown for last 30 days
  const counts = {};
  monthlyEntries.forEach((e) => {
    counts[e.moodKey] = (counts[e.moodKey] || 0) + 1;
  });

  const sortedMoods = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  if (topMoodEl) {
    if (sortedMoods.length) {
      const topMeta = getMoodMeta(sortedMoods[0][0]);
      topMoodEl.textContent = `${topMeta.emoji} ${topMeta.label}`;
    } else {
      topMoodEl.textContent = "—";
    }
  }

  chartContainer.innerHTML = "";
  if (!monthlyEntries.length) {
    chartContainer.innerHTML = `<p class="session-meta">Log a few check-ins to unlock your 30-day mood chart.</p>`;
    return;
  }

  MOODS.filter((m) => counts[m.key] > 0).forEach((m) => {
    const count = counts[m.key];
    const pct = Math.round((count / monthlyEntries.length) * 100);
    const row = document.createElement("div");
    row.className = "mood-bar-row";
    row.innerHTML = `
      <div class="mood-bar-label">${m.emoji} ${m.label}</div>
      <div class="mood-bar-track">
        <div class="mood-bar-fill" style="width:${pct}%; background:${m.color};"></div>
      </div>
      <div class="mood-bar-val">${count} (${pct}%)</div>
    `;
    chartContainer.appendChild(row);
  });
}

function renderEntriesHistory() {
  const listEl = document.getElementById("moodHistoryList");
  if (!listEl) return;

  if (!studentEntries.length) {
    listEl.innerHTML = `<p class="session-meta">No mood entries recorded yet. Start your first check-in above!</p>`;
    return;
  }

  listEl.innerHTML = "";
  studentEntries.slice(0, 12).forEach((entry) => {
    const meta = getMoodMeta(entry.moodKey);
    const card = document.createElement("div");
    card.className = "mood-history-item";
    card.innerHTML = `
      <div class="mood-history-top">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <span style="font-size:1.35rem;">${meta.emoji}</span>
          <strong>${meta.label}</strong>
          <span class="badge badge-purple">Intensity ${entry.intensity}/5</span>
          ${entry.reason ? `<span class="badge badge-blue">${entry.reason}</span>` : ""}
          <span class="badge ${entry.shareWithCounsellor ? "badge-green" : "badge-pink"}">
            ${entry.shareWithCounsellor ? "Shared with Counsellor" : "Private"}
          </span>
        </div>
        <span class="session-meta">${formatEntryDateTime(entry)}</span>
      </div>
      ${entry.journalNote ? `<p class="mood-journal-preview">${entry.journalNote}</p>` : ""}
      <div style="display:flex;gap:8px;margin-top:8px;">
        <button type="button" class="btn btn-soft btn-sm" data-edit-mood="${entry.id}">Edit</button>
        <button type="button" class="btn btn-soft btn-sm" style="color:#b91c1c;" data-del-mood="${entry.id}">Delete</button>
      </div>
    `;

    card.querySelector("[data-edit-mood]")?.addEventListener("click", () => {
      editingEntryId = entry.id;
      selectedMoodKey = entry.moodKey;
      renderMoodButtons();
      updateWellbeingSuggestion(entry.moodKey);
      document.getElementById("moodIntensityInput").value = String(entry.intensity || 3);
      document.getElementById("moodIntensityVal").textContent = `${entry.intensity || 3} / 5`;
      document.getElementById("moodReasonSelect").value = entry.reason || "";
      document.getElementById("moodJournalInput").value = entry.journalNote || "";
      document.getElementById("moodShareCounsellorCheck").checked = Boolean(entry.shareWithCounsellor);
      document.getElementById("moodShareNoteCheck").checked = Boolean(entry.shareNoteWithCounsellor);
      document.getElementById("moodSubmitBtn").textContent = "Update Mood Entry";
      document.getElementById("moodCancelEditBtn").style.display = "inline-flex";
      document.getElementById("moodTrackerSection")?.scrollIntoView({ behavior: "smooth" });
    });

    card.querySelector("[data-del-mood]")?.addEventListener("click", async () => {
      await deleteDoc(doc(db, "mood_entries", entry.id));
    });

    listEl.appendChild(card);
  });
}

function renderCounsellorSharedMoods(sharedEntries) {
  const container = document.getElementById("counsellorSharedMoodsList");
  if (!container) return;

  if (!sharedEntries.length) {
    container.innerHTML = `<p class="session-meta">No students have opted to share mood check-ins yet. Student entries remain strictly private by default.</p>`;
    return;
  }

  container.innerHTML = "";
  sharedEntries.slice(0, 20).forEach((entry) => {
    const meta = getMoodMeta(entry.moodKey);
    const card = document.createElement("div");
    card.className = "mood-history-item";
    card.innerHTML = `
      <div class="mood-history-top">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <span style="font-size:1.3rem;">${meta.emoji}</span>
          <strong>${entry.studentName || "KES Student"}</strong>
          <span class="badge badge-purple">${meta.label} • ${entry.intensity}/5</span>
          ${entry.reason ? `<span class="badge badge-blue">${entry.reason}</span>` : ""}
        </div>
        <span class="session-meta">${formatEntryDateTime(entry)}</span>
      </div>
      ${
        entry.shareNoteWithCounsellor && entry.journalNote
          ? `<p class="mood-journal-preview"><strong>Shared Note:</strong> ${entry.journalNote}</p>`
          : `<p class="session-meta" style="margin-top:6px;"><em>Journal note kept private by student.</em></p>`
      }
    `;
    container.appendChild(card);
  });
}

function resetMoodForm() {
  editingEntryId = null;
  selectedMoodKey = "happy";
  renderMoodButtons();
  updateWellbeingSuggestion("happy");
  document.getElementById("moodIntensityInput").value = "3";
  document.getElementById("moodIntensityVal").textContent = "3 / 5";
  document.getElementById("moodReasonSelect").value = "";
  document.getElementById("moodJournalInput").value = "";
  document.getElementById("moodShareCounsellorCheck").checked = false;
  document.getElementById("moodShareNoteCheck").checked = false;
  document.getElementById("moodShareNoteWrap").style.display = "none";
  document.getElementById("moodSubmitBtn").textContent = "Save Daily Mood Check-In";
  document.getElementById("moodCancelEditBtn").style.display = "none";
}

// UI Event Listeners
renderMoodButtons();
updateWellbeingSuggestion("happy");

document.getElementById("moodIntensityInput")?.addEventListener("input", (e) => {
  document.getElementById("moodIntensityVal").textContent = `${e.target.value} / 5`;
});

document.getElementById("moodShareCounsellorCheck")?.addEventListener("change", (e) => {
  const noteWrap = document.getElementById("moodShareNoteWrap");
  if (noteWrap) noteWrap.style.display = e.target.checked ? "flex" : "none";
  if (!e.target.checked) {
    document.getElementById("moodShareNoteCheck").checked = false;
  }
});

document.getElementById("moodCancelEditBtn")?.addEventListener("click", resetMoodForm);

document.getElementById("moodPrevMonthBtn")?.addEventListener("click", () => {
  calendarCursor = new Date(calendarCursor.getFullYear(), calendarCursor.getMonth() - 1, 1);
  renderCalendar();
});

document.getElementById("moodNextMonthBtn")?.addEventListener("click", () => {
  calendarCursor = new Date(calendarCursor.getFullYear(), calendarCursor.getMonth() + 1, 1);
  renderCalendar();
});

document.getElementById("moodCheckinForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const statusEl = document.getElementById("moodFormStatus");
  if (!currentSession || currentSession.role !== "student") return;

  const meta = getMoodMeta(selectedMoodKey);
  const intensity = Number(document.getElementById("moodIntensityInput").value) || 3;
  const reason = document.getElementById("moodReasonSelect").value;
  const journalNote = document.getElementById("moodJournalInput").value.trim();
  const shareWithCounsellor = document.getElementById("moodShareCounsellorCheck").checked;
  const shareNoteWithCounsellor =
    shareWithCounsellor && document.getElementById("moodShareNoteCheck").checked;
  const targetCounsellor = document.getElementById("moodTargetCounsellorSelect")?.value || "KINNARI MAM";

  const payload = {
    studentUid: currentSession.uid,
    studentName: shareWithCounsellor ? currentSession.displayName : "Private",
    moodKey: meta.key,
    moodEmoji: meta.emoji,
    moodLabel: meta.label,
    intensity,
    reason,
    journalNote,
    shareWithCounsellor,
    shareNoteWithCounsellor,
    sharedCounsellorId: shareWithCounsellor ? targetCounsellor : null
  };

  try {
    if (editingEntryId) {
      await updateDoc(doc(db, "mood_entries", editingEntryId), {
        ...payload,
        updatedAt: serverTimestamp()
      });
      if (statusEl) {
        statusEl.textContent = "Mood entry updated!";
        statusEl.className = "status-msg ok";
      }
    } else {
      await addDoc(collection(db, "mood_entries"), {
        ...payload,
        dateKey: toLocalDateKey(),
        createdAt: serverTimestamp(),
        createdAtMs: Date.now()
      });
      if (statusEl) {
        statusEl.textContent = "Daily mood check-in saved!";
        statusEl.className = "status-msg ok";
      }
      if (shareWithCounsellor && window.MindSpaceNotify) {
        await window.MindSpaceNotify.sendToCounsellor(targetCounsellor, {
          type: "mood_share",
          title: `Shared Mood Check-In from ${currentSession.displayName}`,
          message: `${currentSession.displayName} shared their mood (${meta.emoji} ${meta.label}, ${intensity}/5).`
        });
      }
    }
    resetMoodForm();
  } catch (err) {
    if (statusEl) {
      statusEl.textContent = "Could not save mood entry: " + err.message;
      statusEl.className = "status-msg err";
    }
  }
});

document.addEventListener("mindspace:auth-ready", (e) => {
  currentSession = e.detail;
  if (typeof unsubMoods === "function") unsubMoods();
  unsubMoods = null;

  const studentSection = document.getElementById("moodTrackerSection");
  const studentWidget = document.getElementById("studentMoodSummaryCard");
  const counsellorSection = document.getElementById("counsellorMoodInsightsSection");

  if (!currentSession) {
    if (studentSection) studentSection.style.display = "none";
    if (studentWidget) studentWidget.style.display = "none";
    if (counsellorSection) counsellorSection.style.display = "none";
    return;
  }

  if (currentSession.role === "student") {
    if (studentSection) studentSection.style.display = "block";
    if (studentWidget) studentWidget.style.display = "block";
    if (counsellorSection) counsellorSection.style.display = "none";

    const q = query(
      collection(db, "mood_entries"),
      where("studentUid", "==", currentSession.uid)
    );
    unsubMoods = onSnapshot(q, (snap) => {
      studentEntries = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));

      renderSummaryWidget();
      renderCalendar();
      renderAnalytics();
      renderEntriesHistory();
    });
  } else if (currentSession.role === "counsellor") {
    if (studentSection) studentSection.style.display = "none";
    if (studentWidget) studentWidget.style.display = "none";
    if (counsellorSection) counsellorSection.style.display = "block";

    const qShared = query(
      collection(db, "mood_entries"),
      where("shareWithCounsellor", "==", true)
    );
    unsubMoods = onSnapshot(qShared, (snap) => {
      const shared = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
      renderCounsellorSharedMoods(shared);
    });
  }
});
