import {
  collection,
  addDoc,
  query,
  where,
  onSnapshot,
  updateDoc,
  deleteDoc,
  doc,
  serverTimestamp,
  arrayUnion,
  arrayRemove
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";
import { db } from "./firebase-config.js";

const TYPE_META = {
  booking: { icon: "📅", label: "Booking", badge: "badge-purple" },
  confirmation: { icon: "✅", label: "Confirmed", badge: "badge-green" },
  rejection: { icon: "⚠️", label: "Update", badge: "badge-pink" },
  reschedule: { icon: "🔄", label: "Reschedule", badge: "badge-blue" },
  reminder: { icon: "⏰", label: "Reminder", badge: "badge-purple" },
  announcement: { icon: "📢", label: "Announcement", badge: "badge-pink" },
  poll: { icon: "📊", label: "Wellness Poll", badge: "badge-blue" },
  mood_share: { icon: "🌈", label: "Mood Check-In", badge: "badge-purple" },
  feedback: { icon: "💬", label: "Feedback", badge: "badge-green" }
};

let currentSession = null;
let activeFilter = "all";
let personalNotifications = [];
let channelNotifications = [];
let unsubPersonal = null;
let unsubChannel = null;

function formatTimestamp(item) {
  let dateObj = null;
  if (item.createdAt && typeof item.createdAt.toDate === "function") {
    dateObj = item.createdAt.toDate();
  } else if (typeof item.createdAtMs === "number") {
    dateObj = new Date(item.createdAtMs);
  }
  if (!dateObj) return "Just now";
  return dateObj.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true
  });
}

function isItemRead(item) {
  if (!currentSession) return true;
  if (item.recipientChannel === "ALL_STUDENTS") {
    const readBy = Array.isArray(item.readBy) ? item.readBy : [];
    return readBy.includes(currentSession.uid);
  }
  return Boolean(item.isRead);
}

function getMergedNotifications() {
  const map = new Map();
  [...personalNotifications, ...channelNotifications].forEach((n) => {
    map.set(n.id, n);
  });
  return Array.from(map.values()).sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
}

function updateUnreadBadges(allItems) {
  const unreadCount = allItems.filter((item) => !isItemRead(item)).length;
  const headerBadge = document.getElementById("notifUnreadBadge");
  const drawerBadge = document.getElementById("notifDrawerCount");

  if (headerBadge) {
    headerBadge.textContent = unreadCount > 99 ? "99+" : String(unreadCount);
    headerBadge.style.display = unreadCount > 0 ? "inline-flex" : "none";
  }
  if (drawerBadge) {
    drawerBadge.textContent = `${unreadCount} Unread`;
  }
}

async function toggleReadState(item, targetReadState) {
  if (!currentSession) return;
  const ref = doc(db, "notifications", item.id);
  if (item.recipientChannel === "ALL_STUDENTS") {
    await updateDoc(ref, {
      readBy: targetReadState ? arrayUnion(currentSession.uid) : arrayRemove(currentSession.uid)
    });
  } else {
    await updateDoc(ref, { isRead: targetReadState });
  }
}

async function deleteNotificationItem(item) {
  if (!currentSession) return;
  if (item.recipientChannel === "ALL_STUDENTS") {
    // For shared broadcast announcements, mark read for this student
    await toggleReadState(item, true);
    return;
  }
  await deleteDoc(doc(db, "notifications", item.id));
}

function renderNotifications() {
  const listEl = document.getElementById("notifListContainer");
  if (!listEl) return;

  const allItems = getMergedNotifications();
  updateUnreadBadges(allItems);

  const filtered = allItems.filter((item) => {
    const read = isItemRead(item);
    if (activeFilter === "unread") return !read;
    if (activeFilter === "read") return read;
    return true;
  });

  if (!currentSession) {
    listEl.innerHTML = `<p class="session-meta" style="text-align:center;padding:24px 12px;">Sign in to view your notifications.</p>`;
    return;
  }

  if (!filtered.length) {
    const emptyLabel =
      activeFilter === "unread"
        ? "You're all caught up! No unread notifications."
        : activeFilter === "read"
        ? "No read notifications yet."
        : "No notifications yet.";
    listEl.innerHTML = `<div class="notif-empty-state">${emptyLabel}</div>`;
    return;
  }

  listEl.innerHTML = "";
  filtered.forEach((item) => {
    const read = isItemRead(item);
    const meta = TYPE_META[item.type] || TYPE_META.announcement;

    const card = document.createElement("div");
    card.className = `notif-card ${read ? "is-read" : "is-unread"}`;

    card.innerHTML = `
      <div class="notif-icon-bubble" aria-hidden="true">${meta.icon}</div>
      <div class="notif-body">
        <div class="notif-top-row">
          <span class="badge ${meta.badge}">${meta.label}</span>
          ${!read ? '<span class="notif-new-dot" title="Unread"></span>' : ""}
          <span class="notif-time">${formatTimestamp(item)}</span>
        </div>
        <div class="notif-title">${item.title || "Notification"}</div>
        <div class="notif-msg">${item.message || ""}</div>
        <div class="notif-actions-row">
          <button type="button" class="notif-link-btn" data-action="toggle-read">
            ${read ? "Mark as unread" : "Mark as read"}
          </button>
          ${
            item.recipientChannel !== "ALL_STUDENTS"
              ? `<button type="button" class="notif-link-btn is-danger" data-action="delete">Delete</button>`
              : ""
          }
        </div>
      </div>
    `;

    card.querySelector('[data-action="toggle-read"]')?.addEventListener("click", async () => {
      await toggleReadState(item, !read);
    });

    card.querySelector('[data-action="delete"]')?.addEventListener("click", async () => {
      await deleteNotificationItem(item);
    });

    listEl.appendChild(card);
  });
}

