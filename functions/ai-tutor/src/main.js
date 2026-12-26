// Appwrite Function: AI Exam Tutor & Admin Privilege Manager
// Zero external dependencies (Node 22 native fetch).
// Secret env var required: OPENROUTER_API_KEY
// Optional env var: OPENROUTER_MODEL (defaults to "google/gemini-2.0-flash-001")
// Required function scopes: ["users.read", "users.write"]
// Required execute permission: ["users"]

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
const DEFAULT_MODEL = "google/gemini-2.0-flash-001";

function json(res, status, data) {
  return res.json(data, status);
}

function getAppwriteHeaders(apiKey, projectId) {
  return {
    "Content-Type": "application/json",
    "X-Appwrite-Project": projectId,
    "X-Appwrite-Key": apiKey
  };
}

async function appwriteFetch(endpoint, projectId, apiKey, path, options = {}) {
  const url = `${endpoint.replace(/\/+$/, "")}${path}`;
  const resp = await fetch(url, {
    ...options,
    headers: {
      ...getAppwriteHeaders(apiKey, projectId),
      ...(options.headers || {})
    }
  });
  const text = await resp.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch (_) {
    data = { raw: text };
  }
  if (!resp.ok) {
    const err = new Error((data && data.message) || `Appwrite HTTP ${resp.status}`);
    err.status = resp.status;
    throw err;
  }
  return data;
}

function parseBody(req) {
  if (req.bodyJson && typeof req.bodyJson === "object") return req.bodyJson;
  if (typeof req.body === "string" && req.body.trim()) {
    try {
      return JSON.parse(req.body);
    } catch (_) {
      return {};
    }
  }
  if (req.body && typeof req.body === "object") return req.body;
  return {};
}

