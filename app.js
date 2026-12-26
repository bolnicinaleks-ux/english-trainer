const LEGACY_STORAGE_KEY = "eng_exam_trainer_v2";
const LEGACY_SESSION_KEY = "eng_exam_trainer_session_v2";
const USERS_KEY = "eng_exam_trainer_users_v1";
const THEME_KEY = "eng_exam_trainer_theme";
const AVATAR_COLORS = ["#4f46e5", "#0ea5e9", "#10b981", "#f59e0b", "#ec4899", "#8b5cf6"];

let usersState = {
  activeId: "u_default",
  list: [{ id: "u_default", name: "Студент 1", color: "#4f46e5" }]
};

const SUBJECTS = [
  { id: "english", short: "Английский", title: "Английский · A2–B1", badge: "EN", color: "#4f46e5", type: "quiz", file: "./data/questions.json", subtitle: "Полная база: 500 вопросов · интервальное повторение и сохранение прогресса" },
  { id: "math_express", short: "⚡ Матем. 30", title: "Математика · Экспресс (30 задач)", badge: "⚡", color: "#f97316", type: "quiz", file: "./data/math_express.json", subtitle: "30 главных типов задач с пошаговыми разборами · ~20 минут на весь круг" },
  { id: "math", short: "Инж. матем.", title: "Инженерная математика", badge: "MA", color: "#0ea5e9", type: "quiz", file: "./data/math.json", subtitle: "650 вопросов с формулами · интервальное повторение и сохранение прогресса" },
  { id: "kazakh", short: "Казахский B1", title: "Казахский язык · B1", badge: "KZ", color: "#10b981", type: "cards", file: "./data/kazakh_tickets.json", subtitle: "25 экзаменационных билетов · самооценка, конспекты и случайный билет" },
  { id: "acad_writing", short: "Академ. письмо", title: "Академическое письмо", badge: "AP", color: "#8b5cf6", type: "cards", file: "./data/acad_writing.json", subtitle: "75 открытых вопросов (3 раздела) · карточки, конспекты и случайный билет" },
  { id: "history_kz", short: "История РК", title: "История Казахстана", badge: "ИК", color: "#f59e0b", type: "cards", file: "./data/history_kz.json", subtitle: "85 вопросов (РК 1 и РК 2) · карточки, конспекты и случайный билет" },
  { id: "history_kz_exam", short: "История 90", title: "История Казахстана (Экзамен 2026)", badge: "90", color: "#d97706", type: "cards", ticketSize: 3, file: "./data/history_kz_exam.json", subtitle: "90 официальных билетов (Кокшетау 2026) · прогон по билетам с ИИ" },
  { id: "sociology", short: "Социология", title: "Социология", badge: "СО", color: "#ec4899", type: "cards", ticketSize: 3, file: "./data/sociology.json", subtitle: "84 вопроса (13 лекций) · письменный билет по 3 вопроса с разных лекций" },
  { id: "ai", short: "Основы ИИ", title: "Основы ИИ", badge: "AI", color: "#14b8a6", type: "quiz", file: "./data/ai.json", subtitle: "300 вопросов (15 тем) · с объяснениями и интервальным повторением" }
];
const ACTIVE_SUBJECT_KEY = "eng_exam_trainer_active_subject_v1";
let activeSubjectId = "english";
const subjectDataCache = {};

function getSubjectMeta(sid) {
  return SUBJECTS.find(s => s.id === (sid || activeSubjectId)) || SUBJECTS[0];
}

function getProgressKey(uid, sid) {
  const userPart = uid || usersState.activeId;
  const sub = sid || activeSubjectId;
  if (sub === "english") return `eng_exam_trainer_v2_u_${userPart}`;
  return `eng_exam_trainer_v2_u_${userPart}_s_${sub}`;
}

function getSessionKey(uid, sid) {
  const userPart = uid || usersState.activeId;
  const sub = sid || activeSubjectId;
  if (sub === "english") return `eng_exam_trainer_session_v2_u_${userPart}`;
  return `eng_exam_trainer_session_v2_u_${userPart}_s_${sub}`;
}

function getActiveUser() {
  return usersState.list.find(u => u.id === usersState.activeId) || usersState.list[0];
}

function getInitials(name) {
  const parts = String(name || "?").trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return String(name || "?").trim().slice(0, 2).toUpperCase();
}

function saveUsersState() {
  try {
    localStorage.setItem(USERS_KEY, JSON.stringify(usersState));
  } catch (_) {}
}

function loadUsersState() {
  try {
    const raw = localStorage.getItem(USERS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.list) && parsed.list.length > 0) {
        usersState = {
          activeId: parsed.activeId || parsed.list[0].id,
          list: parsed.list
        };
        if (!usersState.list.some(u => u.id === usersState.activeId)) {
          usersState.activeId = usersState.list[0].id;
        }
        return;
      }
    }
    // Migrate legacy single-user storage if present
    const legacyProg = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacyProg && !localStorage.getItem(getProgressKey("u_default"))) {
      localStorage.setItem(getProgressKey("u_default"), legacyProg);
    }
    const legacySess = localStorage.getItem(LEGACY_SESSION_KEY);
    if (legacySess && !localStorage.getItem(getSessionKey("u_default"))) {
      localStorage.setItem(getSessionKey("u_default"), legacySess);
    }
    saveUsersState();
  } catch (_) {}
}

function renderUserHeader() {
  const targets = [
    [document.getElementById("active-user-avatar"), document.getElementById("active-user-name")],
    [document.getElementById("active-user-avatar-mobile"), document.getElementById("active-user-name-mobile")]
  ];
  const user = getActiveUser();
  const label = cloudUser ? (cloudUser.name || cloudUser.email || "Аккаунт") : (isAppwriteConfigured() ? "Войти" : user.name);
  const color = cloudUser ? "#10b981" : (user.color || "#4f46e5");
  const initials = getInitials(cloudUser ? label : user.name);
  targets.forEach(([av, nm]) => {
    if (av) {
      av.textContent = initials;
      av.style.backgroundColor = color;
    }
    if (nm) nm.textContent = label;
  });
}

function updateMobileFilterSummary() {
  const el = document.getElementById("mobile-filter-summary");
  if (!el) return;
  const topicText = session.topic === "ALL" ? "Все темы" : session.topic;
  const modeNames = { srs: "SRS", practice: "Обучение", exam: "Экзамен", mistakes: "Ошибки" };
  el.textContent = `${topicText} · ${modeNames[session.mode] || session.mode}`;
}

function readUserSummary(uid) {
  try {
    const raw = localStorage.getItem(getProgressKey(uid));
    if (!raw) return { answered: 0, correct: 0, mastered: 0, mistakes: 0 };
    const p = JSON.parse(raw);
    const mastery = p.mastery || {};
    const mastered = Object.values(mastery).filter(v => Number(v) >= MASTERED_LEVEL).length;
    return {
      answered: Number(p.answered) || 0,
      correct: Number(p.correct) || 0,
      mastered,
      mistakes: Object.keys(p.mistakes || {}).length
    };
  } catch (_) {
    return { answered: 0, correct: 0, mastered: 0, mistakes: 0 };
  }
}

function renderUsersModal() {
  const listEl = document.getElementById("users-list");
  if (!listEl) return;
  listEl.innerHTML = usersState.list.map(u => {
    const active = u.id === usersState.activeId;
    const sum = readUserSummary(u.id);
    const acc = sum.answered > 0 ? Math.round((sum.correct / sum.answered) * 100) : 0;
    return `
      <div class="flex items-center justify-between gap-2 p-3 rounded-xl border ${active ? 'border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/40' : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40'}">
        <button type="button" data-select-user="${escapeHtml(u.id)}" class="flex items-center gap-3 text-left flex-1 min-w-0">
          <span class="inline-flex items-center justify-center w-9 h-9 rounded-full text-white text-xs font-bold shrink-0" style="background-color:${escapeHtml(u.color || '#4f46e5')}">${escapeHtml(getInitials(u.name))}</span>
          <div class="min-w-0">
            <div class="text-sm font-semibold text-slate-900 dark:text-white truncate flex items-center gap-1.5">
              <span>${escapeHtml(u.name)}</span>
              ${active ? '<span class="text-[10px] px-1.5 py-0.5 rounded bg-indigo-600 text-white font-semibold">Активен</span>' : ''}
            </div>
            <div class="text-xs text-slate-500 dark:text-slate-400">Выучено: ${sum.mastered}/${questionBank.length} · Точность: ${acc}% · Ошибок: ${sum.mistakes}</div>
          </div>
        </button>
        ${usersState.list.length > 1 ? `<button type="button" data-delete-user="${escapeHtml(u.id)}" title="Удалить профиль" class="px-2 py-1 rounded-lg text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition shrink-0">Удалить</button>` : ''}
      </div>
    `;
  }).join("");
}

function switchUser(uid) {
  if (!usersState.list.some(u => u.id === uid)) return;
  saveProgress();
  saveSessionState();
  stopExamTimer();

  usersState.activeId = uid;
  saveUsersState();
  renderUserHeader();

  progress = { answered: 0, correct: 0, streak: 0, bestStreak: 0, mistakes: {}, mastery: {}, topicStats: {} };
  loadProgress();
  updateMetricsBar();

  if (restoreSessionState()) {
    startExamTimer();
    renderCurrentQuestion();
  } else {
    startSession("srs", "ALL");
  }

  if (!document.getElementById("tab-mistakes").classList.contains("hidden")) renderMistakesTab();
  if (!document.getElementById("tab-stats").classList.contains("hidden")) renderStatsTab();
  if (!document.getElementById("tab-bank").classList.contains("hidden")) renderBankTab();

  document.getElementById("users-modal").classList.add("hidden");
  showToast(`Активный профиль: ${getActiveUser().name}`);
}

