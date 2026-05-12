document.addEventListener("DOMContentLoaded", async () => {
  const analysisContent = document.getElementById("analysisContent");
  const followUpInput = document.getElementById("followUpInput");
  const followUpBtn = document.getElementById("followUpBtn");
  const followUpLoading = document.getElementById("followUpLoading");
  const followUpResult = document.getElementById("followUpResult");

  // Load last analysis from storage
  const stored = await chrome.storage.local.get(["lastAnalysis", "lastPrompt", "lastMessages"]);
  if (stored.lastAnalysis) {
    analysisContent.innerHTML = markdownToHtml(stored.lastAnalysis);
  }

  // Listen for new analysis results
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.lastAnalysis) {
      analysisContent.innerHTML = markdownToHtml(changes.lastAnalysis.newValue);
      followUpResult.classList.add("hidden");
    }
  });

  // Follow-up question
  followUpBtn.addEventListener("click", async () => {
    const question = followUpInput.value.trim();
    if (!question) return;

    followUpLoading.classList.remove("hidden");
    followUpResult.classList.add("hidden");
    followUpBtn.disabled = true;

    try {
      const stored = await chrome.storage.local.get(["lastAnalysis", "lastMessages"]);
      const context = stored.lastMessages
        ? stored.lastMessages.map((m) => `[${m.timestamp}] ${m.user}: ${m.text}`).join("\n")
        : "";

      const response = await chrome.runtime.sendMessage({
        action: "analyze",
        messages: stored.lastMessages || [],
        prompt: `Previous analysis:\n${stored.lastAnalysis}\n\nFollow-up question: ${question}`,
      });

      if (response.error) throw new Error(response.error);

      followUpResult.innerHTML = markdownToHtml(response.analysis);
      followUpResult.classList.remove("hidden");
      followUpInput.value = "";
    } catch (err) {
      followUpResult.innerHTML = `<p class="error">${err.message}</p>`;
      followUpResult.classList.remove("hidden");
    } finally {
      followUpLoading.classList.add("hidden");
      followUpBtn.disabled = false;
    }
  });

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