export default async ({ req, res, error }) => {
  try {
    const callerId = req.headers["x-appwrite-user-id"];
    const apiKey = req.headers["x-appwrite-key"];
    const endpoint = process.env.APPWRITE_FUNCTION_API_ENDPOINT;
    const projectId = process.env.APPWRITE_FUNCTION_PROJECT_ID;

    if (!callerId) {
      return json(res, 401, { ok: false, error: "Требуется вход в аккаунт Appwrite." });
    }
    if (!apiKey || !endpoint || !projectId) {
      error("Missing Appwrite dynamic API key or runtime env vars.");
      return json(res, 500, { ok: false, error: "Функция не настроена (проверьте scopes: users.read, users.write)." });
    }

    const body = parseBody(req);
    const action = body.action || "";

    // Fetch authoritative caller profile & labels from Appwrite Users API
    const caller = await appwriteFetch(endpoint, projectId, apiKey, `/users/${encodeURIComponent(callerId)}`);
    const callerLabels = Array.isArray(caller.labels) ? caller.labels : [];
    const isAdmin = callerLabels.includes("admin");
    const hasAiAccess = isAdmin || callerLabels.includes("ai_access");

    // 1. Check current user privileges
    if (action === "me" || req.path === "/me") {
      return json(res, 200, {
        ok: true,
        userId: caller.$id,
        name: caller.name || "",
        email: caller.email || "",
        labels: callerLabels,
        isAdmin,
        hasAiAccess
      });
    }

    // 2. Admin: list users
    if (action === "admin_list_users" || req.path === "/admin/users") {
      if (!isAdmin) {
        return json(res, 403, { ok: false, error: "Только для администратора." });
      }
      const list = await appwriteFetch(endpoint, projectId, apiKey, "/users?queries%5B0%5D=%7B%22method%22%3A%22limit%22%2C%22values%22%3A%5B100%5D%7D");
      const users = (list.users || []).map(u => {
        const lbls = Array.isArray(u.labels) ? u.labels : [];
        return {
          id: u.$id,
          name: u.name || "",
          email: u.email || "",
          labels: lbls,
          isAdmin: lbls.includes("admin"),
          hasAiAccess: lbls.includes("admin") || lbls.includes("ai_access")
        };
      });
      return json(res, 200, { ok: true, users });
    }

    // 3. Admin: grant or revoke AI access label
    if (action === "admin_set_ai_access" || req.path === "/admin/toggle-access") {
      if (!isAdmin) {
        return json(res, 403, { ok: false, error: "Только для администратора." });
      }
      const targetId = String(body.userId || "").trim();
      const grant = Boolean(body.grant);
      if (!targetId) {
        return json(res, 400, { ok: false, error: "Не указан userId." });
      }
      const target = await appwriteFetch(endpoint, projectId, apiKey, `/users/${encodeURIComponent(targetId)}`);
      const existing = Array.isArray(target.labels) ? target.labels : [];
      const nextSet = new Set(existing);
      if (grant) nextSet.add("ai_access");
      else nextSet.delete("ai_access");
      const updated = await appwriteFetch(
        endpoint,
        projectId,
        apiKey,
        `/users/${encodeURIComponent(targetId)}/labels`,
        {
          method: "PUT",
          body: JSON.stringify({ labels: Array.from(nextSet) })
        }
      );
      const nextLabels = Array.isArray(updated.labels) ? updated.labels : [];
      return json(res, 200, {
        ok: true,
        userId: targetId,
        labels: nextLabels,
        isAdmin: nextLabels.includes("admin"),
        hasAiAccess: nextLabels.includes("admin") || nextLabels.includes("ai_access")
      });
    }

    // 4. AI Exam Tutor chat
    if (action === "chat" || req.path === "/chat") {
      if (!hasAiAccess) {
        return json(res, 403, {
          ok: false,
          code: "NO_AI_ACCESS",
          error: "Нет доступа к подготовке с ИИ. Попросите администратора выдать привилегию ai_access."
        });
      }

      const openRouterKey = process.env.OPENROUTER_API_KEY;
      if (!openRouterKey) {
        error("OPENROUTER_API_KEY is not set.");
        return json(res, 500, { ok: false, error: "Серверный ключ OPENROUTER_API_KEY не задан." });
      }

      const subject = String(body.subject || "История Казахстана").slice(0, 120);
      const ticketTitle = String(body.ticketTitle || "Экзаменационный билет").slice(0, 160);
      const ticketText = String(body.ticketText || "").slice(0, 3000);
      const userMessages = Array.isArray(body.messages) ? body.messages.slice(-14) : [];

      const sanitizedMessages = userMessages
        .filter(m => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
        .map(m => ({ role: m.role, content: m.content.slice(0, 2500) }));

      if (sanitizedMessages.length === 0) {
        return json(res, 400, { ok: false, error: "Пустой запрос к ИИ." });
      }

      const systemPrompt = [
        `Ты — строгий, но доброжелательный преподаватель-экзаменатор по предмету «${subject}».`,
        `Сейчас вы разбираете: ${ticketTitle}.`,
        `Текст билета/вопроса:\n${ticketText}`,
        "",
        "Твои задачи:",
        "1. Прогонять студента по этому билету короткими живыми сообщениями на русском языке.",
        "2. Когда студент отвечает — кратко оцени (например: «Оценка: 7/10»), чётко отметь что верно, чего не хватает (конкретные даты, имена, термины, причины/последствия) и задай 1–2 уточняющих вопроса.",
        "3. Если просит подсказку — дай 3–4 ключевых слова/даты без полного ответа.",
        "4. Если просит эталонный ответ/конспект — дай структурированный краткий план с главными датами, именами и тезисами, который легко выучить.",
        "5. Не выдумывай факты. Если вопрос касается событий 2025–2026 гг. (например, Конституция от 01.07.2026 или Послание от 28.10.2026), прямо предупреди, что опираться нужно на официальный текст/лекцию."
      ].join("\n");

      const model = process.env.OPENROUTER_MODEL || DEFAULT_MODEL;
      const aiResp = await fetch(OPENROUTER_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${openRouterKey}`,
          "HTTP-Referer": "https://english-trainer.appwrite.network",
          "X-Title": "Exam Trainer AI Tutor"
        },
        body: JSON.stringify({
          model,
          temperature: 0.4,
          max_tokens: 900,
          messages: [
            { role: "system", content: systemPrompt },
            ...sanitizedMessages
          ]
        })
      });

      const aiData = await aiResp.json().catch(() => ({}));
      if (!aiResp.ok) {
        error(`OpenRouter HTTP ${aiResp.status}: ${JSON.stringify(aiData).slice(0, 500)}`);
        return json(res, 502, { ok: false, error: `Ошибка ИИ-сервиса (${aiResp.status}). Попробуйте ещё раз.` });
      }

      const reply = aiData?.choices?.[0]?.message?.content?.trim();
      if (!reply) {
        return json(res, 502, { ok: false, error: "ИИ вернул пустой ответ." });
      }

      return json(res, 200, { ok: true, reply, model });
    }

    return json(res, 400, { ok: false, error: "Неизвестное действие." });
  } catch (err) {
    error(err && err.stack ? err.stack : String(err));
    return json(res, err?.status || 500, { ok: false, error: err?.message || "Внутренняя ошибка функции." });
  }
};
