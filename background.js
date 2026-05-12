async function getConfig() {
  const result = await chrome.storage.local.get([
    "llmProvider",
    "llmApiKey",
    "llmModel",
    "llmBaseUrl",
  ]);
  return result;
}

// --- Slack API (using session token extracted from browser) ---

async function slackApiFetch(token, cookie, method, params = {}) {
  const url = `https://slack.com/api/${method}`;

  const headers = {
    "Content-Type": "application/x-www-form-urlencoded",
  };

  if (token) headers["Authorization"] = `Bearer ${token}`;
  if (cookie) headers["Cookie"] = `d=${cookie}`;

  const body = new URLSearchParams(params).toString();

  const resp = await fetch(url, { method: "POST", headers, body });
  const data = await resp.json();

  if (!data.ok) {
    throw new Error(`Slack API (${method}): ${data.error}`);
  }
  return data;
}

async function fetchChannelHistory(token, cookie, channelId, hoursBack = 24) {
  const oldest = String(Date.now() / 1000 - hoursBack * 3600);
  const allMessages = [];
  let cursor;

  // Paginate to get all messages in the time range
  for (let page = 0; page < 10; page++) {
    const params = {
      channel: channelId,
      oldest,
      limit: "200",
      inclusive: "true",
    };
    if (cursor) params.cursor = cursor;

    const data = await slackApiFetch(token, cookie, "conversations.history", params);
    allMessages.push(...(data.messages || []));

    cursor = data.response_metadata?.next_cursor;
    if (!cursor) break;
  }

  return allMessages;
}

async function fetchThreadReplies(token, cookie, channelId, threadTs) {
  const data = await slackApiFetch(token, cookie, "conversations.replies", {
    channel: channelId,
    ts: threadTs,
    limit: "200",
  });
  return data.messages || [];
}

async function fetchUserName(token, cookie, userId) {
  const data = await slackApiFetch(token, cookie, "users.info", { user: userId });
  return data.user?.real_name || data.user?.name || userId;
}

// User cache to avoid repeated API calls
const userNameCache = new Map();

async function resolveUser(token, cookie, userId) {
  if (!userId) return "Unknown";
  if (userNameCache.has(userId)) return userNameCache.get(userId);
  try {
    const name = await fetchUserName(token, cookie, userId);
    userNameCache.set(userId, name);
    return name;
  } catch {
    userNameCache.set(userId, userId);
    return userId;
  }
}

async function enrichSlackMessages(token, cookie, messages) {
  const enriched = [];
  for (const msg of messages) {
    const user = await resolveUser(token, cookie, msg.user);
    const ts = new Date(parseFloat(msg.ts) * 1000).toLocaleString();
    enriched.push({
      user,
      text: msg.text || "",
      timestamp: ts,
      thread_ts: msg.thread_ts,
      reply_count: msg.reply_count || 0,
      ts_raw: msg.ts,
    });
  }
  return enriched;
}

// --- LLM API ---

async function callLLM(systemPrompt, userPrompt) {
  const { llmProvider, llmApiKey, llmModel, llmBaseUrl } = await getConfig();
  if (!llmApiKey) throw new Error("API key not configured. Go to extension Options (right-click icon → Options).");

  const provider = llmProvider || "anthropic";

  if (provider === "anthropic") {
    return await callAnthropic(llmApiKey, llmModel, systemPrompt, userPrompt);
  } else {
    const baseUrl = llmBaseUrl || "https://openrouter.ai/api/v1";
    return await callOpenAICompatible(llmApiKey, llmModel, baseUrl, systemPrompt, userPrompt);
  }
}

async function callAnthropic(apiKey, model, systemPrompt, userPrompt) {
  const resp = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true",
    },
    body: JSON.stringify({
      model: model || "claude-3-5-sonnet-20241022",
      max_tokens: 2048,
      system: systemPrompt,
      messages: [{ role: "user", content: userPrompt }],
    }),
  });

  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}));
    throw new Error(`API error (${resp.status}): ${err.error?.message || resp.statusText}`);
  }

  const data = await resp.json();
  return data.content[0].text;
}

