(() => {
  // --- Extract Slack's own API token from the page ---

  function extractSlackToken() {
    // Method 1: Check localStorage for Slack's stored token
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        const val = localStorage.getItem(key);
        if (val && val.includes("xoxc-")) {
          const match = val.match(/(xoxc-[a-zA-Z0-9-]+)/);
          if (match) return match[1];
        }
      }
    } catch {}

    // Method 2: Look in document cookies
    try {
      const cookies = document.cookie;
      const match = cookies.match(/d=(xoxd-[^;]+)/);
      if (match) return match[1];
    } catch {}

    // Method 3: Check for boot_data in the page
    try {
      if (window.boot_data?.api_token) return window.boot_data.api_token;
    } catch {}

    // Method 4: Search script tags for token
    try {
      const scripts = document.querySelectorAll("script");
      for (const script of scripts) {
        const text = script.textContent;
        if (text.includes("api_token")) {
          const match = text.match(/"api_token"\s*:\s*"(xoxc-[^"]+)"/);
          if (match) return match[1];
        }
        if (text.includes("xoxc-")) {
          const match = text.match(/(xoxc-[a-zA-Z0-9-]+)/);
          if (match) return match[1];
        }
      }
    } catch {}

    return null;
  }

  function extractSlackCookie() {
    // The 'd' cookie is needed alongside xoxc tokens
    try {
      const match = document.cookie.match(/d=(xoxd-[^;]+)/);
      if (match) return match[1];
    } catch {}
    return null;
  }

  function getWorkspaceInfo() {
    // Extract team ID and current channel from URL
    const urlMatch = window.location.pathname.match(/\/client\/([A-Z0-9]+)\/([A-Z0-9]+)/);
    return {
      teamId: urlMatch?.[1] || null,
      channelId: urlMatch?.[2] || null,
    };
  }

  const SELECTORS = {
    messageContainer: [
      '[data-qa="virtual-list-item"]',
      '[data-qa="message_container"]',
      ".c-virtual_list__item",
      ".c-message_kit__message",
    ],
    messageText: [
      '[data-qa="message-text"]',
      ".p-rich_text_section",
      ".c-message_kit__text",
      ".p-block_kit_renderer",
    ],
    messageSender: [
      '[data-qa="message_sender_name"]',
      ".c-message__sender_button",
      ".c-message_kit__sender",
      'button[data-message-sender]',
    ],
    messageTimestamp: [
      '[data-qa="message_time"]',
      ".c-timestamp",
      ".c-link--muted",
    ],
    channelName: [
      '[data-qa="channel_name"]',
      ".p-view_header__channel_title",
      '[data-qa="channel-header-channel-name"]',
      ".c-channel_entity__name",
    ],
    scrollContainer: [
      ".c-virtual_list__scroll_container",
      '[data-qa="slack_kit_list"]',
      ".c-scrollbar__hider",
      ".p-message_pane__top_banners ~ div",
    ],
  };

  function queryWithFallbacks(root, selectors) {
    for (const sel of selectors) {
      const el = root.querySelector(sel);
      if (el) return el;
    }
    return null;
  }

  function queryAllWithFallbacks(root, selectors) {
    for (const sel of selectors) {
      const els = root.querySelectorAll(sel);
      if (els.length > 0) return Array.from(els);
    }
    return [];
  }

  function getChannelName() {
    const el = queryWithFallbacks(document, SELECTORS.channelName);
    return el?.textContent?.trim() || "Unknown Channel";
  }

  function scrapeMessages() {
    const messageEls = queryAllWithFallbacks(document, SELECTORS.messageContainer);
    const messages = [];
    let lastSender = "Unknown";

    for (const msgEl of messageEls) {
      const textEl = queryWithFallbacks(msgEl, SELECTORS.messageText);
      const senderEl = queryWithFallbacks(msgEl, SELECTORS.messageSender);
      const timeEl = queryWithFallbacks(msgEl, SELECTORS.messageTimestamp);

      const text = textEl?.textContent?.trim();
      if (!text) continue;

      const sender = senderEl?.textContent?.trim() || lastSender;
      if (senderEl) lastSender = sender;
      const timestamp = timeEl?.textContent?.trim() || timeEl?.getAttribute("aria-label") || "";

      messages.push({ user: sender, text, timestamp });
    }

    return messages;
  }

  // --- Auto-scroll to load more messages ---

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function findAllScrollables() {
    // Find ALL scrollable elements on the page and return them sorted by size
    const candidates = [];
    const allEls = document.querySelectorAll("*");
    for (const el of allEls) {
      if (el.scrollHeight > el.clientHeight + 100 && el.clientHeight > 200) {
        const style = window.getComputedStyle(el);
        const ov = style.overflowY;
        if (ov === "auto" || ov === "scroll" || ov === "overlay" || ov === "hidden") {
          candidates.push({ el, height: el.scrollHeight });
        }
      }
    }
    candidates.sort((a, b) => b.height - a.height);
    return candidates.map((c) => c.el);
  }

  // Simulate Page Up keypress — Slack's keyboard handler responds to this
  function simulatePageUp() {
    const active = document.activeElement || document.body;
    const event = new KeyboardEvent("keydown", {
      key: "PageUp",
      code: "PageUp",
      keyCode: 33,
      which: 33,
      bubbles: true,
      cancelable: true,
    });
    active.dispatchEvent(event);
  }

  // Try multiple scroll strategies
  async function scrollUp(scrollables) {
    // Strategy 1: Simulate Page Up key (Slack handles this)
    simulatePageUp();

    // Strategy 2: Also directly scroll all candidate containers
    for (const el of scrollables.slice(0, 3)) {
      el.scrollBy(0, -el.clientHeight * 0.7);
    }

    // Strategy 3: Find element with role=list or similar and scroll it
    const listEl = document.querySelector('[role="list"]') ||
                   document.querySelector('[role="listbox"]') ||
                   document.querySelector('[data-qa="message_list"]');
    if (listEl) {
      let scrollParent = listEl.parentElement;
      while (scrollParent) {
        if (scrollParent.scrollHeight > scrollParent.clientHeight) {
          scrollParent.scrollBy(0, -scrollParent.clientHeight * 0.7);
          break;
        }
        scrollParent = scrollParent.parentElement;
      }
    }
  }

  // Scrolls up repeatedly, collecting messages at each step.
  async function scrollAndCollect(onProgress) {
    const allMessages = new Map();

    // Collect what's currently visible
    for (const msg of scrapeMessages()) {
      const key = `${msg.user}|${msg.timestamp}|${msg.text.slice(0, 60)}`;
      allMessages.set(key, msg);
    }

    // First, click on the message pane to make sure it has focus
    const msgPane = document.querySelector('[data-qa="message_list"]') ||
                    document.querySelector('.c-message_list') ||
                    queryAllWithFallbacks(document, SELECTORS.messageContainer)[0]?.closest('[class*="message"]');
    if (msgPane) msgPane.click();
    await sleep(300);

    const scrollables = findAllScrollables();
    const maxAttempts = 60;
    let noNewCount = 0;

    for (let i = 0; i < maxAttempts; i++) {
      const prevSize = allMessages.size;

      await scrollUp(scrollables);
      await sleep(1500);

      // Collect messages after scroll
      for (const msg of scrapeMessages()) {
        const key = `${msg.user}|${msg.timestamp}|${msg.text.slice(0, 60)}`;
        allMessages.set(key, msg);
      }

      if (onProgress) {
        onProgress(allMessages.size, i + 1);
      }

      if (allMessages.size === prevSize) {
        noNewCount++;
        if (noNewCount >= 4) break; // No new messages 4 times in a row = reached the top
      } else {
        noNewCount = 0;
      }
    }

    // Scroll back to bottom: Ctrl+End or just scroll all containers down
    const endEvent = new KeyboardEvent("keydown", {
      key: "End",
      code: "End",
      keyCode: 35,
      which: 35,
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    (document.activeElement || document.body).dispatchEvent(endEvent);

    for (const el of scrollables.slice(0, 3)) {
      el.scrollTo(0, el.scrollHeight);
    }

    return Array.from(allMessages.values());
  }

  // --- Floating UI ---

  function createUI() {
    if (document.getElementById("slack-claude-btn")) return;

    const container = document.createElement("div");
    container.id = "slack-claude-btn";
    container.innerHTML = `
      <button id="slack-claude-trigger" title="Analyze with Claude">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
          <path d="M12 7v4M12 15h.01"/>
        </svg>
        <span>Analyze</span>
      </button>
      <div id="slack-claude-menu" class="slack-claude-hidden">
        <div class="slack-claude-menu-header">
          <span id="slack-claude-channel-name"></span>
          <span id="slack-claude-msg-count"></span>
        </div>
        <div class="slack-claude-scope">
          <label>
            <input type="radio" name="slack-claude-scope" value="api" checked> Last 24 hours + threads (via API)
          </label>
          <label>
            <input type="radio" name="slack-claude-scope" value="visible"> Visible messages only (quick)
          </label>
        </div>
        <button data-prompt="Summarize the key points and decisions from this conversation.">Summarize</button>
        <button data-prompt="What happened in the last 24 hours? Give a chronological summary.">Last 24 Hours</button>
        <button data-prompt="List all action items and who is responsible for each.">Action Items</button>
        <button data-prompt="What questions were raised and are any still unanswered?">Open Questions</button>
        <button data-prompt="What are the key technical decisions and their rationale?">Tech Decisions</button>
        <button data-prompt="What are the blockers or risks mentioned?">Blockers & Risks</button>
        <div class="slack-claude-custom">
          <input type="text" placeholder="Ask anything about this conversation..." id="slack-claude-custom-input">
          <button id="slack-claude-custom-go">Go</button>
        </div>
      </div>
      <div id="slack-claude-result" class="slack-claude-hidden">
        <div class="slack-claude-result-header">
          <span>Claude Analysis</span>
          <button id="slack-claude-close">✕</button>
        </div>
        <div id="slack-claude-result-content"></div>
      </div>
    `;
    document.body.appendChild(container);

    const trigger = document.getElementById("slack-claude-trigger");
    const menu = document.getElementById("slack-claude-menu");
    const resultPanel = document.getElementById("slack-claude-result");
    const resultContent = document.getElementById("slack-claude-result-content");
    const closeBtn = document.getElementById("slack-claude-close");
    const customInput = document.getElementById("slack-claude-custom-input");
    const customGo = document.getElementById("slack-claude-custom-go");
    const channelNameEl = document.getElementById("slack-claude-channel-name");
    const msgCountEl = document.getElementById("slack-claude-msg-count");

    trigger.addEventListener("click", () => {
      const messages = scrapeMessages();
      channelNameEl.textContent = getChannelName();
      msgCountEl.textContent = `${messages.length} messages visible`;
      menu.classList.toggle("slack-claude-hidden");
      resultPanel.classList.add("slack-claude-hidden");
    });

    closeBtn.addEventListener("click", () => {
      resultPanel.classList.add("slack-claude-hidden");
    });

    menu.querySelectorAll("button[data-prompt]").forEach((btn) => {
      btn.addEventListener("click", () => runAnalysis(btn.dataset.prompt));
    });

    customGo.addEventListener("click", () => {
      const prompt = customInput.value.trim();
      if (prompt) runAnalysis(prompt);
    });

    customInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        const prompt = customInput.value.trim();
        if (prompt) runAnalysis(prompt);
      }
    });

    document.addEventListener("click", (e) => {
      if (!container.contains(e.target)) {
        menu.classList.add("slack-claude-hidden");
      }
    });

    function getSelectedScope() {
      const radio = document.querySelector('input[name="slack-claude-scope"]:checked');
      return radio?.value || "api";
    }

    async function runAnalysis(prompt) {
      menu.classList.add("slack-claude-hidden");
      resultPanel.classList.remove("slack-claude-hidden");

      const scope = getSelectedScope();

      if (scope === "visible") {
        // Just scrape what's on screen
        const messages = scrapeMessages();
        if (messages.length === 0) {
          showResult('<p class="slack-claude-error">No messages found on this page.</p>');
          return;
        }
        resultContent.innerHTML = `
          <div class="slack-claude-loading">
            <div class="slack-claude-spinner"></div>
            Analyzing ${messages.length} visible messages...
          </div>`;

        try {
          const response = await chrome.runtime.sendMessage({
            action: "analyze",
            messages,
            channelName: getChannelName(),
            prompt,
          });
          if (response.error) throw new Error(response.error);
          showResult(simpleMarkdown(response.analysis));
        } catch (err) {
          showResult(`<p class="slack-claude-error">${err.message}</p>`);
        }
      } else {
        // Use Slack API with extracted token
        resultContent.innerHTML = `
          <div class="slack-claude-loading">
            <div class="slack-claude-spinner"></div>
            <span>Fetching messages via Slack API (last 24 hours + threads)...</span>
          </div>`;

        const token = extractSlackToken();
        const cookie = extractSlackCookie();
        const workspace = getWorkspaceInfo();

        if (!token) {
          showResult('<p class="slack-claude-error">Could not extract Slack session token. Try refreshing the Slack page.</p>');
          return;
        }

        if (!workspace.channelId) {
          showResult('<p class="slack-claude-error">Could not detect channel ID from URL. Navigate to a specific channel.</p>');
          return;
        }

        try {
          const response = await chrome.runtime.sendMessage({
            action: "analyzeChannel",
            token,
            cookie,
            channelId: workspace.channelId,
            channelName: getChannelName(),
            prompt,
            hoursBack: 24,
            includeThreads: true,
          });

          if (response.error) throw new Error(response.error);
          const header = `<p class="slack-claude-meta">Analyzed ${response.messageCount} messages (last 24h + threads)</p>`;
          showResult(header + simpleMarkdown(response.analysis));
        } catch (err) {
          showResult(`<p class="slack-claude-error">${err.message}</p>`);
        }
      }
    }

    function showResult(html) {
      resultPanel.classList.remove("slack-claude-hidden");
      resultContent.innerHTML = html;
    }
  }

  function simpleMarkdown(md) {
    return md
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/^### (.+)$/gm, "<h4>$1</h4>")
      .replace(/^## (.+)$/gm, "<h3>$1</h3>")
      .replace(/^# (.+)$/gm, "<h2>$1</h2>")
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/\*(.+?)\*/g, "<em>$1</em>")
      .replace(/`(.+?)`/g, "<code>$1</code>")
      .replace(/^- (.+)$/gm, "<li>$1</li>")
      .replace(/\n{2,}/g, "</p><p>")
      .replace(/\n/g, "<br>")
      .replace(/^/, "<p>")
      .replace(/$/, "</p>");
  }

  // Listen for messages from popup and background
  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "scrapeMessages") {
      const messages = scrapeMessages();
      const channelName = getChannelName();
      sendResponse({ messages, channelName });
    } else if (request.action === "scrapeWithScroll") {
      scrollAndCollect().then((messages) => {
        const channelName = getChannelName();
        sendResponse({ messages, channelName });
      });
      return true;
    } else if (request.action === "getSlackContext") {
      const token = extractSlackToken();
      const cookie = extractSlackCookie();
      const workspace = getWorkspaceInfo();
      const channelName = getChannelName();
      sendResponse({ token, cookie, channelName, ...workspace });
    }
    return true;
  });

  // Initialize
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", createUI);
  } else {
    createUI();
  }

  // Re-inject on SPA navigation
  let lastUrl = location.href;
  new MutationObserver(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      createUI();
    }
  }).observe(document.body, { subtree: true, childList: true });
})();