function addUser(name) {
  const clean = String(name || "").trim();
  if (!clean) return;
  const id = "u_" + Date.now().toString(36);
  const color = AVATAR_COLORS[usersState.list.length % AVATAR_COLORS.length];
  usersState.list.push({ id, name: clean, color });
  saveUsersState();
  switchUser(id);
}

function deleteUser(uid) {
  if (usersState.list.length <= 1) return;
  usersState.list = usersState.list.filter(u => u.id !== uid);
  try {
    localStorage.removeItem(getProgressKey(uid));
    localStorage.removeItem(getSessionKey(uid));
  } catch (_) {}
  if (usersState.activeId === uid) {
    usersState.activeId = usersState.list[0].id;
    saveUsersState();
    switchUser(usersState.activeId);
  } else {
    saveUsersState();
    renderUsersModal();
  }
  showToast("Профиль удалён");
}
const MASTERED_LEVEL = 2; // 2 правильных ответа без ошибок = вопрос выучен
const EXAM_SECONDS = 30 * 60;

let defaultQuestions = [];
let questionBank = [];
let isCustomBank = false;
let topicChart = null;
let timerInterval = null;

let progress = {
  answered: 0,
  correct: 0,
  streak: 0,
  bestStreak: 0,
  mistakes: {},   // id -> { count, lastWrong }
  mastery: {},    // id -> 0..2 (2 = mastered)
  topicStats: {}  // topic -> { answered, correct }
};

let session = {
  queue: [],
  index: 0,
  maxIndex: 0,
  mode: "srs",
  topic: "ALL",
  currentOptions: [],
  answeredCurrent: false,
  history: {}, // questionId -> { chosenText, isRight }
  sessionCorrect: 0,
  sessionWrong: 0,
  sessionWrongItems: [],
  remainingSec: EXAM_SECONDS
};


// --- Appwrite Cloud Auth & Sync ---
let appwriteClient = null;
let appwriteAccount = null;
let appwriteTablesDB = null;
let cloudUser = null;
let authFormMode = "login"; // "login" | "register"
let cloudSyncTimer = null;
let cloudSessionRestored = false;
let cloudSyncMode = "idle"; // "idle" | "syncing" | "db" | "prefs" | "error"
let cloudSyncMessage = "Готово к синхронизации";

function isAppwriteConfigured() {
  const cfg = window.APPWRITE_CONFIG;
  return Boolean(cfg && cfg.endpoint && cfg.projectId && String(cfg.projectId).trim().length > 0 && typeof window.Appwrite !== "undefined");
}

function isTablesDbConfigured() {
  const cfg = window.APPWRITE_CONFIG;
  return Boolean(
    isAppwriteConfigured() &&
    cfg.databaseId && String(cfg.databaseId).trim().length > 0 &&
    cfg.progressTableId && String(cfg.progressTableId).trim().length > 0 &&
    typeof Appwrite.TablesDB === "function"
  );
}

function setCloudSyncStatus(mode, msg) {
  cloudSyncMode = mode;
  cloudSyncMessage = msg || "";
  const el = document.getElementById("cloud-sync-status");
  if (!el) return;
  el.textContent = cloudSyncMessage;
  if (mode === "db") {
    el.className = "text-xs px-2.5 py-1.5 rounded-lg bg-emerald-100/80 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300";
  } else if (mode === "prefs") {
    el.className = "text-xs px-2.5 py-1.5 rounded-lg bg-amber-100/80 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200";
  } else if (mode === "error") {
    el.className = "text-xs px-2.5 py-1.5 rounded-lg bg-rose-100/80 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300";
  } else {
    el.className = "text-xs px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300";
  }
}

function initAppwriteClient() {
  if (!isAppwriteConfigured()) return false;
  try {
    appwriteClient = new Appwrite.Client()
      .setEndpoint(window.APPWRITE_CONFIG.endpoint.trim())
      .setProject(window.APPWRITE_CONFIG.projectId.trim());
    appwriteAccount = new Appwrite.Account(appwriteClient);
    if (isTablesDbConfigured()) {
      appwriteTablesDB = new Appwrite.TablesDB(appwriteClient);
    } else {
      appwriteTablesDB = null;
    }
    if (typeof initAiTutorClient === "function") initAiTutorClient();
    updateMobileFilterSummary();
    return true;
  } catch (_) {
    return false;
  }
}

function updateCloudUI() {
  const pill = document.getElementById("cloud-status-pill");
  const notCfg = document.getElementById("cloud-not-configured");
  const forms = document.getElementById("cloud-auth-forms");
  const loggedIn = document.getElementById("cloud-logged-in");
  const localSec = document.getElementById("local-profiles-section");

  if (!isAppwriteConfigured()) {
    pill.textContent = "Локальный режим";
    pill.className = "px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300";
    notCfg.classList.remove("hidden");
    forms.classList.add("hidden");
    loggedIn.classList.add("hidden");
    localSec.classList.remove("hidden");
    return;
  }

  notCfg.classList.add("hidden");
  if (cloudUser) {
    pill.textContent = "Синхронизация вкл.";
    pill.className = "px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300";
    forms.classList.add("hidden");
    loggedIn.classList.remove("hidden");
    document.getElementById("cloud-user-display").textContent = cloudUser.name || "Студент";
    document.getElementById("cloud-user-email").textContent = cloudUser.email || "";
    localSec.classList.add("hidden");
  } else {
    pill.textContent = "Не выполнен вход";
    pill.className = "px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200";
    forms.classList.remove("hidden");
    loggedIn.classList.add("hidden");
    localSec.classList.remove("hidden");
  }
}

function setAuthFormMode(mode) {
  authFormMode = mode;
  const isReg = mode === "register";
  document.getElementById("auth-name-input").classList.toggle("hidden", !isReg);
  document.getElementById("auth-name-input").required = isReg;
  document.getElementById("auth-submit-btn").textContent = isReg ? "Создать аккаунт" : "Войти";

  const loginTab = document.getElementById("auth-mode-login");
  const regTab = document.getElementById("auth-mode-register");
  loginTab.className = !isReg
    ? "flex-1 py-1.5 rounded-md bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-xs"
    : "flex-1 py-1.5 rounded-md text-slate-600 dark:text-slate-300";
  regTab.className = isReg
    ? "flex-1 py-1.5 rounded-md bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-xs"
    : "flex-1 py-1.5 rounded-md text-slate-600 dark:text-slate-300";
  document.getElementById("auth-error-msg").classList.add("hidden");
}

function scheduleCloudSync() {
  if (!cloudUser || !appwriteAccount) return;
  clearTimeout(cloudSyncTimer);
  cloudSyncTimer = setTimeout(() => {
    pushProgressToCloud(true);
  }, 1000);
}

function normalizeProgress(raw) {
  const p = raw && typeof raw === "object" ? raw : {};
  const answered = Number(p.answered ?? p.a) || 0;
  const correct = Math.min(answered, Number(p.correct ?? p.c) || 0);
  return {
    answered,
    correct,
    streak: Number(p.streak ?? p.s) || 0,
    bestStreak: Math.max(Number(p.bestStreak ?? p.bs) || 0, Number(p.streak ?? p.s) || 0),
    mastery: p.mastery || p.m || {},
    mistakes: p.mistakes || p.err || {},
    topicStats: p.topicStats || p.ts || {},
    updatedAt: Number(p.updatedAt ?? p.u) || 0
  };
}

function mergeProgress(localRaw, cloudRaw) {
  const local = normalizeProgress(localRaw);
  const cloud = normalizeProgress(cloudRaw);

  const mastery = { ...cloud.mastery };
  Object.entries(local.mastery).forEach(([id, lvl]) => {
    const l = Number(lvl) || 0;
    const c = Number(mastery[id]) || 0;
    mastery[id] = Math.max(l, c);
  });

  const mistakes = { ...cloud.mistakes };
  Object.entries(local.mistakes).forEach(([id, info]) => {
    if (!mistakes[id]) {
      mistakes[id] = info;
    } else {
      const lc = Number(info && info.count) || 0;
      const cc = Number(mistakes[id] && mistakes[id].count) || 0;
      mistakes[id] = {
        count: Math.max(lc, cc),
        lastWrong: (local.updatedAt >= cloud.updatedAt ? info.lastWrong : mistakes[id].lastWrong) || info.lastWrong || mistakes[id].lastWrong || ""
      };
    }
  });

  const topicStats = { ...cloud.topicStats };
  Object.entries(local.topicStats).forEach(([topic, st]) => {
    const la = Number(st && st.answered) || 0;
    const lc = Number(st && st.correct) || 0;
    const prev = topicStats[topic] || { answered: 0, correct: 0 };
    const answered = Math.max(la, Number(prev.answered) || 0);
    const correct = Math.min(answered, Math.max(lc, Number(prev.correct) || 0));
    topicStats[topic] = { answered, correct };
  });

  const answered = Math.max(local.answered, cloud.answered);
  const correct = Math.min(answered, Math.max(local.correct, cloud.correct));
  const useLocalStreak = local.answered > cloud.answered || (local.answered === cloud.answered && local.updatedAt >= cloud.updatedAt);

  return {
    answered,
    correct,
    streak: useLocalStreak ? local.streak : cloud.streak,
    bestStreak: Math.max(local.bestStreak, cloud.bestStreak),
    mastery,
    mistakes,
    topicStats,
    updatedAt: Math.max(local.updatedAt, cloud.updatedAt, Date.now())
  };
}