async function callOpenAICompatible(apiKey, model, baseUrl, systemPrompt, userPrompt) {
  const url = `${baseUrl}/chat/completions`;

  const resp = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: model || "anthropic/claude-3.5-sonnet",
      max_tokens: 4096,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
    }),
  });

  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}));
    throw new Error(
      `API error (${resp.status}): ${err.error?.message || err.message || resp.statusText}`
    );
  }

  const data = await resp.json();
  return data.choices[0].message.content;
}

// --- Message handlers ---

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  handleMessage(request, sender)
    .then(sendResponse)
    .catch((err) => sendResponse({ error: err.message }));
  return true;
});

async function handleMessage(request, sender) {
  switch (request.action) {
    case "analyze": {
      const systemPrompt = `You are an expert at analyzing Slack conversations.
You provide clear, structured analysis. Use markdown formatting in your responses.
When summarizing, focus on: key decisions, action items, questions raised, and important context.
Channel: ${request.channelName || "Unknown"}`;

      const messagesText = request.messages
        .map((m) => `[${m.timestamp}] ${m.user}: ${m.text}`)
        .join("\n");

      const userPrompt = `Here are ${request.messages.length} Slack messages from "${request.channelName}":\n\n${messagesText}\n\n${request.prompt}`;
      const analysis = await callLLM(systemPrompt, userPrompt);

      await chrome.storage.local.set({
        lastAnalysis: analysis,
        lastMessages: request.messages,
        lastPrompt: request.prompt,
      });

      return { analysis };
    }

    case "analyzeChannel": {
      // Uses Slack API via extracted session token
      const { token, cookie, channelId, channelName, prompt, hoursBack, includeThreads } = request;

      if (!token) {
        throw new Error("Could not extract Slack token from the page. Make sure you're logged into Slack.");
      }

      // Fetch channel history
      const messages = await fetchChannelHistory(token, cookie, channelId, hoursBack || 24);

      // Optionally fetch thread replies for messages that have threads
      let allMessages = [...messages];
      if (includeThreads) {
        const threaded = messages.filter((m) => m.reply_count > 0 && m.thread_ts === m.ts);
        for (const threadMsg of threaded.slice(0, 20)) { // Limit to 20 threads
          try {
            const replies = await fetchThreadReplies(token, cookie, channelId, threadMsg.ts);
            // Add replies (skip first since it's the parent)
            allMessages.push(...replies.slice(1));
          } catch {}
        }
      }

      // Sort by timestamp
      allMessages.sort((a, b) => parseFloat(a.ts) - parseFloat(b.ts));

      // Enrich with user names
      const enriched = await enrichSlackMessages(token, cookie, allMessages);

      // Call LLM
      const systemPrompt = `You are an expert at analyzing Slack conversations.
You provide clear, structured analysis. Use markdown formatting in your responses.
When summarizing, focus on: key decisions, action items, questions raised, and important context.
Channel: ${channelName || "Unknown"}`;

      const messagesText = enriched
        .map((m) => `[${m.timestamp}] ${m.user}: ${m.text}`)
        .join("\n");

      const userPrompt = `Here are ${enriched.length} Slack messages from "${channelName}" (last ${hoursBack || 24} hours, including thread replies):\n\n${messagesText}\n\n${prompt}`;
      const analysis = await callLLM(systemPrompt, userPrompt);

      await chrome.storage.local.set({
        lastAnalysis: analysis,
        lastMessages: enriched,
        lastPrompt: prompt,
      });

      return { analysis, messageCount: enriched.length };
    }

    case "checkConfig": {
      const config = await getConfig();
      return { hasLlmKey: !!config.llmApiKey };
    }

    default:
      throw new Error(`Unknown action: ${request.action}`);
  }
}

chrome.sidePanel?.setPanelBehavior?.({ openPanelOnActionClick: false });
