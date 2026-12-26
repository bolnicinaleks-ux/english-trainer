// Standalone AI Exam Prep Web App (ai.html)
// Uses the same Appwrite project, TablesDB (`exam_trainer/user_progress`),
// `localStorage` keys, and `ai-tutor` Appwrite Function as index.html.
// Zero API keys touch the browser.

(function () {
  "use strict";

  const THEME_KEY = "eng_exam_trainer_theme";
  const USERS_KEY = "eng_exam_trainer_users_v1";
  const ACTIVE_SUBJECT_KEY = "eng_exam_trainer_active_subject_v1";

  const AI_SUBJECTS = [
    { id: "history_kz_exam", label: "История Казахстана (90 вопросов, 2026)", short: "История 90", file: "./data/history_kz_exam.json" },
    { id: "history_kz", label: "История РК (РК 1–2, 85 вопр.)", short: "История РК", file: "./data/history_kz.json" },
    { id: "kazakh", label: "Казахский язык B1 (25 билетов)", short: "Казахский B1", file: "./data/kazakh_tickets.json" },
    { id: "acad_writing", label: "Академическое письмо (75 вопр.)", short: "Академ. письмо", file: "./data/acad_writing.json" },
    { id: "sociology", label: "Социология (84 вопр., 13 лекций)", short: "Социология", file: "./data/sociology.json" }
  ];

  const AI_MODES = {
    oral_exam: {
      label: "🎓 Устный экзамен",
      emptyTitle: "Режим устного экзамена",
      emptyHint: "ИИ задаст вопрос по билету, оценит ответ от 0 до 10, выделит пропущенные даты и имена и предложит сохранить оценку прямо в билет.",
      startPrompt: "Начни устный экзамен по этому билету: задай первый короткий вопрос по главной части, без подсказок и готового ответа.",
      startBtn: "▶ Начать опрос"
    },
    blitz: {
      label: "⚡ Блиц",
      emptyTitle: "Режим блиц-опроса",
      emptyHint: "Быстрая серия из 5 коротких вопросов на ключевые даты, личности и термины по этому вопросу.",
      startPrompt: "Запусти блиц по этому билету: задай первый быстрый вопрос на ключевую дату, имя или термин.",
      startBtn: "⚡ Начать блиц"
    },
    coach: {
      label: "🧭 С нуля",
      emptyTitle: "Разбор с нуля",
      emptyHint: "Незнакомый вопрос? ИИ объяснит суть простыми словами в 3 блока и задаст проверочный вопрос.",
      startPrompt: "Я пока плохо знаю этот вопрос. Объясни его с нуля простым языком: суть, ключевые даты/личности и один простой вопрос на понимание.",
      startBtn: "🧭 Разобрать с нуля"
    },
    cheat_sheet: {
      label: "📄 Шпаргалка",
      emptyTitle: "Экзаменационная шпаргалка",
      emptyHint: "Готовый структурированный план ответа — можно в 1 клик сохранить прямо в конспект билета.",
      startPrompt: "Составь структурированную шпаргалку по этому вопросу: главный тезис, ключевые даты, личности/термины, причины и итог.",
      startBtn: "📄 Сгенерировать"
    }
  };

  // Appwrite clients
  let appwriteClient = null;
  let appwriteAccount = null;
  let appwriteTablesDB = null;
  let appwriteFunctions = null;
  let cloudUser = null;

  let access = {
    checked: false,
    isAdmin: false,
    hasAiAccess: false,
    labels: [],
    error: ""
  };

  // App state
  let activeSubjectId = "history_kz_exam";
  let subjectCache = {};
  let allItems = [];
  let filteredItems = [];
  let activeCardId = null;
  let filterStatus = "ALL";
  let searchQuery = "";
  let currentMode = "oral_exam";
  let cardsProgress = { ratings: {}, notes: {}, updatedAt: 0 };
  let chatsByCard = {}; // `${subjectId}:${cardId}` -> [{ role, content, mode?, provider?, model?, evaluation?, isError?, appliedRate?, savedToNotes? }]
  let scoresByCard = {}; // `${subjectId}:${cardId}` -> number (last score 0..10)
  let sessionStats = { practicedIds: new Set(), scores: [] };
  let isBusy = false;
  let ticketExpanded = true;
  let notesSaveTimer = null;
  let cloudSyncTimer = null;
  let gateAuthMode = "login";
  let modalAuthMode = "login";

  // Voice state
  let speechRec = null;
  let voiceListening = false;
  let voiceBaseText = "";

  // --- Helpers ---
  function $(id) {
    return document.getElementById(id);
  }

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function showToast(msg) {
    const el = $("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(el._timer);
    el._timer = setTimeout(() => el.classList.add("hidden"), 2600);
  }

  function getActiveLocalUid() {
    try {
      const raw = localStorage.getItem(USERS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.activeId) return parsed.activeId;
      }
    } catch (_) {}
    return "u_default";
  }

  function getSubjectProgressKey(sid) {
    return `eng_exam_trainer_v2_u_${getActiveLocalUid()}_s_${sid || activeSubjectId}`;
  }

  function getSubjectMeta(sid) {
    return AI_SUBJECTS.find(s => s.id === (sid || activeSubjectId)) || AI_SUBJECTS[0];
  }

  function getActiveItem() {
    return allItems.find(it => it.id === activeCardId) || null;
  }

  function chatKey(sid, cardId) {
    return `${sid || activeSubjectId}:${cardId}`;
  }

  function getInitials(name) {
    const parts = String(name || "?").trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return String(name || "?").trim().slice(0, 2).toUpperCase();
  }

  function formatSyncTime() {
    return new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  }

  function getSrsFromScore(score) {
    if (score >= 8) return "known";
    if (score >= 5) return "medium";
    return "hard";
  }

  function formatSrsLabel(rate) {
    if (rate === "known") return "Знаю ✓";
    if (rate === "medium") return "Плаваю";
    if (rate === "hard") return "Не знаю";
    return "Не учил";
  }

  function formatInlineMd(escaped) {
    return escaped
      .replace(/`([^`\n]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
      .replace(/__([^_\n]+)__/g, "<strong>$1</strong>")
      .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>");
  }

  function formatMarkdown(raw) {
    const lines = escapeHtml(raw || "").split(/\r?\n/);
    const out = [];
    let listType = null;

    const closeList = () => {
      if (listType) {
        out.push(`</${listType}>`);
        listType = null;
      }
    };

    for (let i = 0; i < lines.length; i++) {
      const t = lines[i].trim();
      if (!t) {
        closeList();
        continue;
      }
      const h = t.match(/^#{1,4}\s+(.+)$/);
      if (h) {
        closeList();
        out.push(`<h4>${formatInlineMd(h[1])}</h4>`);
        continue;
      }
      const ul = t.match(/^[-•*]\s+(.+)$/);
      if (ul) {
        if (listType !== "ul") {
          closeList();
          out.push("<ul>");
          listType = "ul";
        }
        out.push(`<li>${formatInlineMd(ul[1])}</li>`);
        continue;
      }
      const ol = t.match(/^\d+[.)]\s+(.+)$/);
      if (ol) {
        if (listType !== "ol") {
          closeList();
          out.push("<ol>");
          listType = "ol";
        }
        out.push(`<li>${formatInlineMd(ol[1])}</li>`);
        continue;
      }
      closeList();
      out.push(`<p>${formatInlineMd(t)}</p>`);
    }
    closeList();
    return out.join("");
  }

  // --- Theme ---
  function applyTheme(dark) {
    document.documentElement.classList.toggle("dark", dark);
    const btn = $("theme-btn");
    if (btn) btn.textContent = dark ? "☀️" : "🌙";
    try {
      localStorage.setItem(THEME_KEY, dark ? "dark" : "light");
    } catch (_) {}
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

  // --- Appwrite init ---
  function isAppwriteConfigured() {
    const cfg = window.APPWRITE_CONFIG;
    return Boolean(cfg && cfg.endpoint && cfg.projectId && typeof window.Appwrite !== "undefined");
  }

  function isTablesDbConfigured() {
    const cfg = window.APPWRITE_CONFIG;
    return Boolean(isAppwriteConfigured() && cfg.databaseId && cfg.progressTableId && typeof Appwrite.TablesDB === "function");
  }

  function initAppwrite() {
    if (!isAppwriteConfigured()) return false;
    try {
      const cfg = window.APPWRITE_CONFIG;
      appwriteClient = new Appwrite.Client()
        .setEndpoint(cfg.endpoint.trim())
        .setProject(cfg.projectId.trim());
      appwriteAccount = new Appwrite.Account(appwriteClient);
      appwriteTablesDB = isTablesDbConfigured() ? new Appwrite.TablesDB(appwriteClient) : null;
      appwriteFunctions = typeof Appwrite.Functions === "function" ? new Appwrite.Functions(appwriteClient) : null;
      return true;
    } catch (_) {
      return false;
    }
  }

  function getRowPermissions(userId) {
    if (typeof Appwrite.Permission !== "function" || typeof Appwrite.Role !== "function") return undefined;
    return [
      Appwrite.Permission.read(Appwrite.Role.user(userId)),
      Appwrite.Permission.update(Appwrite.Role.user(userId)),
      Appwrite.Permission.delete(Appwrite.Role.user(userId))
    ];
  }

  // --- Local Progress & Safe Cloud Sync (NEVER overwrites English or other subjects) ---
  function loadLocalProgress(sid) {
    cardsProgress = { ratings: {}, notes: {}, updatedAt: 0 };
    try {
      const raw = localStorage.getItem(getSubjectProgressKey(sid));
      if (raw) {
        const p = JSON.parse(raw);
        if (p && typeof p === "object") {
          cardsProgress = {
            ratings: (p.ratings && typeof p.ratings === "object") ? p.ratings : {},
            notes: (p.notes && typeof p.notes === "object") ? p.notes : {},
            updatedAt: Number(p.updatedAt) || 0
          };
        }
      }
    } catch (_) {}
  }

  function saveLocalProgress(skipCloud) {
    cardsProgress.updatedAt = Date.now();
    try {
      localStorage.setItem(getSubjectProgressKey(activeSubjectId), JSON.stringify(cardsProgress));
    } catch (_) {}
    if (!skipCloud) scheduleCloudSync();
  }

  function mergeCardsObjects(localObj, cloudObj) {
    const l = localObj && typeof localObj === "object" ? localObj : { ratings: {}, notes: {}, updatedAt: 0 };
    const c = cloudObj && typeof cloudObj === "object" ? cloudObj : { ratings: {}, notes: {}, updatedAt: 0 };
    const localNewer = (Number(l.updatedAt) || 0) >= (Number(c.updatedAt) || 0);
    return {
      ratings: localNewer ? { ...(c.ratings || {}), ...(l.ratings || {}) } : { ...(l.ratings || {}), ...(c.ratings || {}) },
      notes: localNewer ? { ...(c.notes || {}), ...(l.notes || {}) } : { ...(l.notes || {}), ...(c.notes || {}) },
      updatedAt: Math.max(Number(l.updatedAt) || 0, Number(c.updatedAt) || 0, Date.now())
    };
  }

  function setSyncStatus(text) {
    const el = $("modal-sync-status");
    if (el) el.textContent = text;
  }

  function scheduleCloudSync() {
    if (!cloudUser || !appwriteTablesDB) return;
    clearTimeout(cloudSyncTimer);
    cloudSyncTimer = setTimeout(() => {
      syncCurrentSubjectToCloud(true);
    }, 1000);
  }

  async function pullAllCardSubjectsFromCloud() {
    if (!cloudUser || !appwriteTablesDB) return;
    const cfg = window.APPWRITE_CONFIG;
    setSyncStatus("Загрузка из БД...");
    try {
      const row = await appwriteTablesDB.getRow({
        databaseId: cfg.databaseId.trim(),
        tableId: cfg.progressTableId.trim(),
        rowId: cloudUser.$id
      });
      if (row && row.progressJson) {
        const parsed = JSON.parse(row.progressJson);
        const cloudSubjects = (parsed && parsed.subjects && typeof parsed.subjects === "object") ? parsed.subjects : {};
        AI_SUBJECTS.forEach(s => {
          if (!cloudSubjects[s.id]) return;
          let localObj = null;
          try {
            const raw = localStorage.getItem(getSubjectProgressKey(s.id));
            if (raw) localObj = JSON.parse(raw);
          } catch (_) {}
          const merged = mergeCardsObjects(localObj, cloudSubjects[s.id]);
          try {
            localStorage.setItem(getSubjectProgressKey(s.id), JSON.stringify(merged));
          } catch (_) {}
          if (s.id === activeSubjectId) {
            cardsProgress = merged;
          }
        });
        renderSidebarList();
        renderTicketBanner();
      }
      setSyncStatus(`Синхронизировано · ${formatSyncTime()}`);
    } catch (err) {
      if (err && err.code === 404) {
        setSyncStatus("Строка БД ещё не создана");
      } else {
        console.warn("TablesDB pull error:", err);
        setSyncStatus(`Ошибка загрузки: ${(err && err.message) || err}`);
      }
    }
  }

  async function syncCurrentSubjectToCloud(silent) {
    if (!cloudUser || !appwriteTablesDB) return;
    const cfg = window.APPWRITE_CONFIG;
    setSyncStatus("Сохранение в БД...");
    try {
      // ALWAYS read existing row first to preserve English top-level fields, sessionJson, and all other subjects!
      let existingProgress = {};
      let existingSessionJson = "";
      try {
        const row = await appwriteTablesDB.getRow({
          databaseId: cfg.databaseId.trim(),
          tableId: cfg.progressTableId.trim(),
          rowId: cloudUser.$id
        });
        if (row && row.progressJson) {
          const parsed = JSON.parse(row.progressJson);
          if (parsed && typeof parsed === "object") existingProgress = parsed;
        }
        if (row && typeof row.sessionJson === "string") {
          existingSessionJson = row.sessionJson;
        }
      } catch (readErr) {
        if (!(readErr && readErr.code === 404)) throw readErr;
        // Row doesn't exist yet: seed top-level English fields from localStorage if present
        try {
          const engRaw = localStorage.getItem(`eng_exam_trainer_v2_u_${getActiveLocalUid()}`);
          if (engRaw) {
            const eng = JSON.parse(engRaw);
            if (eng && typeof eng === "object") existingProgress = { ...eng };
          }
        } catch (_) {}
      }

      const prevSubjects = (existingProgress.subjects && typeof existingProgress.subjects === "object")
        ? { ...existingProgress.subjects }
        : {};

      // Merge current subject safely (do not drop any other subject or English fields)
      prevSubjects[activeSubjectId] = mergeCardsObjects(cardsProgress, prevSubjects[activeSubjectId]);
      const nextProgress = {
        ...existingProgress,
        subjects: prevSubjects,
        updatedAt: Math.max(Number(existingProgress.updatedAt) || 0, Date.now())
      };

      await appwriteTablesDB.upsertRow({
        databaseId: cfg.databaseId.trim(),
        tableId: cfg.progressTableId.trim(),
        rowId: cloudUser.$id,
        data: {
          progressJson: JSON.stringify(nextProgress),
          sessionJson: existingSessionJson,
          updatedAt: new Date().toISOString()
        },
        permissions: getRowPermissions(cloudUser.$id)
      });

      cardsProgress = prevSubjects[activeSubjectId];
      try {
        localStorage.setItem(getSubjectProgressKey(activeSubjectId), JSON.stringify(cardsProgress));
      } catch (_) {}

      setSyncStatus(`Сохранено в БД · ${formatSyncTime()}`);
      if (!silent) showToast("Конспекты и оценки сохранены в БД");
    } catch (err) {
      console.warn("TablesDB push error:", err);
      const msg = (err && err.message) || "Ошибка БД";
      setSyncStatus(`Ошибка: ${msg}`);
      if (!silent) showToast(`Ошибка сохранения: ${msg}`);
    }
  }

  // --- Appwrite Function calls ---
  async function execAiFunction(payload) {
    if (!appwriteFunctions) throw new Error("Appwrite Functions SDK не инициализирован.");
    const cfg = window.APPWRITE_CONFIG || {};
    const functionId = (cfg.aiFunctionId && String(cfg.aiFunctionId).trim()) || "ai-tutor";
    const exec = await appwriteFunctions.createExecution({
      functionId,
      body: JSON.stringify(payload || {}),
      async: false,
      path: "/",
      method: "POST",
      headers: { "Content-Type": "application/json" }
    });
    const raw = exec.responseBody || "{}";
    let data = null;
    try {
      data = JSON.parse(raw);
    } catch (_) {
      data = { ok: false, error: raw || `HTTP ${exec.responseStatusCode}` };
    }
    if (!data || data.ok === false) {
      const err = new Error((data && data.error) || `Ошибка функции (${exec.responseStatusCode || exec.status})`);
      err.code = data && data.code;
      throw err;
    }
    return data;
  }

  // --- Auth & Access UI ---
  function updateAccountUI() {
    const avatar = $("account-avatar");
    const nameEl = $("account-name");
    const badgeEl = $("account-badge");
    const modalAuth = $("modal-auth-forms");
    const modalIn = $("modal-logged-in");
    const modalName = $("modal-user-name");
    const modalEmail = $("modal-user-email");
    const modalPill = $("modal-access-pill");
    const adminPanel = $("admin-ai-panel");
    const gate = $("access-gate");
    const studioMain = $("studio-main");
    const gateTitle = $("gate-title");
    const gateDesc = $("gate-desc");
    const gateAuthWrap = $("gate-auth-wrap");
    const gateNoAccess = $("gate-no-access-wrap");

    if (!cloudUser) {
      avatar.textContent = "?";
      avatar.style.backgroundColor = "#94a3b8";
      nameEl.textContent = "Войти в аккаунт";
      badgeEl.textContent = "Нужен вход";
      modalAuth.classList.remove("hidden");
      modalIn.classList.add("hidden");
      adminPanel.classList.add("hidden");

      gate.classList.remove("hidden");
      studioMain.classList.add("hidden");
      gateTitle.textContent = "Вход в ИИ-Тренажёр";
      gateDesc.textContent = "Войдите в облачный аккаунт Appwrite, чтобы готовиться по билетам с ИИ-экзаменатором и сохранять оценки.";
      gateAuthWrap.classList.remove("hidden");
      gateNoAccess.classList.add("hidden");
      return;
    }

    const displayName = cloudUser.name || cloudUser.email || "Студент";
    avatar.textContent = getInitials(displayName);
    avatar.style.backgroundColor = access.hasAiAccess ? "#0d9488" : "#f59e0b";
    nameEl.textContent = displayName;

    modalAuth.classList.add("hidden");
    modalIn.classList.remove("hidden");
    modalName.textContent = displayName;
    modalEmail.textContent = cloudUser.email || "";

    if (!access.checked) {
      badgeEl.textContent = "Проверка доступа...";
      modalPill.textContent = "Проверка...";
      modalPill.className = "px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0";
      adminPanel.classList.add("hidden");

      gate.classList.remove("hidden");
      studioMain.classList.add("hidden");
      gateTitle.textContent = "Проверяем доступ...";
      gateDesc.textContent = "Сверяем привилегии вашего аккаунта на сервере Appwrite.";
      gateAuthWrap.classList.add("hidden");
      gateNoAccess.classList.add("hidden");
      return;
    }

    if (access.error) {
      badgeEl.textContent = "Ошибка проверки";
      modalPill.textContent = "Ошибка";
      modalPill.className = "px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-100 dark:bg-rose-900/60 text-rose-700 dark:text-rose-300 shrink-0";
      adminPanel.classList.add("hidden");

      gate.classList.remove("hidden");
      studioMain.classList.add("hidden");
      gateTitle.textContent = "Не удалось проверить доступ";
      gateDesc.textContent = access.error;
      gateAuthWrap.classList.add("hidden");
      gateNoAccess.classList.remove("hidden");
      return;
    }

    if (access.hasAiAccess) {
      badgeEl.textContent = access.isAdmin ? "Админ · ИИ вкл." : "Доступ есть";
      modalPill.textContent = access.isAdmin ? "Админ · ИИ вкл." : "Доступ есть";
      modalPill.className = "px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 shrink-0";
      adminPanel.classList.toggle("hidden", !access.isAdmin);

      gate.classList.add("hidden");
      studioMain.classList.remove("hidden");
      return;
    }

    badgeEl.textContent = "Нет доступа к ИИ";
    modalPill.textContent = "Нет доступа";
    modalPill.className = "px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-100 dark:bg-rose-900/60 text-rose-700 dark:text-rose-300 shrink-0";
    adminPanel.classList.add("hidden");

    gate.classList.remove("hidden");
    studioMain.classList.add("hidden");
    gateTitle.textContent = "Нет доступа к ИИ-тренажёру";
    gateDesc.textContent = `Аккаунт ${cloudUser.email || displayName} пока не имеет привилегии aiaccess. Попросите администратора выдать доступ в панели управления.`;
    gateAuthWrap.classList.add("hidden");
    gateNoAccess.classList.remove("hidden");
  }

  async function refreshAccess() {
    if (!cloudUser) {
      access = { checked: true, isAdmin: false, hasAiAccess: false, labels: [], error: "" };
      updateAccountUI();
      return;
    }
    access = { checked: false, isAdmin: false, hasAiAccess: false, labels: [], error: "" };
    updateAccountUI();
    try {
      const data = await execAiFunction({ action: "me" });
      access = {
        checked: true,
        isAdmin: Boolean(data.isAdmin),
        hasAiAccess: Boolean(data.hasAiAccess),
        labels: Array.isArray(data.labels) ? data.labels : [],
        error: ""
      };
      updateAccountUI();
      if (access.isAdmin) loadAdminUsers();
    } catch (err) {
      access = {
        checked: true,
        isAdmin: false,
        hasAiAccess: false,
        labels: [],
        error: (err && err.message) || "Ошибка проверки доступа"
      };
      updateAccountUI();
    }
  }

  async function checkSession() {
    if (!appwriteAccount) {
      cloudUser = null;
      updateAccountUI();
      return;
    }
    try {
      cloudUser = await appwriteAccount.get();
      updateAccountUI();
      await Promise.all([pullAllCardSubjectsFromCloud(), refreshAccess()]);
    } catch (_) {
      cloudUser = null;
      access = { checked: true, isAdmin: false, hasAiAccess: false, labels: [], error: "" };
      updateAccountUI();
    }
  }

  async function submitAuth(mode, email, password, name, errEl, btnEl, onSuccess) {
    if (!appwriteAccount) return;
    errEl.classList.add("hidden");
    btnEl.disabled = true;
    const orig = btnEl.textContent;
    btnEl.textContent = "Загрузка...";
    try {
      if (mode === "register") {
        await appwriteAccount.create({
          userId: Appwrite.ID.unique(),
          email,
          password,
          name: name || email.split("@")[0]
        });
      }
      await appwriteAccount.createEmailPasswordSession({ email, password });
      cloudUser = await appwriteAccount.get();
      updateAccountUI();
      await Promise.all([pullAllCardSubjectsFromCloud(), refreshAccess()]);
      if (onSuccess) onSuccess();
      showToast(`Добро пожаловать, ${cloudUser.name || cloudUser.email}!`);
    } catch (err) {
      errEl.textContent = (err && err.message) || "Ошибка авторизации.";
      errEl.classList.remove("hidden");
    } finally {
      btnEl.disabled = false;
      btnEl.textContent = orig;
    }
  }

  async function logout() {
    if (appwriteAccount) {
      try {
        await appwriteAccount.deleteSession({ sessionId: "current" });
      } catch (_) {}
    }
    cloudUser = null;
    access = { checked: true, isAdmin: false, hasAiAccess: false, labels: [], error: "" };
    updateAccountUI();
    showToast("Вы вышли из аккаунта");
  }

  async function loadAdminUsers() {
    const box = $("admin-users-list");
    if (!box || !access.isAdmin) return;
    box.innerHTML = `<div class="text-slate-500 py-1">Загрузка пользователей...</div>`;
    try {
      const data = await execAiFunction({ action: "admin_list_users" });
      const users = data.users || [];
      if (users.length === 0) {
        box.innerHTML = `<div class="text-slate-500 py-1">Пользователей пока нет.</div>`;
        return;
      }
      box.innerHTML = users.map(u => {
        const ctrl = u.isAdmin
          ? `<span class="px-2 py-0.5 rounded-lg bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200 font-semibold text-[11px] shrink-0">Админ</span>`
          : `<button type="button" data-admin-toggle="${escapeHtml(u.id)}" data-grant="${u.hasAiAccess ? "0" : "1"}" class="px-2.5 py-1 rounded-lg text-[11px] font-semibold transition shrink-0 ${
              u.hasAiAccess
                ? "bg-rose-100 dark:bg-rose-900/50 text-rose-700 dark:text-rose-300 hover:bg-rose-200"
                : "bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-200"
            }">${u.hasAiAccess ? "Забрать ИИ" : "Выдать ИИ"}</button>`;
        return `
          <div class="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <div class="min-w-0">
              <div class="font-semibold text-slate-900 dark:text-white truncate">${escapeHtml(u.name || "Без имени")}</div>
              <div class="text-[11px] text-slate-500 dark:text-slate-400 truncate">${escapeHtml(u.email || u.id)}</div>
            </div>
            ${ctrl}
          </div>
        `;
      }).join("");
    } catch (err) {
      box.innerHTML = `<div class="text-rose-600 dark:text-rose-400">${escapeHtml(err.message || "Ошибка загрузки")}</div>`;
    }
  }

  // --- Subjects & Sidebar ---
  function populateSubjectSelect() {
    const sel = $("subject-select");
    if (!sel) return;
    sel.innerHTML = AI_SUBJECTS.map(s => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.label)}</option>`).join("");
    sel.value = activeSubjectId;
  }

  async function loadSubject(sid, targetCardId) {
    const meta = getSubjectMeta(sid);
    activeSubjectId = meta.id;
    try { localStorage.setItem(ACTIVE_SUBJECT_KEY, meta.id); } catch (_) {}
    const sel = $("subject-select");
    if (sel) sel.value = meta.id;

    loadLocalProgress(meta.id);
    if (!subjectCache[meta.id]) {
      $("sidebar-count-label").firstElementChild.textContent = "Загрузка...";
      try {
        const res = await fetch(meta.file);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        subjectCache[meta.id] = await res.json();
      } catch (err) {
        showToast(`Не удалось загрузить ${meta.short}: ${err.message || err}`);
        allItems = [];
        filteredItems = [];
        renderSidebarList();
        return;
      }
    }

    allItems = subjectCache[meta.id];
    applyFilter();

    if (targetCardId && allItems.some(it => it.id === targetCardId)) {
      activeCardId = targetCardId;
    } else if (!allItems.some(it => it.id === activeCardId)) {
      activeCardId = (filteredItems[0] || allItems[0] || {}).id || null;
    }

    renderSidebarList();
    renderTicketBanner();
    renderChatMessages();
    updateSessionStats();
  }

  function applyFilter() {
    const q = searchQuery.trim().toLowerCase();
    filteredItems = allItems.filter(it => {
      const r = cardsProgress.ratings[it.id] || "new";
      if (filterStatus === "new" && r !== "new") return false;
      if (filterStatus === "repeat" && r !== "hard" && r !== "medium") return false;
      if (filterStatus === "known" && r !== "known") return false;
      if (q) {
        const hay = `${it.number || ""} ${it.title || ""} ${it.topic || ""} ${it.q || ""} ${(cardsProgress.notes[it.id] || "")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderSidebarList() {
    const list = $("ticket-list");
    const countWrap = $("sidebar-count-label");
    const knownLabel = $("sidebar-known-label");
    if (!list) return;

    const knownCount = allItems.filter(it => cardsProgress.ratings[it.id] === "known").length;
    if (countWrap && countWrap.firstElementChild) {
      countWrap.firstElementChild.textContent = `Показано: ${filteredItems.length} из ${allItems.length}`;
    }
    if (knownLabel) {
      knownLabel.textContent = `Знаю: ${knownCount}/${allItems.length}`;
    }

    if (filteredItems.length === 0) {
      list.innerHTML = `<div class="p-4 text-center text-xs text-slate-500 dark:text-slate-400">Ничего не найдено по фильтру.</div>`;
      return;
    }

    list.innerHTML = filteredItems.map(it => {
      const isCur = it.id === activeCardId;
      const r = cardsProgress.ratings[it.id] || "new";
      const dotCls =
        r === "known" ? "bg-emerald-500" :
        r === "medium" ? "bg-amber-400" :
        r === "hard" ? "bg-rose-500" :
        "bg-slate-300 dark:bg-slate-700";
      const score = scoresByCard[chatKey(activeSubjectId, it.id)];
      const hasNote = Boolean((cardsProgress.notes[it.id] || "").trim());
      const snippet = Array.isArray(it.items) && it.items.length > 0 ? it.items[0] : (it.q || "");

      return `
        <button type="button" data-select-card="${escapeHtml(it.id)}" class="ai-ticket-item w-full text-left p-2.5 rounded-xl border border-transparent hover:bg-slate-100/80 dark:hover:bg-slate-800/70 space-y-1 ${isCur ? "active" : ""}">
          <div class="flex items-center justify-between gap-2">
            <span class="inline-flex items-center gap-1.5 min-w-0">
              <span class="w-2 h-2 rounded-full shrink-0 ${dotCls}"></span>
              <span class="text-xs font-bold text-slate-900 dark:text-white truncate">${escapeHtml(it.title || `№ ${it.number || ""}`)}</span>
            </span>
            <span class="inline-flex items-center gap-1 shrink-0">
              ${hasNote ? `<span class="text-[10px]" title="Есть конспект">📝</span>` : ""}
              ${score != null ? `<span class="px-1.5 py-0.5 rounded text-[10px] font-bold ${score >= 8 ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" : score >= 5 ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300" : "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300"}">${score}/10</span>` : ""}
            </span>
          </div>
          <div class="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1">${escapeHtml(snippet)}</div>
        </button>
      `;
    }).join("");
  }

  function closeMobileSidebar() {
    $("sidebar").classList.remove("open");
    $("sidebar-backdrop").classList.add("hidden");
  }

  function openMobileSidebar() {
    $("sidebar").classList.add("open");
    $("sidebar-backdrop").classList.remove("hidden");
  }

  // --- Ticket Banner & Notes ---
  function renderTicketBanner() {
    const item = getActiveItem();
    const titleEl = $("active-ticket-title");
    const topicEl = $("active-ticket-topic");
    const previewEl = $("ticket-text-preview");
    const fullEl = $("ticket-full-text");
    const srcWrap = $("ticket-source-wrap");
    const srcLink = $("ticket-source-link");
    const srsPill = $("ticket-srs-pill");
    const noteInput = $("notes-textarea");
    const noteDot = $("notes-has-dot");

    if (!item) {
      titleEl.textContent = "Выберите вопрос";
      topicEl.textContent = "—";
      previewEl.textContent = "Нет выбранного вопроса.";
      fullEl.innerHTML = "";
      srcWrap.classList.add("hidden");
      noteInput.value = "";
      noteInput.disabled = true;
      return;
    }

    titleEl.textContent = item.title || `№ ${item.number || ""}`;
    topicEl.textContent = item.topic || getSubjectMeta().short;

    const plainText = Array.isArray(item.items) && item.items.length > 0
      ? item.items.map((x, i) => `${i + 1}. ${x}`).join(" · ")
      : (item.q || "");
    previewEl.textContent = plainText;

    if (Array.isArray(item.items) && item.items.length > 0) {
      fullEl.innerHTML = `<ol class="list-decimal list-inside space-y-1">${item.items.map(ln => `<li>${escapeHtml(ln)}</li>`).join("")}</ol>`;
    } else {
      fullEl.textContent = item.q || "";
    }

    if (item.sourceUrl && /^https:\/\/docs\.google\.com\//.test(item.sourceUrl)) {
      srcLink.href = item.sourceUrl;
      srcWrap.classList.remove("hidden");
    } else {
      srcWrap.classList.add("hidden");
    }

    const r = cardsProgress.ratings[item.id] || "new";
    srsPill.textContent = formatSrsLabel(r);
    srsPill.className = "px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0 whitespace-nowrap " + (
      r === "known" ? "bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300" :
      r === "medium" ? "bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200" :
      r === "hard" ? "bg-rose-100 dark:bg-rose-900/60 text-rose-700 dark:text-rose-300" :
      "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
    );

    const savedNote = cardsProgress.notes[item.id] || "";
    noteInput.disabled = false;
    noteInput.value = savedNote;
    noteDot.classList.toggle("hidden", !savedNote.trim());
    $("notes-saved-label").classList.add("hidden");

    $("ticket-body").classList.toggle("hidden", !ticketExpanded);
    $("ticket-toggle-arrow").textContent = ticketExpanded ? "▾" : "▸";
  }

  function applySrsRating(cardId, rate, msg) {
    if (!cardId) return;
    cardsProgress.ratings[cardId] = rate;
    saveLocalProgress(false);
    renderSidebarList();
    renderTicketBanner();
    showToast(msg || `Статус: ${formatSrsLabel(rate)}`);
  }

  // --- Modes & Session Stats ---
  function setMode(mode) {
    if (!AI_MODES[mode]) return;
    currentMode = mode;
    document.querySelectorAll("button[data-mode]").forEach(btn => {
      btn.setAttribute("aria-selected", String(btn.dataset.mode === mode));
    });
    const startBtn = document.querySelector('button[data-quick-action="start"]');
    if (startBtn) startBtn.textContent = AI_MODES[mode].startBtn;
    renderChatMessages();
  }

  function updateSessionStats() {
    const countEl = $("session-count");
    const avgEl = $("session-avg");
    if (countEl) countEl.textContent = String(sessionStats.practicedIds.size);
    if (avgEl) {
      if (sessionStats.scores.length === 0) {
        avgEl.textContent = "★ —/10";
      } else {
        const avg = sessionStats.scores.reduce((a, b) => a + b, 0) / sessionStats.scores.length;
        avgEl.textContent = `★ ${avg.toFixed(1)}/10`;
      }
    }
  }

  // --- Chat Rendering ---
  function renderEvaluationCard(msg, msgIdx) {
    const ev = msg.evaluation;
    if (!ev || typeof ev.score !== "number") return "";
    const srs = ev.verdict === "known" || ev.verdict === "medium" || ev.verdict === "hard"
      ? ev.verdict
      : getSrsFromScore(ev.score);
    const tone =
      ev.score >= 8 ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/80" :
      ev.score >= 5 ? "bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/80" :
      "bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800/80";
    const badgeTone =
      ev.score >= 8 ? "bg-emerald-600 text-white" :
      ev.score >= 5 ? "bg-amber-500 text-slate-950" :
      "bg-rose-600 text-white";
    const missing = Array.isArray(ev.missing) ? ev.missing.filter(Boolean) : [];
    const applied = Boolean(msg.appliedRate);

    return `
      <div class="mt-3 p-3 rounded-xl border ${tone} space-y-2">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <span class="px-2.5 py-0.5 rounded-lg text-xs font-bold ${badgeTone}">${ev.score}/10</span>
            <span class="text-xs font-semibold text-slate-800 dark:text-slate-100">${escapeHtml(formatSrsLabel(srs))}</span>
          </div>
          <button type="button" data-apply-eval="${msgIdx}" data-eval-rate="${srs}" ${applied ? "disabled" : ""} class="px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
            applied
              ? "bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 cursor-default"
              : "bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90"
          }">${applied ? "Оценка применена ✓" : "Применить оценку к билету"}</button>
        </div>
        ${missing.length > 0 ? `
          <div class="space-y-1">
            <div class="text-[11px] font-semibold text-slate-600 dark:text-slate-300">Что стоит добавить:</div>
            <div class="flex flex-wrap gap-1">
              ${missing.map(m => `<span class="px-2 py-0.5 rounded-md bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-700 dark:text-slate-200">${escapeHtml(m)}</span>`).join("")}
            </div>
          </div>
        ` : ""}
      </div>
    `;
  }

  function renderChatMessages() {
    const box = $("chat-messages");
    const feed = $("chat-feed");
    if (!box) return;
    const item = getActiveItem();
    const key = item ? chatKey(activeSubjectId, item.id) : null;
    const msgs = (key && chatsByCard[key]) || [];

    if (!item || msgs.length === 0) {
      const m = AI_MODES[currentMode];
      box.innerHTML = `
        <div class="my-8 sm:my-14 max-w-lg mx-auto text-center space-y-3 px-4">
          <div class="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-teal-100 dark:bg-teal-950/70 text-2xl">${escapeHtml(m.label.split(" ")[0])}</div>
          <h2 class="text-base sm:text-lg font-bold text-slate-900 dark:text-white">${escapeHtml(m.emptyTitle)}</h2>
          <p class="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">${escapeHtml(m.emptyHint)}</p>
          <div class="flex flex-wrap items-center justify-center gap-2 pt-2">
            <button type="button" data-quick-action="start" class="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-semibold transition shadow-xs">${escapeHtml(m.startBtn)}</button>
            <button type="button" data-quick-action="hint" class="px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-teal-400 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-medium transition">💡 Подсказка</button>
          </div>
        </div>
      `;
      return;
    }

    box.innerHTML = msgs.map((m, idx) => {
      if (m.role === "user") {
        return `
          <div class="flex justify-end ai-msg-in">
            <div class="max-w-[85%] px-4 py-2.5 rounded-2xl rounded-br-md bg-teal-600 text-white text-sm leading-relaxed shadow-xs whitespace-pre-wrap">${escapeHtml(m.content)}</div>
          </div>
        `;
      }
      const saved = Boolean(m.savedToNotes);
      const isErr = Boolean(m.isError);
      const modeTag = m.mode && AI_MODES[m.mode] ? AI_MODES[m.mode].label : "🤖 ИИ";
      return `
        <div class="flex justify-start ai-msg-in">
          <div class="max-w-[92%] sm:max-w-[86%] p-4 rounded-2xl rounded-bl-md bg-white dark:bg-slate-900 border ${isErr ? "border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300" : "border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100"} shadow-xs">
            <div class="flex items-center justify-between gap-3 mb-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              <span class="font-semibold">${escapeHtml(modeTag)}</span>
              ${!isErr ? `<button type="button" data-save-note="${idx}" class="px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 hover:border-teal-400 hover:text-teal-700 dark:hover:text-teal-300 font-semibold transition">${saved ? "✓ В конспекте" : "💾 В конспект"}</button>` : ""}
            </div>
            <div class="ai-md">${formatMarkdown(m.content)}</div>
            ${!isErr ? renderEvaluationCard(m, idx) : ""}
          </div>
        </div>
      `;
    }).join("");

    if (isBusy) {
      box.innerHTML += `
        <div class="flex justify-start ai-msg-in">
          <div class="px-4 py-3 rounded-2xl rounded-bl-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
            <div class="ai-typing-dots"><span></span><span></span><span></span></div>
          </div>
        </div>
      `;
    }

    if (feed) {
      requestAnimationFrame(() => { feed.scrollTop = feed.scrollHeight; });
    }
  }

  // --- Send message to AI ---
  async function sendMessage(text) {
    if (isBusy) return;
    if (!cloudUser || !access.hasAiAccess) {
      showToast("Требуется вход и доступ к ИИ");
      return;
    }
    const item = getActiveItem();
    const clean = String(text || "").trim();
    if (!item || !clean) return;

    const key = chatKey(activeSubjectId, item.id);
    if (!chatsByCard[key]) chatsByCard[key] = [];
    chatsByCard[key].push({ role: "user", content: clean });

    isBusy = true;
    const sendBtn = $("send-btn");
    sendBtn.disabled = true;
    renderChatMessages();

    try {
      const ticketText = Array.isArray(item.items) && item.items.length > 0
        ? item.items.map((x, i) => `${i + 1}. ${x}`).join("\n")
        : (item.q || "");

      const apiMessages = chatsByCard[key]
        .filter(m => !m.isError)
        .slice(-14)
        .map(m => ({ role: m.role, content: m.content }));

      const res = await execAiFunction({
        action: "chat",
        mode: currentMode,
        subject: getSubjectMeta().short,
        ticketTitle: item.title || item.topic,
        ticketText,
        messages: apiMessages
      });

      const modelBadge = $("active-model-badge");
      if (modelBadge && res.model) {
        modelBadge.textContent = res.model;
        modelBadge.classList.remove("hidden");
      }

      const ev = res.evaluation && typeof res.evaluation === "object" ? res.evaluation : null;
      chatsByCard[key].push({
        role: "assistant",
        content: res.reply,
        mode: res.mode || currentMode,
        provider: res.provider || "",
        model: res.model || "",
        evaluation: ev
      });

      sessionStats.practicedIds.add(key);
      if (ev && typeof ev.score === "number") {
        scoresByCard[key] = ev.score;
        sessionStats.scores.push(ev.score);
      }
      updateSessionStats();
      renderSidebarList();
    } catch (err) {
      chatsByCard[key].push({
        role: "assistant",
        content: `Ошибка: ${(err && err.message) || "не удалось получить ответ от ИИ"}`,
        isError: true
      });
      if (err && err.code === "NO_AI_ACCESS") {
        access.hasAiAccess = false;
        updateAccountUI();
      }
    } finally {
      isBusy = false;
      sendBtn.disabled = false;
      renderChatMessages();
    }
  }

  function selectCard(cardId, autoStart) {
    if (!cardId || !allItems.some(it => it.id === cardId)) return;
    activeCardId = cardId;
    closeMobileSidebar();
    renderSidebarList();
    renderTicketBanner();
    renderChatMessages();

    if (autoStart && cloudUser && access.hasAiAccess) {
      const key = chatKey(activeSubjectId, cardId);
      if (!chatsByCard[key] || chatsByCard[key].length === 0) {
        sendMessage(AI_MODES[currentMode].startPrompt);
      }
    }
  }

  function nextRandomCard(shufflePool) {
    if (filteredItems.length === 0) {
      showToast("Нет вопросов по выбранному фильтру");
      return;
    }
    if (shufflePool || filteredItems.length > 1) {
      const candidates = filteredItems.filter(it => it.id !== activeCardId);
      const pool = candidates.length > 0 ? candidates : filteredItems;
      const picked = shuffle(pool)[0];
      selectCard(picked.id, true);
    } else {
      selectCard(filteredItems[0].id, true);
    }
  }

  // --- Voice Input (ru-RU) ---
  function initVoiceInput() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const btn = $("voice-btn");
    if (!SR || !btn) return;
    btn.classList.remove("hidden");

    const rec = new SR();
    rec.lang = "ru-RU";
    rec.interimResults = true;
    rec.continuous = true;
    speechRec = rec;

    rec.onstart = () => {
      voiceListening = true;
      voiceBaseText = $("chat-input").value.trim();
      btn.classList.add("ai-voice-recording");
      btn.title = "Остановить запись";
    };

    rec.onresult = e => {
      let transcript = "";
      for (let i = 0; i < e.results.length; i++) {
        transcript += e.results[i][0].transcript;
      }
      const inp = $("chat-input");
      inp.value = (voiceBaseText ? voiceBaseText + " " : "") + transcript.trim();
      autoGrowTextarea(inp);
    };

    rec.onerror = e => {
      if (e && e.error !== "no-speech" && e.error !== "aborted") {
        showToast(`Микрофон: ${e.error}`);
      }
    };

    rec.onend = () => {
      voiceListening = false;
      btn.classList.remove("ai-voice-recording");
      btn.title = "Ответить голосом (ru-RU)";
    };

    btn.addEventListener("click", () => {
      if (voiceListening) {
        try { speechRec.stop(); } catch (_) {}
      } else {
        try { speechRec.start(); } catch (_) {}
      }
    });
  }

  function autoGrowTextarea(el) {
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 160) + "px";
  }

  // --- Events ---
  function bindEvents() {
    $("theme-btn").addEventListener("click", () => {
      applyTheme(!document.documentElement.classList.contains("dark"));
    });

    $("mobile-menu-btn").addEventListener("click", openMobileSidebar);
    $("sidebar-backdrop").addEventListener("click", closeMobileSidebar);

    $("subject-select").addEventListener("change", e => {
      loadSubject(e.target.value);
    });

    $("random-drill-btn").addEventListener("click", () => {
      showToast("Случайный вопрос — поехали!");
      nextRandomCard(true);
    });

    $("next-random-btn").addEventListener("click", () => nextRandomCard(false));

    document.querySelectorAll("button[data-filter-status]").forEach(btn => {
      btn.addEventListener("click", () => {
        filterStatus = btn.dataset.filterStatus;
        document.querySelectorAll("button[data-filter-status]").forEach(b => {
          b.setAttribute("aria-pressed", String(b === btn));
        });
        applyFilter();
        renderSidebarList();
      });
    });

    $("ticket-search").addEventListener("input", e => {
      searchQuery = e.target.value;
      applyFilter();
      renderSidebarList();
    });

    $("ticket-list").addEventListener("click", e => {
      const btn = e.target.closest("button[data-select-card]");
      if (!btn) return;
      selectCard(btn.dataset.selectCard, false);
    });

    document.querySelectorAll("button[data-mode]").forEach(btn => {
      btn.addEventListener("click", () => setMode(btn.dataset.mode));
    });

    $("ticket-toggle-btn").addEventListener("click", () => {
      ticketExpanded = !ticketExpanded;
      $("ticket-body").classList.toggle("hidden", !ticketExpanded);
      $("ticket-toggle-arrow").textContent = ticketExpanded ? "▾" : "▸";
    });

    document.querySelectorAll("button[data-srs-rate]").forEach(btn => {
      btn.addEventListener("click", () => {
        const item = getActiveItem();
        if (item) applySrsRating(item.id, btn.dataset.srsRate);
      });
    });

    $("notes-toggle-btn").addEventListener("click", () => {
      $("notes-drawer").classList.toggle("hidden");
    });

    $("notes-textarea").addEventListener("input", e => {
      const item = getActiveItem();
      if (!item) return;
      cardsProgress.notes[item.id] = e.target.value;
      $("notes-has-dot").classList.toggle("hidden", !e.target.value.trim());
      clearTimeout(notesSaveTimer);
      notesSaveTimer = setTimeout(() => {
        saveLocalProgress(false);
        renderSidebarList();
        const lbl = $("notes-saved-label");
        lbl.classList.remove("hidden");
        setTimeout(() => lbl.classList.add("hidden"), 1500);
      }, 500);
    });

    // Quick actions (delegated so empty-state buttons also work!)
    $("main-workspace").addEventListener("click", e => {
      const qBtn = e.target.closest("button[data-quick-action]");
      if (qBtn) {
        const act = qBtn.dataset.quickAction;
        if (act === "start") sendMessage(AI_MODES[currentMode].startPrompt);
        else if (act === "hint") sendMessage("Дай короткую подсказку: 3–4 ключевые даты, имена или термина, но не весь ответ.");
        else if (act === "answer") sendMessage("Дай структурированный эталонный план ответа по этому вопросу с датами, именами и фактами.");
        return;
      }

      const evalBtn = e.target.closest("button[data-apply-eval]");
      if (evalBtn) {
        const item = getActiveItem();
        if (!item) return;
        const idx = Number(evalBtn.dataset.applyEval);
        const rate = evalBtn.dataset.evalRate;
        const key = chatKey(activeSubjectId, item.id);
        const msg = chatsByCard[key] && chatsByCard[key][idx];
        if (msg) msg.appliedRate = rate;
        applySrsRating(item.id, rate, `Оценка применена: ${formatSrsLabel(rate)}`);
        renderChatMessages();
        return;
      }

      const noteBtn = e.target.closest("button[data-save-note]");
      if (noteBtn) {
        const item = getActiveItem();
        if (!item) return;
        const idx = Number(noteBtn.dataset.saveNote);
        const key = chatKey(activeSubjectId, item.id);
        const msg = chatsByCard[key] && chatsByCard[key][idx];
        if (!msg) return;
        const existing = (cardsProgress.notes[item.id] || "").trim();
        cardsProgress.notes[item.id] = existing ? `${existing}\n\n---\n${msg.content}` : msg.content;
        msg.savedToNotes = true;
        saveLocalProgress(false);
        renderTicketBanner();
        renderSidebarList();
        renderChatMessages();
        showToast("Сохранено в конспект билета");
      }
    });

    $("clear-chat-btn").addEventListener("click", () => {
      const item = getActiveItem();
      if (item) delete chatsByCard[chatKey(activeSubjectId, item.id)];
      renderChatMessages();
    });

    const inp = $("chat-input");
    inp.addEventListener("input", () => autoGrowTextarea(inp));
    inp.addEventListener("keydown", e => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        $("chat-form").requestSubmit();
      }
    });

    $("chat-form").addEventListener("submit", e => {
      e.preventDefault();
      if (voiceListening && speechRec) {
        try { speechRec.stop(); } catch (_) {}
      }
      const val = inp.value.trim();
      if (!val) return;
      inp.value = "";
      autoGrowTextarea(inp);
      sendMessage(val);
    });

    // Gate auth form
    const setGateMode = m => {
      gateAuthMode = m;
      const isReg = m === "register";
      $("gate-name-input").classList.toggle("hidden", !isReg);
      $("gate-name-input").required = isReg;
      $("gate-submit-btn").textContent = isReg ? "Создать аккаунт" : "Войти";
      $("gate-mode-login").className = !isReg
        ? "flex-1 py-1.5 rounded-lg bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-xs"
        : "flex-1 py-1.5 rounded-lg text-slate-600 dark:text-slate-300";
      $("gate-mode-register").className = isReg
        ? "flex-1 py-1.5 rounded-lg bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-xs"
        : "flex-1 py-1.5 rounded-lg text-slate-600 dark:text-slate-300";
    };
    $("gate-mode-login").addEventListener("click", () => setGateMode("login"));
    $("gate-mode-register").addEventListener("click", () => setGateMode("register"));
    $("gate-auth-form").addEventListener("submit", e => {
      e.preventDefault();
      submitAuth(
        gateAuthMode,
        $("gate-email-input").value.trim(),
        $("gate-password-input").value,
        $("gate-name-input").value.trim(),
        $("gate-auth-error"),
        $("gate-submit-btn"),
        () => { $("gate-password-input").value = ""; }
      );
    });
    $("gate-recheck-btn").addEventListener("click", refreshAccess);
    $("gate-logout-btn").addEventListener("click", logout);

    // Account modal
    $("account-btn").addEventListener("click", () => {
      updateAccountUI();
      $("account-modal").classList.remove("hidden");
      if (access.isAdmin) loadAdminUsers();
    });
    $("close-account-modal-btn").addEventListener("click", () => $("account-modal").classList.add("hidden"));
    $("account-modal").addEventListener("click", e => {
      if (e.target === $("account-modal")) $("account-modal").classList.add("hidden");
    });

    const setModalMode = m => {
      modalAuthMode = m;
      const isReg = m === "register";
      $("modal-name-input").classList.toggle("hidden", !isReg);
      $("modal-name-input").required = isReg;
      $("modal-submit-btn").textContent = isReg ? "Создать аккаунт" : "Войти";
      $("modal-mode-login").className = !isReg
        ? "flex-1 py-1.5 rounded-lg bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-xs"
        : "flex-1 py-1.5 rounded-lg text-slate-600 dark:text-slate-300";
      $("modal-mode-register").className = isReg
        ? "flex-1 py-1.5 rounded-lg bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-xs"
        : "flex-1 py-1.5 rounded-lg text-slate-600 dark:text-slate-300";
    };
    $("modal-mode-login").addEventListener("click", () => setModalMode("login"));
    $("modal-mode-register").addEventListener("click", () => setModalMode("register"));
    $("modal-auth-form").addEventListener("submit", e => {
      e.preventDefault();
      submitAuth(
        modalAuthMode,
        $("modal-email-input").value.trim(),
        $("modal-password-input").value,
        $("modal-name-input").value.trim(),
        $("modal-auth-error"),
        $("modal-submit-btn"),
        () => {
          $("modal-password-input").value = "";
          $("account-modal").classList.add("hidden");
        }
      );
    });
    $("modal-sync-btn").addEventListener("click", () => syncCurrentSubjectToCloud(false));
    $("modal-logout-btn").addEventListener("click", async () => {
      await logout();
      $("account-modal").classList.add("hidden");
    });

    $("admin-refresh-btn").addEventListener("click", loadAdminUsers);
    $("admin-users-list").addEventListener("click", async e => {
      const btn = e.target.closest("button[data-admin-toggle]");
      if (!btn) return;
      const uid = btn.dataset.adminToggle;
      const grant = btn.dataset.grant === "1";
      btn.disabled = true;
      try {
        await execAiFunction({ action: "admin_set_ai_access", userId: uid, grant });
        showToast(grant ? "Доступ к ИИ выдан" : "Доступ к ИИ отозван");
        await loadAdminUsers();
      } catch (err) {
        showToast((err && err.message) || "Ошибка изменения доступа");
        btn.disabled = false;
      }
    });
  }

  // --- Bootstrap ---
  async function init() {
    initTheme();
    initAppwrite();

    const params = new URLSearchParams(window.location.search);
    const paramSubject = params.get("subject");
    const paramCard = params.get("card");
    const initialSubject = AI_SUBJECTS.some(s => s.id === paramSubject) ? paramSubject : "history_kz_exam";

    populateSubjectSelect();
    bindEvents();
    initVoiceInput();
    setMode("oral_exam");
    updateAccountUI();

    await loadSubject(initialSubject, paramCard);
    await checkSession();
  }

  init();
})();