function getRowPermissions(userId) {
  if (typeof Appwrite.Permission !== "function" || typeof Appwrite.Role !== "function") return undefined;
  return [
    Appwrite.Permission.read(Appwrite.Role.user(userId)),
    Appwrite.Permission.update(Appwrite.Role.user(userId)),
    Appwrite.Permission.delete(Appwrite.Role.user(userId))
  ];
}

function formatSyncTime() {
  return new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function buildSessionPayload() {
  if (isCustomBank || !Array.isArray(session.queue) || session.queue.length === 0) return null;
  return {
    queueIds: session.queue.map(q => q.id),
    index: session.index,
    maxIndex: Math.max(session.maxIndex || 0, session.index),
    mode: session.mode,
    topic: session.topic,
    history: session.history || {},
    sessionCorrect: session.sessionCorrect,
    sessionWrong: session.sessionWrong,
    remainingSec: session.remainingSec,
    updatedAt: Date.now()
  };
}

function readLocalSessionPayload(sid) {
  try {
    const raw = localStorage.getItem(getSessionKey(null, sid));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && Array.isArray(parsed.queueIds) && parsed.queueIds.length > 0 ? parsed : null;
  } catch (_) {
    return null;
  }
}

async function pushToLegacyPrefs(compactProgress) {
  const serialized = JSON.stringify({
    a: compactProgress.answered,
    c: compactProgress.correct,
    s: compactProgress.streak,
    bs: compactProgress.bestStreak,
    m: compactProgress.mastery,
    err: compactProgress.mistakes,
    ts: compactProgress.topicStats,
    u: compactProgress.updatedAt || Date.now()
  });
  if (serialized.length > 60000) {
    throw new Error("Прогресс превышает лимит Appwrite prefs (64 КБ). Создайте таблицу в Appwrite Databases.");
  }
  await appwriteAccount.updatePrefs({ prefs: { examProgress: serialized } });
}

async function pushProgressToCloud(silent) {
  if (!cloudUser || !appwriteAccount) return;
  const cfg = window.APPWRITE_CONFIG || {};
  const nowIso = new Date().toISOString();
  const isEng = activeSubjectId === "english";
  let engProgRaw = progress;
  if (!isEng) {
    try {
      const saved = localStorage.getItem(getProgressKey(null, "english"));
      engProgRaw = saved ? JSON.parse(saved) : {};
    } catch (_) {
      engProgRaw = {};
    }
  }
  const normalized = normalizeProgress({ ...engProgRaw, updatedAt: Date.now() });
  const otherSubjectsProgress = typeof collectOtherSubjectsProgress === "function" ? collectOtherSubjectsProgress() : {};
  const dbProgressPayload = Object.keys(otherSubjectsProgress).length > 0
    ? { ...normalized, subjects: otherSubjectsProgress }
    : normalized;

  const engSessionRaw = isEng ? (buildSessionPayload() || readLocalSessionPayload()) : readLocalSessionPayload("english");
  const otherSubjectsSessions = typeof collectOtherSubjectsSessions === "function" ? collectOtherSubjectsSessions() : {};
  const sessionPayload = engSessionRaw
    ? (Object.keys(otherSubjectsSessions).length > 0 ? { ...engSessionRaw, subjects: otherSubjectsSessions } : engSessionRaw)
    : (Object.keys(otherSubjectsSessions).length > 0 ? { queueIds: [], index: 0, subjects: otherSubjectsSessions, updatedAt: Date.now() } : null);

  setCloudSyncStatus("syncing", "Синхронизация...");

  if (appwriteTablesDB && isTablesDbConfigured()) {
    try {
      await appwriteTablesDB.upsertRow({
        databaseId: cfg.databaseId.trim(),
        tableId: cfg.progressTableId.trim(),
        rowId: cloudUser.$id,
        data: {
          progressJson: JSON.stringify(dbProgressPayload),
          sessionJson: sessionPayload ? JSON.stringify(sessionPayload) : "",
          updatedAt: nowIso
        },
        permissions: getRowPermissions(cloudUser.$id)
      });
      setCloudSyncStatus("db", `Сохранено в БД · ${formatSyncTime()}`);
      if (!silent) showToast("Прогресс и сессия сохранены в БД Appwrite");
      return;
    } catch (err) {
      const code = err && err.code;
      const msg = (err && err.message) ? err.message : String(err);
      console.warn("Appwrite TablesDB write error:", err);
      // Graceful fallback to account.prefs if DB/table is missing or misconfigured
      try {
        await pushToLegacyPrefs(normalized);
        const hint = code === 404
          ? `Таблица ${cfg.databaseId}/${cfg.progressTableId} не найдена — сохранено в prefs`
          : `БД недоступна (${msg}) — сохранено в prefs`;
        setCloudSyncStatus("prefs", hint);
        if (!silent) showToast(hint);
        return;
      } catch (prefsErr) {
        const errMsg = (prefsErr && prefsErr.message) ? prefsErr.message : "Ошибка синхронизации";
        setCloudSyncStatus("error", `Ошибка: ${errMsg}`);
        if (!silent) showToast(`Ошибка синхронизации: ${errMsg}`);
        return;
      }
    }
  }

  try {
    await pushToLegacyPrefs(normalized);
    setCloudSyncStatus("prefs", `Сохранено в prefs · ${formatSyncTime()}`);
    if (!silent) showToast("Прогресс синхронизирован (prefs)");
  } catch (err) {
    const msg = (err && err.message) ? err.message : "Ошибка синхронизации с Appwrite";
    setCloudSyncStatus("error", `Ошибка: ${msg}`);
    if (!silent) showToast(msg);
  }
}

async function pullProgressFromCloud(opts) {
  if (!cloudUser || !appwriteAccount) return false;
  const forcePush = Boolean(opts && opts.forcePush);
  const cfg = window.APPWRITE_CONFIG || {};
  const localProgress = activeSubjectId === "english"
    ? normalizeProgress(progress)
    : normalizeProgress((() => { try { return JSON.parse(localStorage.getItem(getProgressKey(null, "english")) || "{}"); } catch (_) { return {}; } })());
  const localSession = readLocalSessionPayload("english");
  let cloudProgress = null;
  let cloudSubjectsProgress = null;
  let cloudSession = null;
  let cloudSubjectsSessions = null;
  let dbRowFound = false;
  let dbAvailable = Boolean(appwriteTablesDB && isTablesDbConfigured());

  setCloudSyncStatus("syncing", "Загрузка из облака...");

  // 1. Try reading from Appwrite TablesDB
  if (dbAvailable) {
    try {
      const row = await appwriteTablesDB.getRow({
        databaseId: cfg.databaseId.trim(),
        tableId: cfg.progressTableId.trim(),
        rowId: cloudUser.$id
      });
      dbRowFound = true;
      if (row && row.progressJson) {
        const parsedRow = JSON.parse(row.progressJson);
        cloudProgress = normalizeProgress(parsedRow);
        if (parsedRow && parsedRow.subjects && typeof parsedRow.subjects === "object") {
          cloudSubjectsProgress = parsedRow.subjects;
        }
      }
      if (row && row.sessionJson) {
        const parsedSess = JSON.parse(row.sessionJson);
        if (parsedSess && parsedSess.subjects && typeof parsedSess.subjects === "object") {
          cloudSubjectsSessions = parsedSess.subjects;
        }
        if (parsedSess && Array.isArray(parsedSess.queueIds) && parsedSess.queueIds.length > 0) {
          cloudSession = parsedSess;
        }
      }
    } catch (err) {
      if (err && err.code === 404) {
        const msg = String(err.message || "").toLowerCase();
        // Row not found is normal for first migration; table/database not found means DB isn't created yet
        if (msg.includes("database") || msg.includes("table") || msg.includes("collection")) {
          dbAvailable = false;
          console.warn("Appwrite TablesDB not found, falling back to prefs:", err);
        }
      } else {
        dbAvailable = false;
        console.warn("Appwrite TablesDB read error:", err);
      }
    }
  }

  // 2. If no DB row yet, migrate legacy progress from account.prefs if present
  if (!cloudProgress) {
    try {
      const prefs = await appwriteAccount.getPrefs();
      if (prefs && prefs.examProgress) {
        cloudProgress = normalizeProgress(JSON.parse(prefs.examProgress));
      }
    } catch (err) {
      console.warn("Appwrite prefs read error:", err);
    }
  }

  // 3. Merge progress non-destructively (English + other subjects)
  if (cloudSubjectsProgress && typeof mergeCloudOtherSubjectsProgress === "function") {
    mergeCloudOtherSubjectsProgress(cloudSubjectsProgress);
  }
  if (cloudSubjectsSessions && typeof mergeCloudOtherSubjectsSessions === "function") {
    mergeCloudOtherSubjectsSessions(cloudSubjectsSessions);
  }
  if (cloudProgress) {
    const merged = mergeProgress(localProgress, cloudProgress);
    const engMerged = {
      answered: merged.answered,
      correct: merged.correct,
      streak: merged.streak,
      bestStreak: merged.bestStreak,
      mastery: merged.mastery,
      mistakes: merged.mistakes,
      topicStats: merged.topicStats
    };
    try { localStorage.setItem(getProgressKey(null, "english"), JSON.stringify(engMerged)); } catch (_) {}
    if (activeSubjectId === "english") {
      progress = engMerged;
      updateMetricsBar();
    }

    const localHadMore = localProgress.answered > cloudProgress.answered ||
      Object.keys(localProgress.mastery).length > Object.keys(cloudProgress.mastery).length ||
      Object.keys(localProgress.mistakes).length > Object.keys(cloudProgress.mistakes).length;

    if (forcePush || localHadMore || (dbAvailable && !dbRowFound)) {
      await pushProgressToCloud(true);
    } else {
      setCloudSyncStatus(dbAvailable ? "db" : "prefs", dbAvailable ? `Загружено из БД · ${formatSyncTime()}` : `Загружено из prefs · ${formatSyncTime()}`);
    }
  } else if (localProgress.answered > 0 || localSession || forcePush) {
    await pushProgressToCloud(true);
  } else {
    setCloudSyncStatus(dbAvailable ? "db" : "prefs", dbAvailable ? "БД подключена · прогресс пока пуст" : "Готово (prefs)");
  }

  // 4. Restore cloud English session if newer than local
  if (cloudSession) {
    const localTime = Number(localSession && localSession.updatedAt) || 0;
    const cloudTime = Number(cloudSession.updatedAt) || 0;
    if (!localSession || cloudTime > localTime) {
      try {
        localStorage.setItem(getSessionKey(null, "english"), JSON.stringify(cloudSession));
      } catch (_) {}
      if (activeSubjectId === "english" && questionBank.length > 0 && restoreSessionFromPayload(cloudSession)) {
        cloudSessionRestored = true;
        startExamTimer();
        renderCurrentQuestion();
      }
    }
  }

  return true;
}

async function checkCloudSession() {
  if (!appwriteAccount) return;
  try {
    cloudUser = await appwriteAccount.get();
    renderUserHeader();
    updateCloudUI();
    await pullProgressFromCloud();
    if (typeof refreshAiAccessState === "function") refreshAiAccessState();
  } catch (_) {
    cloudUser = null;
    renderUserHeader();
    updateCloudUI();
    if (typeof refreshAiAccessState === "function") refreshAiAccessState();
  }
}

async function handleCloudAuthSubmit(e) {
  e.preventDefault();
  if (!appwriteAccount) return;
  const errBox = document.getElementById("auth-error-msg");
  const btn = document.getElementById("auth-submit-btn");
  const email = document.getElementById("auth-email-input").value.trim();
  const password = document.getElementById("auth-password-input").value;
  const name = document.getElementById("auth-name-input").value.trim();

  errBox.classList.add("hidden");
  btn.disabled = true;
  btn.textContent = "Загрузка...";

  try {
    if (authFormMode === "register") {
      await appwriteAccount.create({
        userId: Appwrite.ID.unique(),
        email,
        password,
        name: name || email.split("@")[0]
      });
    }
    await appwriteAccount.createEmailPasswordSession({ email, password });
    cloudUser = await appwriteAccount.get();
    renderUserHeader();
    updateCloudUI();
    await pullProgressFromCloud();
    if (typeof refreshAiAccessState === "function") refreshAiAccessState();
    document.getElementById("users-modal").classList.add("hidden");
    document.getElementById("auth-password-input").value = "";
    showToast(`Добро пожаловать, ${cloudUser.name || cloudUser.email}!`);
  } catch (err) {
    errBox.textContent = (err && err.message) ? err.message : "Ошибка авторизации. Проверьте email, пароль и настройки Platforms в Appwrite.";
    errBox.classList.remove("hidden");
  } finally {
    btn.disabled = false;
    btn.textContent = authFormMode === "register" ? "Создать аккаунт" : "Войти";
  }
}

async function handleCloudLogout() {
  if (!appwriteAccount) return;
  try {
    await appwriteAccount.deleteSession({ sessionId: "current" });
  } catch (_) {}
  cloudUser = null;
  renderUserHeader();
  updateCloudUI();
  if (typeof refreshAiAccessState === "function") refreshAiAccessState();
  showToast("Вы вышли из аккаунта");
}

// --- Storage (sandbox-safe) ---
function loadProgress() {
  try {
    const raw = localStorage.getItem(getProgressKey());
    if (raw) {
      const p = JSON.parse(raw);
      if (p && typeof p === "object") {
        progress = {
          answered: Number(p.answered) || 0,
          correct: Number(p.correct) || 0,
          streak: Number(p.streak) || 0,
          bestStreak: Number(p.bestStreak) || 0,
          mistakes: p.mistakes || {},
          mastery: p.mastery || {},
          topicStats: p.topicStats || {}
        };
      }
    }
  } catch (_) {}
}

function saveProgress(skipCloud) {
  try {
    localStorage.setItem(getProgressKey(), JSON.stringify(progress));
  } catch (_) {}
  if (!skipCloud) scheduleCloudSync();
}

function saveSessionState(skipCloud) {
  try {
    if (isCustomBank) return;
    const payload = {
      queueIds: session.queue.map(q => q.id),
      index: session.index,
      maxIndex: Math.max(session.maxIndex || 0, session.index),
      mode: session.mode,
      topic: session.topic,
      history: session.history || {},
      sessionCorrect: session.sessionCorrect,
      sessionWrong: session.sessionWrong,
      remainingSec: session.remainingSec,
      updatedAt: Date.now()
    };
    localStorage.setItem(getSessionKey(), JSON.stringify(payload));
  } catch (_) {}
  if (!skipCloud) scheduleCloudSync();
}

function restoreSessionFromPayload(s) {
  try {
    if (!s || !Array.isArray(s.queueIds) || s.queueIds.length === 0) return false;
    const byId = new Map(questionBank.map(q => [q.id, q]));
    const restoredQueue = s.queueIds.map(id => byId.get(id)).filter(Boolean);
    if (restoredQueue.length === 0 || s.index >= restoredQueue.length) return false;

    session.queue = restoredQueue;
    session.index = Math.max(0, Number(s.index) || 0);
    session.maxIndex = Math.max(session.index, Number(s.maxIndex) || 0);
    session.mode = s.mode || "srs";
    session.topic = s.topic || "ALL";
    session.history = (s.history && typeof s.history === "object") ? s.history : {};
    session.sessionCorrect = Number(s.sessionCorrect) || 0;
    session.sessionWrong = Number(s.sessionWrong) || 0;
    session.sessionWrongItems = [];
    session.answeredCurrent = false;
    session.remainingSec = Number(s.remainingSec) || EXAM_SECONDS;

    document.getElementById("mode-select").value = session.mode;
    const topicSel = document.getElementById("topic-select");
    if (Array.from(topicSel.options).some(o => o.value === session.topic)) {
      topicSel.value = session.topic;
    }
    updateMobileFilterSummary();
    return true;
  } catch (_) {
    return false;
  }
}

function restoreSessionState() {
  try {
    const raw = localStorage.getItem(getSessionKey());
    if (!raw) return false;
    return restoreSessionFromPayload(JSON.parse(raw));
  } catch (_) {
    return false;
  }
}

function clearSavedSession() {
  try {
    localStorage.removeItem(getSessionKey());
  } catch (_) {}
}

// --- Theme ---
function applyTheme(dark) {
  document.documentElement.classList.toggle("dark", dark);
  const icon = dark ? "☀️" : "🌙";
  const mBtn = document.getElementById("theme-toggle-btn");
  const dBtn = document.getElementById("theme-toggle-desktop");
  if (mBtn) mBtn.textContent = icon;
  if (dBtn) dBtn.textContent = icon;
  try {
    localStorage.setItem(THEME_KEY, dark ? "dark" : "light");
  } catch (_) {}
  if (topicChart && !document.getElementById("tab-stats").classList.contains("hidden")) {
    renderStatsTab();
  }
}

function initTheme() {
  let dark = false;
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved) dark = saved === "dark";
    else dark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  } catch (_) {}
  applyTheme(dark);
}

