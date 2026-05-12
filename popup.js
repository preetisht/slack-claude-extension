document.addEventListener("DOMContentLoaded", async () => {
  const promptInput = document.getElementById("promptInput");
  const analyzeBtn = document.getElementById("analyzeBtn");
  const loading = document.getElementById("loading");
  const results = document.getElementById("results");
  const analysisContent = document.getElementById("analysisContent");
  const errorDiv = document.getElementById("error");
  const configWarning = document.getElementById("configWarning");
  const notOnSlack = document.getElementById("notOnSlack");
  const mainContent = document.getElementById("mainContent");
  const openOptions = document.getElementById("openOptions");
  const settingsBtn = document.getElementById("settingsBtn");
  const channelNameEl = document.getElementById("channelName");
  const msgCountEl = document.getElementById("msgCount");

  // Check config
  const config = await chrome.runtime.sendMessage({ action: "checkConfig" });
  if (!config.hasLlmKey) {
    configWarning.classList.remove("hidden");
  }

  // Open options page
  openOptions.addEventListener("click", (e) => {
    e.preventDefault();
    chrome.runtime.openOptionsPage();
  });
  settingsBtn.addEventListener("click", () => chrome.runtime.openOptionsPage());

  // Check if we're on Slack and scrape messages
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const isSlack = tab?.url?.includes("app.slack.com");

  if (!isSlack) {
    notOnSlack.classList.remove("hidden");
    return;
  }

  mainContent.classList.remove("hidden");

  // Get current page messages
  let currentMessages = [];
  let currentChannel = "";

  try {
    const response = await chrome.tabs.sendMessage(tab.id, { action: "scrapeMessages" });
    currentMessages = response.messages || [];
    currentChannel = response.channelName || "Unknown";
    channelNameEl.textContent = `# ${currentChannel}`;
    msgCountEl.textContent = `${currentMessages.length} messages`;
  } catch {
    msgCountEl.textContent = "Could not read messages — try refreshing Slack";
  }

  // Preset buttons
  document.querySelectorAll(".preset-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      promptInput.value = btn.dataset.prompt;
    });
  });

  // Submit on Enter in the textarea
  promptInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      analyzeBtn.click();
    }
  });

  // Analyze
  analyzeBtn.addEventListener("click", async () => {
    const prompt = promptInput.value.trim();
    if (!prompt) return showError("Please enter what you want to know.");

    const scope = document.querySelector('input[name="scope"]:checked')?.value || "api";

    hideError();
    results.classList.add("hidden");
    loading.classList.remove("hidden");
    analyzeBtn.disabled = true;

    try {
      let response;

      if (scope === "api") {
        // Get Slack context from content script, then use API
        const ctx = await chrome.tabs.sendMessage(tab.id, { action: "getSlackContext" });

        if (!ctx.token) throw new Error("Could not extract Slack token. Try refreshing Slack.");
        if (!ctx.channelId) throw new Error("Could not detect channel. Navigate to a specific channel.");

        response = await chrome.runtime.sendMessage({
          action: "analyzeChannel",
          token: ctx.token,
          cookie: ctx.cookie,
          channelId: ctx.channelId,
          channelName: ctx.channelName || currentChannel,
          prompt,
          hoursBack: 24,
          includeThreads: true,
        });
      } else {
        // Scrape visible messages
        const scraped = await chrome.tabs.sendMessage(tab.id, { action: "scrapeMessages" });
        currentMessages = scraped.messages || [];
        currentChannel = scraped.channelName || "Unknown";

        if (currentMessages.length === 0) throw new Error("No messages found on the page.");

        response = await chrome.runtime.sendMessage({
          action: "analyze",
          messages: currentMessages,
          channelName: currentChannel,
          prompt,
        });
      }

      if (response.error) throw new Error(response.error);

      const header = response.messageCount
        ? `<p style="color:#6b3fa0;font-size:12px;margin-bottom:8px;"><strong>${response.messageCount} messages analyzed (24h + threads)</strong></p>`
        : "";
      analysisContent.innerHTML = header + markdownToHtml(response.analysis);
      results.classList.remove("hidden");
    } catch (err) {
      showError(err.message);
    } finally {
      loading.classList.add("hidden");
      analyzeBtn.disabled = false;
    }
  });

  function showError(msg) {
    errorDiv.textContent = msg;
    errorDiv.classList.remove("hidden");
  }

  function hideError() {
    errorDiv.classList.add("hidden");
  }

  function markdownToHtml(md) {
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
      .replace(/(<li>.*<\/li>)/s, "<ul>$1</ul>")
      .replace(/\n{2,}/g, "</p><p>")
      .replace(/\n/g, "<br>")
      .replace(/^/, "<p>")
      .replace(/$/, "</p>");
  }
});