function detachListeners() {
  if (typeof unsubPersonal === "function") unsubPersonal();
  if (typeof unsubChannel === "function") unsubChannel();
  unsubPersonal = null;
  unsubChannel = null;
  personalNotifications = [];
  channelNotifications = [];
}

function attachListeners(session) {
  detachListeners();
  if (!session || !session.uid) {
    renderNotifications();
    return;
  }

  const notifRef = collection(db, "notifications");

  // 1. Direct notifications addressed to this user's UID
  const qPersonal = query(notifRef, where("recipientUid", "==", session.uid));
  unsubPersonal = onSnapshot(qPersonal, (snap) => {
    personalNotifications = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderNotifications();
  });

  // 2. Role channel notifications (e.g. KINNARI MAM, VAINAVI MAM, or ALL_STUDENTS)
  const channelName =
    session.role === "counsellor" ? session.counsellorId : "ALL_STUDENTS";

  if (channelName) {
    const qChannel = query(notifRef, where("recipientChannel", "==", channelName));
    unsubChannel = onSnapshot(qChannel, (snap) => {
      channelNotifications = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      renderNotifications();
    });
  }
}

// Public notification creation helpers used by bookings, polls, mood tracker & announcements
export async function sendNotification({
  recipientUid = null,
  recipientChannel = null,
  type = "announcement",
  title,
  message
}) {
  if (!currentSession || !currentSession.uid) return;
  try {
    await addDoc(collection(db, "notifications"), {
      senderUid: currentSession.uid,
      senderName: currentSession.displayName || "KES MindSpace",
      recipientUid,
      recipientChannel,
      type,
      title,
      message,
      isRead: false,
      readBy: [],
      createdAt: serverTimestamp(),
      createdAtMs: Date.now()
    });
  } catch (err) {
    console.warn("Notification dispatch notice:", err.message);
  }
}

window.MindSpaceNotify = {
  sendToUser: (recipientUid, { type, title, message }) =>
    sendNotification({ recipientUid, type, title, message }),
  sendToCounsellor: (counsellorId, { type, title, message }) =>
    sendNotification({ recipientChannel: counsellorId, type, title, message }),
  broadcastToStudents: ({ type = "announcement", title, message }) =>
    sendNotification({ recipientChannel: "ALL_STUDENTS", type, title, message })
};

// Drawer open/close & UI bindings
function openNotifDrawer() {
  document.getElementById("notifDrawerBackdrop")?.classList.add("is-open");
}

function closeNotifDrawer() {
  document.getElementById("notifDrawerBackdrop")?.classList.remove("is-open");
}

document.getElementById("notifBellBtn")?.addEventListener("click", () => {
  openNotifDrawer();
});

document.getElementById("closeNotifDrawerBtn")?.addEventListener("click", closeNotifDrawer);

document.getElementById("notifDrawerBackdrop")?.addEventListener("click", (e) => {
  if (e.target.id === "notifDrawerBackdrop") closeNotifDrawer();
});

document.querySelectorAll("[data-notif-filter]").forEach((tab) => {
  tab.addEventListener("click", () => {
    activeFilter = tab.dataset.notifFilter;
    document.querySelectorAll("[data-notif-filter]").forEach((t) => {
      t.classList.toggle("is-active", t.dataset.notifFilter === activeFilter);
    });
    renderNotifications();
  });
});

document.getElementById("markAllNotifsReadBtn")?.addEventListener("click", async () => {
  if (!currentSession) return;
  const unreadItems = getMergedNotifications().filter((item) => !isItemRead(item));
  await Promise.all(unreadItems.map((item) => toggleReadState(item, true)));
});

// Counsellor announcement form inside Notifications Drawer
document.getElementById("counsellorAnnouncementForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentSession || currentSession.role !== "counsellor") return;
  const titleInput = document.getElementById("announceTitleInput");
  const msgInput = document.getElementById("announceMsgInput");
  const statusEl = document.getElementById("announceStatus");

  const title = titleInput.value.trim();
  const message = msgInput.value.trim();
  if (!title || !message) return;

  await sendNotification({
    recipientChannel: "ALL_STUDENTS",
    type: "announcement",
    title: `${title} — ${currentSession.displayName}`,
    message
  });

  titleInput.value = "";
  msgInput.value = "";
  if (statusEl) {
    statusEl.textContent = "Announcement sent to all students!";
    statusEl.className = "status-msg ok";
    setTimeout(() => {
      statusEl.className = "status-msg";
    }, 3000);
  }
});

document.addEventListener("mindspace:auth-ready", (e) => {
  currentSession = e.detail;
  const announceBox = document.getElementById("counsellorAnnouncementBox");
  if (announceBox) {
    announceBox.style.display =
      currentSession && currentSession.role === "counsellor" ? "block" : "none";
  }
  attachListeners(currentSession);
});