// --- Helpers ---
function showToast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.classList.add("hidden"), 2600);
}

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatRichText(text) {
  return escapeHtml(text)
    .replace(/___/g, '<span class="blank-slot">&nbsp;</span>')
    .replace(/\[\[IMG:([a-zA-Z0-9_.-]+)\]\]/g, '<img class="math-img" src="./data/math_media/$1" alt="формула" loading="lazy" />');
}

function formatQuestionText(qText) {
  return formatRichText(qText);
}

function getMasteryLevel(id) {
  return Number(progress.mastery[id]) || 0;
}

function isMastered(id) {
  return getMasteryLevel(id) >= MASTERED_LEVEL;
}

function getTopics() {
  const set = new Set();
  questionBank.forEach(q => set.add(q.topic));
  return Array.from(set);
}

function populateTopicSelects() {
  const topics = getTopics();
  const quizSelect = document.getElementById("topic-select");
  const bankSelect = document.getElementById("bank-topic-filter");
  const prevQuiz = quizSelect.value || "ALL";
  const prevBank = bankSelect.value || "ALL";

  const optsHtml = `<option value="ALL">Все темы (${questionBank.length})</option>` +
    topics.map(t => {
      const count = questionBank.filter(q => q.topic === t).length;
      return `<option value="${escapeHtml(t)}">${escapeHtml(t)} (${count})</option>`;
    }).join("");

  quizSelect.innerHTML = optsHtml;
  bankSelect.innerHTML = optsHtml;
  quizSelect.value = topics.includes(prevQuiz) ? prevQuiz : "ALL";
  bankSelect.value = topics.includes(prevBank) ? prevBank : "ALL";
}

function updateMetricsBar() {
  const acc = progress.answered > 0 ? Math.round((progress.correct / progress.answered) * 100) : 0;
  const mCount = Object.keys(progress.mistakes).length;
  const masteredCount = questionBank.filter(q => isMastered(q.id)).length;

  document.getElementById("stat-mastered").textContent = masteredCount;
  document.getElementById("stat-total-bank").textContent = `/ ${questionBank.length}`;
  document.getElementById("stat-answered").textContent = progress.answered;
  document.getElementById("stat-accuracy").textContent = acc + "%";
  document.getElementById("stat-streak").textContent = progress.streak;
  document.getElementById("stat-best-streak").textContent = `(${progress.bestStreak})`;
  document.getElementById("stat-mistakes").textContent = mCount;

  const badge = document.getElementById("nav-mistakes-badge");
  if (mCount > 0) {
    badge.textContent = mCount;
    badge.classList.remove("hidden");
  } else {
    badge.classList.add("hidden");
  }
}

// --- Exam Timer ---
function stopExamTimer() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
  document.getElementById("exam-timer-badge").classList.add("hidden");
}

function updateTimerDisplay() {
  const badge = document.getElementById("exam-timer-badge");
  const m = String(Math.floor(session.remainingSec / 60)).padStart(2, "0");
  const s = String(session.remainingSec % 60).padStart(2, "0");
  badge.textContent = `⏱ ${m}:${s}`;
}

function startExamTimer() {
  stopExamTimer();
  if (session.mode !== "exam") return;
  const badge = document.getElementById("exam-timer-badge");
  badge.classList.remove("hidden");
  updateTimerDisplay();
  timerInterval = setInterval(() => {
    if (session.remainingSec > 0) {
      session.remainingSec -= 1;
      updateTimerDisplay();
      if (session.remainingSec % 5 === 0) saveSessionState(true);
    } else {
      stopExamTimer();
      showToast("Время экзамена вышло!");
      renderSummary();
    }
  }, 1000);
}

// --- Session Logic ---
function startSession(overrideMode, overrideTopic) {
  const modeSel = document.getElementById("mode-select");
  const topicSel = document.getElementById("topic-select");
  if (overrideMode) modeSel.value = overrideMode;
  if (overrideTopic) topicSel.value = overrideTopic;

  session.mode = modeSel.value;
  session.topic = topicSel.value;
  session.index = 0;
  session.maxIndex = 0;
  session.history = {};
  session.sessionCorrect = 0;
  session.sessionWrong = 0;
  session.sessionWrongItems = [];
  session.answeredCurrent = false;
  session.remainingSec = EXAM_SECONDS;

  const hideMastered = document.getElementById("hide-mastered-toggle").checked;
  const shuffleQ = document.getElementById("shuffle-questions-toggle").checked;

  let pool = questionBank.slice();
  if (session.topic !== "ALL") {
    pool = pool.filter(q => q.topic === session.topic);
  }

  if (session.mode === "mistakes") {
    const mistakeIds = new Set(Object.keys(progress.mistakes));
    pool = pool.filter(q => mistakeIds.has(q.id));
    if (shuffleQ) pool = shuffle(pool);
  } else if (session.mode === "srs") {
    if (hideMastered) {
      pool = pool.filter(q => !isMastered(q.id));
    }
    const missed = pool.filter(q => progress.mistakes[q.id]);
    const learning = pool.filter(q => !progress.mistakes[q.id] && getMasteryLevel(q.id) > 0 && !isMastered(q.id));
    const unseen = pool.filter(q => !progress.mistakes[q.id] && getMasteryLevel(q.id) === 0);
    const mastered = pool.filter(q => !progress.mistakes[q.id] && isMastered(q.id));
    pool = [
      ...(shuffleQ ? shuffle(missed) : missed),
      ...(shuffleQ ? shuffle(learning) : learning),
      ...(shuffleQ ? shuffle(unseen) : unseen),
      ...(shuffleQ ? shuffle(mastered) : mastered)
    ];
  } else if (session.mode === "exam") {
    pool = shuffle(pool);
    if (pool.length > 25) pool = pool.slice(0, 25);
  } else {
    if (hideMastered) {
      pool = pool.filter(q => !isMastered(q.id));
    }
    if (shuffleQ) pool = shuffle(pool);
  }

  session.queue = pool;
  document.getElementById("summary-card").classList.add("hidden");
  document.getElementById("question-card").classList.remove("hidden");
  updateMobileFilterSummary();
  saveSessionState();
  startExamTimer();
  renderCurrentQuestion();
}

function renderCurrentQuestion() {
  const qCard = document.getElementById("question-card");
  const sumCard = document.getElementById("summary-card");
  const total = session.queue.length;

  if (total === 0) {
    stopExamTimer();
    qCard.classList.remove("hidden");
    sumCard.classList.add("hidden");
    document.getElementById("q-topic-badge").textContent = "Готово";
    document.getElementById("q-page-badge").textContent = "—";
    document.getElementById("q-mastery-badge").textContent = "—";
    document.getElementById("q-bug-badge").classList.add("hidden");
    document.getElementById("q-text").textContent =
      session.mode === "mistakes"
        ? "Ошибок по выбранному фильтру нет. Переключитесь на «Интервальное повторение» или «Экзамен»."
        : "Все вопросы в этой теме уже выучены! Снимите галочку «Скрывать выученные», чтобы повторить их снова.";
    document.getElementById("q-options").innerHTML = "";
    document.getElementById("q-feedback").classList.add("hidden");
    document.getElementById("next-btn").disabled = true;
    document.getElementById("skip-btn").disabled = true;
    const prevBtnEmpty = document.getElementById("prev-btn");
    if (prevBtnEmpty) prevBtnEmpty.disabled = true;
    document.getElementById("session-progress-label").textContent = "0 из 0";
    document.getElementById("session-progress-bar").style.width = "0%";
    return;
  }

  if (session.index >= total) {
    renderSummary();
    return;
  }

  const item = session.queue[session.index];
  session.answeredCurrent = false;

  document.getElementById("session-progress-label").textContent = `Вопрос ${session.index + 1} из ${total}`;
  document.getElementById("session-score-label").textContent = `Сессия: ${session.sessionCorrect} верно · ${session.sessionWrong} ошибок`;
  document.getElementById("session-progress-bar").style.width = `${Math.round((session.index / total) * 100)}%`;

  document.getElementById("q-topic-badge").textContent = item.topic;
  document.getElementById("q-page-badge").textContent = item.page ? `Стр. ${item.page}` : "Импорт";
  document.getElementById("q-bug-badge").classList.toggle("hidden", !item.bug);

  const lvl = getMasteryLevel(item.id);
  const mBadge = document.getElementById("q-mastery-badge");
  if (lvl >= MASTERED_LEVEL) {
    mBadge.textContent = "Выучено ✓";
    mBadge.className = "px-2 py-1 rounded-full text-xs font-semibold bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300";
  } else if (lvl > 0) {
    mBadge.textContent = `Закрепление ${lvl}/${MASTERED_LEVEL}`;
    mBadge.className = "px-2 py-1 rounded-full text-xs font-medium bg-sky-100 dark:bg-sky-900/50 text-sky-700 dark:text-sky-300";
  } else {
    mBadge.textContent = progress.mistakes[item.id] ? "Была ошибка" : "Новый";
    mBadge.className = progress.mistakes[item.id]
      ? "px-2 py-1 rounded-full text-xs font-semibold bg-rose-100 dark:bg-rose-900/50 text-rose-700 dark:text-rose-300"
      : "px-2 py-1 rounded-full text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300";
  }

  document.getElementById("q-text").innerHTML = formatQuestionText(item.q);

  const shouldShuffleOpts = document.getElementById("shuffle-options-toggle").checked;
  const mapped = item.options.map((text, idx) => ({ text, isCorrect: idx === 0 }));
  session.currentOptions = shouldShuffleOpts ? shuffle(mapped) : mapped;

  document.getElementById("q-options").innerHTML = session.currentOptions.map((opt, i) => `
    <button type="button" data-opt-index="${i}" class="option-btn w-full text-left px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 hover:border-indigo-400 dark:hover:border-indigo-500 hover:bg-indigo-50/40 dark:hover:bg-indigo-950/40 flex items-center justify-between gap-3 text-sm sm:text-base font-medium text-slate-800 dark:text-slate-100">
      <span class="flex items-center gap-3">
        <span class="kbd-hint">${i + 1}</span>
        <span>${formatRichText(opt.text)}</span>
      </span>
      <span class="opt-icon text-sm font-bold"></span>
    </button>
  `).join("");

  const feedback = document.getElementById("q-feedback");
  const prevBtn = document.getElementById("prev-btn");
  const nextBtn = document.getElementById("next-btn");
  const skipBtn = document.getElementById("skip-btn");

  if (prevBtn) prevBtn.disabled = session.index <= 0;
  nextBtn.textContent = session.index === total - 1 ? "Показать итог →" : "Следующий вопрос →";

  const histEntry = session.history && session.history[item.id];
  const isReviewMode = Boolean(histEntry) || session.index < (session.maxIndex || 0);

  if (isReviewMode) {
    session.answeredCurrent = true;
    const correctText = item.options[0];
    const mistakeInfo = progress.mistakes[item.id];
    const chosenText = histEntry ? histEntry.chosenText : (mistakeInfo ? mistakeInfo.lastWrong : null);
    const isRight = histEntry ? Boolean(histEntry.isRight) : !mistakeInfo;

    const buttons = document.querySelectorAll("#q-options button");
    buttons.forEach((btn, idx) => {
      btn.disabled = true;
      const opt = session.currentOptions[idx];
      const icon = btn.querySelector(".opt-icon");
      if (session.mode === "exam") {
        if (chosenText && opt.text === chosenText) {
          btn.classList.remove("border-slate-200", "dark:border-slate-700", "bg-white", "dark:bg-slate-800/70");
          btn.classList.add("border-indigo-500", "bg-indigo-50", "dark:bg-indigo-950/70", "text-indigo-900", "dark:text-indigo-200");
          icon.textContent = "Выбрано";
        } else {
          btn.classList.add("opacity-60");
        }
      } else {
        if (opt.isCorrect) {
          btn.classList.remove("border-slate-200", "dark:border-slate-700", "bg-white", "dark:bg-slate-800/70");
          btn.classList.add("border-emerald-500", "bg-emerald-50", "dark:bg-emerald-950/60", "text-emerald-900", "dark:text-emerald-200");
          icon.textContent = "✓";
        } else if (!isRight && chosenText && opt.text === chosenText) {
          btn.classList.remove("border-slate-200", "dark:border-slate-700", "bg-white", "dark:bg-slate-800/70");
          btn.classList.add("border-rose-500", "bg-rose-50", "dark:bg-rose-950/60", "text-rose-900", "dark:text-rose-200");
          icon.textContent = "✕";
        } else {
          btn.classList.add("opacity-55");
        }
      }
    });

    if (session.mode !== "exam") {
      feedback.className = isRight
        ? "mt-5 p-4 rounded-xl border text-sm leading-relaxed bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200"
        : "mt-5 p-4 rounded-xl border text-sm leading-relaxed bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200";
      feedback.innerHTML = isRight
        ? `<div class="font-semibold mb-0.5">Просмотр · Верно</div><div>${escapeHtml(item.tip || "Правильный ключ из базы.")}</div>`
        : `<div class="font-semibold mb-0.5">Просмотр · Ошибка · Ключ в базе: <span class="underline">${escapeHtml(correctText)}</span></div><div>${escapeHtml(item.tip || "Запомните этот вариант из базы.")}</div>`;
    } else {
      feedback.classList.add("hidden");
      feedback.innerHTML = "";
    }

    nextBtn.disabled = false;
    skipBtn.disabled = true;
  } else {
    feedback.classList.add("hidden");
    feedback.innerHTML = "";
    nextBtn.disabled = true;
    skipBtn.disabled = false;
  }
}

function handleAnswer(optIndex) {
  if (session.answeredCurrent || session.index >= session.queue.length) return;
  const chosen = session.currentOptions[optIndex];
  if (!chosen) return;

  session.answeredCurrent = true;
  const item = session.queue[session.index];
  const correctText = item.options[0];
  const isRight = chosen.isCorrect;

  if (!session.history) session.history = {};
  session.history[item.id] = { chosenText: chosen.text, isRight };
  session.maxIndex = Math.max(session.maxIndex || 0, session.index + 1);

  progress.answered += 1;
  if (!progress.topicStats[item.topic]) {
    progress.topicStats[item.topic] = { answered: 0, correct: 0 };
  }
  progress.topicStats[item.topic].answered += 1;

  if (isRight) {
    progress.correct += 1;
    progress.streak += 1;
    if (progress.streak > progress.bestStreak) progress.bestStreak = progress.streak;
    progress.topicStats[item.topic].correct += 1;
    session.sessionCorrect += 1;

    const nextLvl = Math.min(MASTERED_LEVEL, getMasteryLevel(item.id) + 1);
    progress.mastery[item.id] = nextLvl;
    if ((session.mode === "mistakes" || nextLvl >= MASTERED_LEVEL) && progress.mistakes[item.id]) {
      delete progress.mistakes[item.id];
    }
  } else {
    progress.streak = 0;
    session.sessionWrong += 1;
    session.sessionWrongItems.push({ item, chosen: chosen.text, correct: correctText });
    progress.mastery[item.id] = 0;
    if (!progress.mistakes[item.id]) {
      progress.mistakes[item.id] = { count: 0, lastWrong: chosen.text };
    }
    progress.mistakes[item.id].count += 1;
    progress.mistakes[item.id].lastWrong = chosen.text;
  }

  saveProgress();
  updateMetricsBar();
  document.getElementById("session-score-label").textContent = `Сессия: ${session.sessionCorrect} верно · ${session.sessionWrong} ошибок`;

  const buttons = document.querySelectorAll("#q-options button");
  buttons.forEach((btn, idx) => {
    btn.disabled = true;
    const opt = session.currentOptions[idx];
    const icon = btn.querySelector(".opt-icon");
    if (session.mode === "exam") {
      if (idx === optIndex) {
        btn.classList.remove("border-slate-200", "dark:border-slate-700", "bg-white", "dark:bg-slate-800/70");
        btn.classList.add("border-indigo-500", "bg-indigo-50", "dark:bg-indigo-950/70", "text-indigo-900", "dark:text-indigo-200");
        icon.textContent = "Выбрано";
      } else {
        btn.classList.add("opacity-60");
      }
    } else {
      if (opt.isCorrect) {
        btn.classList.remove("border-slate-200", "dark:border-slate-700", "bg-white", "dark:bg-slate-800/70");
        btn.classList.add("border-emerald-500", "bg-emerald-50", "dark:bg-emerald-950/60", "text-emerald-900", "dark:text-emerald-200");
        icon.textContent = "✓";
      } else if (idx === optIndex && !opt.isCorrect) {
        btn.classList.remove("border-slate-200", "dark:border-slate-700", "bg-white", "dark:bg-slate-800/70");
        btn.classList.add("border-rose-500", "bg-rose-50", "dark:bg-rose-950/60", "text-rose-900", "dark:text-rose-200");
        icon.textContent = "✕";
      } else {
        btn.classList.add("opacity-55");
      }
    }
  });

  const fb = document.getElementById("q-feedback");
  if (session.mode !== "exam") {
    fb.className = isRight
      ? "mt-5 p-4 rounded-xl border text-sm leading-relaxed bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200"
      : "mt-5 p-4 rounded-xl border text-sm leading-relaxed bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200";
    fb.innerHTML = isRight
      ? `<div class="font-semibold mb-0.5">Верно!</div><div>${escapeHtml(item.tip || "Правильный ключ из базы.")}</div>`
      : `<div class="font-semibold mb-0.5">Ошибка · Ключ в базе: <span class="underline">${escapeHtml(correctText)}</span></div><div>${escapeHtml(item.tip || "Запомните этот вариант из базы.")}</div>`;
  }

  document.getElementById("next-btn").disabled = false;
  document.getElementById("skip-btn").disabled = true;
}

function prevQuestion() {
  if (session.index > 0) {
    session.maxIndex = Math.max(session.maxIndex || 0, session.index);
    session.index -= 1;
    saveSessionState(true);
    renderCurrentQuestion();
  }
}

function nextQuestion() {
  if (session.index < session.queue.length) {
    session.index += 1;
    session.maxIndex = Math.max(session.maxIndex || 0, session.index);
    saveSessionState();
    renderCurrentQuestion();
  }
}

function skipQuestion() {
  if (session.answeredCurrent || session.queue.length <= 1) return;
  const [skipped] = session.queue.splice(session.index, 1);
  session.queue.push(skipped);
  saveSessionState();
  renderCurrentQuestion();
}

function renderSummary() {
  stopExamTimer();
  clearSavedSession();
  document.getElementById("question-card").classList.add("hidden");
  const card = document.getElementById("summary-card");
  card.classList.remove("hidden");

  const total = session.sessionCorrect + session.sessionWrong;
  const pct = total > 0 ? Math.round((session.sessionCorrect / total) * 100) : 0;
  document.getElementById("session-progress-bar").style.width = "100%";
  document.getElementById("summary-percent").textContent = pct + "%";
  document.getElementById("summary-title").textContent =
    pct >= 85 ? "Отличный результат!" : pct >= 60 ? "Неплохо, но есть пробелы" : "Нужно ещё потренироваться";
  document.getElementById("summary-desc").textContent =
    `Верно: ${session.sessionCorrect} из ${total} · Ошибок: ${session.sessionWrong}`;

  const wrongBox = document.getElementById("summary-wrong-list");
  const retryBtn = document.getElementById("summary-retry-mistakes-btn");
  if (session.sessionWrongItems.length > 0) {
    wrongBox.classList.remove("hidden");
    retryBtn.classList.remove("hidden");
    wrongBox.innerHTML = `<div class="text-xs font-semibold uppercase text-slate-500 dark:text-slate-400 mb-1">Разбор ошибок этой сессии:</div>` +
      session.sessionWrongItems.map(w => `
        <div class="p-3.5 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50/50 dark:bg-rose-950/30 text-sm">
          <div class="font-medium text-slate-900 dark:text-white">${formatRichText(w.item.q)}</div>
          <div class="mt-1 text-xs flex flex-wrap gap-3">
            <span class="text-rose-700 dark:text-rose-300">Ваш ответ: <b>${escapeHtml(w.chosen)}</b></span>
            <span class="text-emerald-700 dark:text-emerald-300">Ключ: <b>${escapeHtml(w.correct)}</b></span>
          </div>
          <div class="mt-1 text-xs text-slate-600 dark:text-slate-400">${escapeHtml(w.item.tip || "")}</div>
        </div>
      `).join("");
  } else {
    wrongBox.classList.add("hidden");
    retryBtn.classList.add("hidden");
  }
}

// --- Mistakes Tab ---
function renderMistakesTab() {
  const list = document.getElementById("mistakes-list");
  const entries = Object.entries(progress.mistakes)
    .map(([id, info]) => ({ item: questionBank.find(q => q.id === id), info }))
    .filter(e => Boolean(e.item))
    .sort((a, b) => b.info.count - a.info.count);

  document.getElementById("drill-mistakes-btn").disabled = entries.length === 0;

  if (entries.length === 0) {
    list.innerHTML = `<div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500 dark:text-slate-400">Список ошибок пуст. Все пройденные вопросы решены без промахов.</div>`;
    return;
  }

  list.innerHTML = entries.map(({ item, info }) => `
    <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row sm:items-start justify-between gap-3">
      <div class="space-y-1.5">
        <div class="flex flex-wrap items-center gap-2">
          <span class="px-2 py-0.5 rounded-full text-xs font-semibold bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300">${escapeHtml(item.topic)}</span>
          <span class="px-2 py-0.5 rounded-full text-xs font-semibold bg-rose-100 dark:bg-rose-900/60 text-rose-700 dark:text-rose-300">Ошибок: ${info.count}</span>
          ${item.bug ? '<span class="px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200">Опечатка в базе</span>' : ''}
        </div>
        <div class="text-sm sm:text-base font-semibold text-slate-900 dark:text-white">${formatRichText(item.q)}</div>
        <div class="text-xs flex flex-wrap gap-4">
          <span class="text-rose-600 dark:text-rose-400">Последний промах: <b>${formatRichText(info.lastWrong)}</b></span>
          <span class="text-emerald-700 dark:text-emerald-400">Правильный ключ: <b>${formatRichText(item.options[0])}</b></span>
        </div>
        <div class="text-xs text-slate-600 dark:text-slate-400">${escapeHtml(item.tip || "")}</div>
      </div>
      <button type="button" data-remove-mistake="${escapeHtml(item.id)}" class="shrink-0 self-start px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">Убрать</button>
    </div>
  `).join("");
}

// --- Stats Tab ---
function renderStatsTab() {
  const topics = getTopics();
  const tbody = document.getElementById("stats-table-body");
  const labels = [];
  const accData = [];
  const bgColors = [];

  tbody.innerHTML = topics.map(t => {
    const inTopic = questionBank.filter(q => q.topic === t);
    const masteredInTopic = inTopic.filter(q => isMastered(q.id)).length;
    const st = progress.topicStats[t] || { answered: 0, correct: 0 };
    const wrong = st.answered - st.correct;
    const acc = st.answered > 0 ? Math.round((st.correct / st.answered) * 100) : 0;

    labels.push(t);
    accData.push(acc);
    bgColors.push(st.answered === 0 ? "#94a3b8" : acc >= 80 ? "#10b981" : acc >= 55 ? "#f59e0b" : "#f43f5e");

    return `
      <tr class="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
        <td class="py-2.5 pr-3 font-medium text-slate-800 dark:text-slate-200">${escapeHtml(t)}</td>
        <td class="py-2.5 px-2 text-right text-indigo-600 dark:text-indigo-400 font-medium">${masteredInTopic} / ${inTopic.length}</td>
        <td class="py-2.5 px-2 text-right text-slate-800 dark:text-slate-200">${st.answered}</td>
        <td class="py-2.5 px-2 text-right ${wrong > 0 ? 'text-rose-600 dark:text-rose-400 font-semibold' : 'text-slate-400'}">${wrong}</td>
        <td class="py-2.5 px-2 text-right font-semibold ${st.answered === 0 ? 'text-slate-400' : acc >= 80 ? 'text-emerald-600 dark:text-emerald-400' : acc >= 55 ? 'text-amber-600 dark:text-amber-400' : 'text-rose-600 dark:text-rose-400'}">${st.answered > 0 ? acc + '%' : '—'}</td>
        <td class="py-2.5 pl-3 text-right">
          <button type="button" data-drill-topic="${escapeHtml(t)}" class="px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950 hover:bg-indigo-100 dark:hover:bg-indigo-900 text-indigo-700 dark:text-indigo-300 text-xs font-semibold transition">Тренировать</button>
        </td>
      </tr>
    `;
  }).join("");

  const isDark = document.documentElement.classList.contains("dark");
  const textColor = isDark ? "#cbd5e1" : "#334155";
  const gridColor = isDark ? "#1e293b" : "#f1f5f9";

  const ctx = document.getElementById("topic-chart");
  if (topicChart) topicChart.destroy();
  topicChart = new Chart(ctx, {
    type: "bar",
    data: {
      labels,
      datasets: [{
        label: "Точность (%)",
        data: accData,
        backgroundColor: bgColors,
        borderRadius: 6,
        maxBarThickness: 26
      }]
    },
    options: {
      indexAxis: "y",
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        x: { min: 0, max: 100, ticks: { color: textColor, callback: v => v + "%" }, grid: { color: gridColor } },
        y: { grid: { display: false }, ticks: { color: textColor, font: { size: 11 } } }
      },
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: c => `Точность: ${c.raw}%` } }
      }
    }
  });
}

// --- Bank Tab & Parser ---
function renderBankTab() {
  const query = (document.getElementById("bank-search").value || "").trim().toLowerCase();
  const topic = document.getElementById("bank-topic-filter").value;
  const showAns = document.getElementById("bank-show-answers").checked;

  const filtered = questionBank.filter(q => {
    if (topic !== "ALL" && q.topic !== topic) return false;
    if (query) {
      const hay = (q.q + " " + q.options.join(" ") + " " + (q.tip || "")).toLowerCase();
      return hay.includes(query);
    }
    return true;
  });

  document.getElementById("bank-count-label").textContent = `Показано вопросов: ${filtered.length} из ${questionBank.length}`;
  const list = document.getElementById("bank-list");
  if (filtered.length === 0) {
    list.innerHTML = `<div class="p-6 text-center text-sm text-slate-500 dark:text-slate-400">Ничего не найдено по запросу.</div>`;
    return;
  }

  list.innerHTML = filtered.map((q, idx) => {
    const mastered = isMastered(q.id);
    return `
      <div class="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 text-sm space-y-1.5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <span class="text-xs font-semibold text-indigo-700 dark:text-indigo-400">${idx + 1}. ${escapeHtml(q.topic)}</span>
            ${mastered ? '<span class="px-1.5 py-0.5 rounded text-[11px] font-semibold bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300">Выучено</span>' : ''}
          </div>
          <span class="text-xs text-slate-400">${q.page ? 'Стр. ' + q.page : 'Импорт'}</span>
        </div>
        <div class="font-medium text-slate-900 dark:text-white">${formatRichText(q.q)}</div>
        ${showAns ? `<div class="text-xs text-emerald-700 dark:text-emerald-400">Ключ: <b>${formatRichText(q.options[0])}</b> <span class="text-slate-400">· ${q.options.slice(1).map(formatRichText).join(", ")}</span></div><div class="text-xs text-slate-500 dark:text-slate-400">${escapeHtml(q.tip || "")}</div>` : ""}
      </div>
    `;
  }).join("");
}

function parsePlatonusText(raw) {
  const blocks = raw.split(/<question>/i).slice(1);
  const parsed = [];
  blocks.forEach((blk, idx) => {
    const parts = blk.split(/<variant>/i);
    if (parts.length < 3) return;
    const qHead = parts[0].replace(/\s+/g, " ").trim();
    const opts = parts.slice(1).map(v => v.replace(/\s+/g, " ").trim()).filter(Boolean);
    if (opts.length < 2) return;
    parsed.push({
      id: "imp_" + (idx + 1),
      topic: "Импортированные",
      page: null,
      q: qHead || `Вопрос #${idx + 1}`,
      options: opts.slice(0, 5),
      tip: "Импортированный вопрос (первый вариант в файле — ключ)."
    });
  });
  return parsed;
}

// --- Navigation ---
function switchTab(tabName) {
  ["quiz", "mistakes", "stats", "bank"].forEach(t => {
    document.getElementById("tab-" + t).classList.toggle("hidden", t !== tabName);
  });
  document.querySelectorAll(".nav-tab").forEach(btn => {
    const active = btn.dataset.tab === tabName;
    btn.classList.toggle("bg-white", active);
    btn.classList.toggle("dark:bg-slate-900", active);
    btn.classList.toggle("text-indigo-700", active);
    btn.classList.toggle("dark:text-indigo-400", active);
    btn.classList.toggle("shadow-sm", active);
    btn.classList.toggle("text-slate-600", !active);
    btn.classList.toggle("dark:text-slate-300", !active);
  });
  if (tabName === "mistakes") renderMistakesTab();
  if (tabName === "stats") renderStatsTab();
  if (tabName === "bank") renderBankTab();
}

// --- Bind Events ---
function bindEvents() {
  document.querySelectorAll(".nav-tab").forEach(btn => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  const toggleTheme = () => applyTheme(!document.documentElement.classList.contains("dark"));
  document.getElementById("theme-toggle-btn").addEventListener("click", toggleTheme);
  document.getElementById("theme-toggle-desktop").addEventListener("click", toggleTheme);

  document.getElementById("topic-select").addEventListener("change", () => startSession());
  document.getElementById("mode-select").addEventListener("change", () => startSession());
  document.getElementById("hide-mastered-toggle").addEventListener("change", () => startSession());
  document.getElementById("shuffle-options-toggle").addEventListener("change", () => startSession());
  document.getElementById("shuffle-questions-toggle").addEventListener("change", () => startSession());
  document.getElementById("restart-session-btn").addEventListener("click", () => {
    clearSavedSession();
    startSession();
    showToast("Сессия обновлена");
  });

  document.getElementById("q-options").addEventListener("click", e => {
    const btn = e.target.closest("button[data-opt-index]");
    if (!btn || btn.disabled) return;
    handleAnswer(Number(btn.dataset.optIndex));
  });

  const prevBtn = document.getElementById("prev-btn");
  if (prevBtn) prevBtn.addEventListener("click", prevQuestion);
  document.getElementById("next-btn").addEventListener("click", nextQuestion);
  document.getElementById("skip-btn").addEventListener("click", skipQuestion);
  document.getElementById("summary-restart-btn").addEventListener("click", () => startSession());
  document.getElementById("summary-retry-mistakes-btn").addEventListener("click", () => startSession("mistakes", "ALL"));

  document.getElementById("drill-mistakes-btn").addEventListener("click", () => {
    switchTab("quiz");
    startSession("mistakes", "ALL");
  });

  document.getElementById("clear-mistakes-btn").addEventListener("click", () => {
    progress.mistakes = {};
    saveProgress();
    updateMetricsBar();
    renderMistakesTab();
    showToast("Список ошибок очищен");
  });

  document.getElementById("mistakes-list").addEventListener("click", e => {
    const btn = e.target.closest("button[data-remove-mistake]");
    if (!btn) return;
    delete progress.mistakes[btn.dataset.removeMistake];
    saveProgress();
    updateMetricsBar();
    renderMistakesTab();
  });

  document.getElementById("stats-table-body").addEventListener("click", e => {
    const btn = e.target.closest("button[data-drill-topic]");
    if (!btn) return;
    switchTab("quiz");
    startSession("srs", btn.dataset.drillTopic);
  });

  // Export / Import Progress JSON
  document.getElementById("export-progress-btn").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(progress, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const safeName = getActiveUser().name.replace(/[^a-zA-Zа-яА-Я0-9_-]+/g, "_");
    a.download = `english-exam-progress-${safeName}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast("Прогресс сохранён в JSON");
  });

  document.getElementById("import-progress-file").addEventListener("change", e => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!parsed || typeof parsed !== "object") throw new Error("bad");
        progress = {
          answered: Number(parsed.answered) || 0,
          correct: Number(parsed.correct) || 0,
          streak: Number(parsed.streak) || 0,
          bestStreak: Number(parsed.bestStreak) || 0,
          mistakes: parsed.mistakes || {},
          mastery: parsed.mastery || {},
          topicStats: parsed.topicStats || {}
        };
        saveProgress();
        updateMetricsBar();
        renderStatsTab();
        showToast("Прогресс загружен из файла");
      } catch (_) {
        showToast("Неверный формат JSON-файла");
      }
      e.target.value = "";
    };
    reader.readAsText(file);
  });

  // Users modal
  const openUsersModal = () => {
    updateCloudUI();
    renderUsersModal();
    document.getElementById("users-modal").classList.remove("hidden");
  };
  document.getElementById("open-users-btn").addEventListener("click", openUsersModal);
  const mobileUserBtn = document.getElementById("open-users-mobile-btn");
  if (mobileUserBtn) mobileUserBtn.addEventListener("click", openUsersModal);

  const toggleFiltersBtn = document.getElementById("toggle-filters-btn");
  if (toggleFiltersBtn) {
    toggleFiltersBtn.addEventListener("click", () => {
      const box = document.getElementById("filters-collapsible");
      const arrow = document.getElementById("toggle-filters-arrow");
      const isHidden = box.classList.toggle("hidden");
      box.classList.toggle("flex", !isHidden);
      toggleFiltersBtn.setAttribute("aria-expanded", String(!isHidden));
      if (arrow) arrow.textContent = isHidden ? "▾" : "▴";
    });
  }
  document.getElementById("auth-mode-login").addEventListener("click", () => setAuthFormMode("login"));
  document.getElementById("auth-mode-register").addEventListener("click", () => setAuthFormMode("register"));
  document.getElementById("cloud-auth-form").addEventListener("submit", handleCloudAuthSubmit);
  document.getElementById("cloud-sync-now-btn").addEventListener("click", async () => {
    await pullProgressFromCloud({ forcePush: true });
    await pushProgressToCloud(false);
  });
  document.getElementById("cloud-logout-btn").addEventListener("click", handleCloudLogout);
  document.getElementById("close-users-modal-btn").addEventListener("click", () => {
    document.getElementById("users-modal").classList.add("hidden");
  });
  document.getElementById("users-list").addEventListener("click", e => {
    const delBtn = e.target.closest("button[data-delete-user]");
    if (delBtn) {
      deleteUser(delBtn.dataset.deleteUser);
      return;
    }
    const selBtn = e.target.closest("button[data-select-user]");
    if (selBtn) {
      switchUser(selBtn.dataset.selectUser);
    }
  });
  document.getElementById("add-user-form").addEventListener("submit", e => {
    e.preventDefault();
    const inp = document.getElementById("new-user-name");
    const val = inp.value.trim();
    if (!val) return;
    inp.value = "";
    addUser(val);
  });

  // Reset modal
  document.getElementById("open-reset-modal-btn").addEventListener("click", () => {
    document.getElementById("reset-modal").classList.remove("hidden");
  });
  document.getElementById("cancel-reset-btn").addEventListener("click", () => {
    document.getElementById("reset-modal").classList.add("hidden");
  });
  document.getElementById("confirm-reset-btn").addEventListener("click", async () => {
    progress = { answered: 0, correct: 0, streak: 0, bestStreak: 0, mistakes: {}, mastery: {}, topicStats: {} };
    saveProgress(true);
    clearSavedSession();
    updateMetricsBar();
    renderStatsTab();
    document.getElementById("reset-modal").classList.add("hidden");
    await pushProgressToCloud(true);
    showToast("Прогресс сброшен");
  });

  // Bank & Import
  document.getElementById("bank-search").addEventListener("input", renderBankTab);
  document.getElementById("bank-topic-filter").addEventListener("change", renderBankTab);
  document.getElementById("bank-show-answers").addEventListener("change", renderBankTab);

  document.getElementById("import-txt-file").addEventListener("change", e => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      document.getElementById("import-textarea").value = String(reader.result || "");
      document.getElementById("import-btn").click();
      e.target.value = "";
    };
    reader.readAsText(file);
  });

  document.getElementById("import-btn").addEventListener("click", () => {
    const raw = document.getElementById("import-textarea").value;
    const status = document.getElementById("import-status");
    const imported = parsePlatonusText(raw);
    if (imported.length === 0) {
      status.textContent = "Не найдено блоков <question> и <variant>. Проверьте формат текста.";
      status.className = "text-xs text-rose-600 font-medium";
      return;
    }
    questionBank = imported;
    isCustomBank = true;
    document.getElementById("restore-default-bank-btn").classList.remove("hidden");
    document.getElementById("bank-subtitle").textContent = `Загружена пользовательская база (${questionBank.length} вопр.)`;
    status.textContent = `Загружено вопросов: ${imported.length}`;
    status.className = "text-xs text-emerald-600 font-medium";
    populateTopicSelects();
    updateMetricsBar();
    renderBankTab();
    startSession("srs", "ALL");
    showToast(`Импортировано ${imported.length} вопросов`);
  });

  document.getElementById("restore-default-bank-btn").addEventListener("click", () => {
    questionBank = defaultQuestions.map(q => ({ ...q }));
    isCustomBank = false;
    document.getElementById("restore-default-bank-btn").classList.add("hidden");
    document.getElementById("bank-subtitle").textContent = `Полная база: ${questionBank.length} вопросов · интервальное повторение и сохранение прогресса`;
    populateTopicSelects();
    updateMetricsBar();
    renderBankTab();
    startSession("srs", "ALL");
    showToast("Восстановлена база из 500 вопросов");
  });

  // Keyboard shortcuts
  document.addEventListener("keydown", e => {
    const quizVisible = !document.getElementById("tab-quiz").classList.contains("hidden");
    const summaryVisible = !document.getElementById("summary-card").classList.contains("hidden");
    const tag = (e.target && e.target.tagName) || "";
    if (!quizVisible || summaryVisible || tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

    if (e.key >= "1" && e.key <= "5" && !session.answeredCurrent) {
      const idx = Number(e.key) - 1;
      if (idx < session.currentOptions.length) handleAnswer(idx);
    } else if (e.key === "ArrowLeft" && session.index > 0) {
      e.preventDefault();
      prevQuestion();
    } else if (e.key === "ArrowRight" && session.answeredCurrent) {
      e.preventDefault();
      nextQuestion();
    } else if ((e.key === "Enter" || e.key === " ") && session.answeredCurrent) {
      e.preventDefault();
      nextQuestion();
    }
  });
}

// --- Bootstrap ---
async function initApp() {
  initTheme();
  initAppwriteClient();
  loadUsersState();
  renderUserHeader();
  loadProgress();
  bindEvents();
  updateCloudUI();

  if (Array.isArray(window.EMBEDDED_QUESTIONS) && window.EMBEDDED_QUESTIONS.length > 0) {
    defaultQuestions = window.EMBEDDED_QUESTIONS;
  } else {
    try {
      const res = await fetch("./data/questions.json");
      if (!res.ok) throw new Error("HTTP " + res.status);
      defaultQuestions = await res.json();
    } catch (_) {
      document.getElementById("q-text").textContent =
        "Не удалось загрузить data/questions.json. Запустите сайт через GitHub Pages или локальный сервер (python3 -m http.server 8000).";
      return;
    }
  }

  questionBank = defaultQuestions.map(q => ({ ...q }));
  populateTopicSelects();
  updateMetricsBar();

  if (typeof renderSubjectSwitcher === "function") renderSubjectSwitcher();
  if (typeof bindCardsEvents === "function") bindCardsEvents();
  if (typeof bindAiTutorEvents === "function") bindAiTutorEvents();

  if (typeof restoreActiveSubject === "function") {
    const restored = restoreActiveSubject();
    if (restored && restored !== "english") {
      await checkCloudSession();
      await switchSubject(restored, true);
      return;
    }
  }

  await checkCloudSession();

  if (!cloudSessionRestored) {
    if (restoreSessionState()) {
      startExamTimer();
      renderCurrentQuestion();
    } else {
      startSession("srs", "ALL");
    }
  }
}

initApp();
