const PROVIDER_CONFIG = {
  anthropic: {
    help: 'Using your Claude API key from <a href="https://platform.claude.ai/settings/workspaces/default/keys" target="_blank">platform.claude.ai</a>.',
    placeholder: "sk-ant-api03-...",
    baseUrl: "https://api.anthropic.com/v1",
    models: [
      { id: "claude-sonnet-4-20250514", label: "Claude Sonnet 4" },
      { id: "claude-3-5-sonnet-latest", label: "Claude 3.5 Sonnet (latest)" },
      { id: "claude-3-5-haiku-latest", label: "Claude 3.5 Haiku (latest)" },
      { id: "claude-3-7-sonnet-latest", label: "Claude 3.7 Sonnet (latest)" },
    ],
  },
  openrouter: {
    help: 'Get an API key from <a href="https://openrouter.ai/keys" target="_blank">openrouter.ai/keys</a>. Access to Claude, GPT-4, Gemini, and 200+ models.',
    placeholder: "sk-or-v1-...",
    baseUrl: "https://openrouter.ai/api/v1",
    models: [
      { id: "anthropic/claude-3.5-sonnet", label: "Claude 3.5 Sonnet" },
      { id: "anthropic/claude-3.5-haiku", label: "Claude 3.5 Haiku (fast)" },
      { id: "openai/gpt-4o", label: "GPT-4o" },
      { id: "openai/gpt-4o-mini", label: "GPT-4o Mini (cheap)" },
      { id: "google/gemini-2.5-flash-preview", label: "Gemini 2.5 Flash" },
    ],
  },
  "openai-compatible": {
    help: "Enter the base URL of any OpenAI-compatible API (e.g. LM Studio, Ollama, Together, Groq, etc.)",
    placeholder: "your-api-key",
    baseUrl: "",
    models: [
      { id: "custom", label: "Enter model ID in the field" },
    ],
  },
};

document.addEventListener("DOMContentLoaded", async () => {
  const llmProviderSelect = document.getElementById("llmProvider");
  const llmApiKeyInput = document.getElementById("llmApiKey");
  const llmBaseUrlInput = document.getElementById("llmBaseUrl");
  const llmModelSelect = document.getElementById("llmModel");
  const baseUrlField = document.getElementById("baseUrlField");
  const providerHelp = document.getElementById("providerHelp");
  const saveBtn = document.getElementById("saveBtn");
  const saveStatus = document.getElementById("saveStatus");
  const testLlmBtn = document.getElementById("testLlm");
  const testResult = document.getElementById("testResult");

  function updateProviderUI(provider) {
    const config = PROVIDER_CONFIG[provider];
    providerHelp.innerHTML = config.help;
    llmApiKeyInput.placeholder = config.placeholder;

    if (provider === "openai-compatible") {
      baseUrlField.classList.remove("hidden");
    } else {
      baseUrlField.classList.add("hidden");
      llmBaseUrlInput.value = config.baseUrl;
    }

    llmModelSelect.innerHTML = "";
    config.models.forEach((m) => {
      const opt = document.createElement("option");
      opt.value = m.id;
      opt.textContent = m.label;
      llmModelSelect.appendChild(opt);
    });
  }

  const customModelInput = document.getElementById("customModel");

  // Load saved values
  const stored = await chrome.storage.local.get([
    "llmProvider", "llmApiKey", "llmModel", "llmBaseUrl", "customModel",
  ]);
  if (stored.llmProvider) llmProviderSelect.value = stored.llmProvider;
  if (stored.llmApiKey) llmApiKeyInput.value = stored.llmApiKey;
  if (stored.customModel) customModelInput.value = stored.customModel;

  updateProviderUI(llmProviderSelect.value);

  if (stored.llmModel) llmModelSelect.value = stored.llmModel;
  if (stored.llmBaseUrl) llmBaseUrlInput.value = stored.llmBaseUrl;

  llmProviderSelect.addEventListener("change", () => {
    updateProviderUI(llmProviderSelect.value);
  });

  // Toggle visibility
  document.querySelectorAll(".toggle-visibility").forEach((btn) => {
    btn.addEventListener("click", () => {
      const input = document.getElementById(btn.dataset.target);
      if (input.type === "password") {
        input.type = "text";
        btn.textContent = "Hide";
      } else {
        input.type = "password";
        btn.textContent = "Show";
      }
    });
  });

  // Save
  saveBtn.addEventListener("click", async () => {
    const provider = llmProviderSelect.value;
    const config = PROVIDER_CONFIG[provider];
    const baseUrl = provider === "openai-compatible"
      ? llmBaseUrlInput.value.trim()
      : config.baseUrl;

    await chrome.storage.local.set({
      llmProvider: provider,
      llmApiKey: llmApiKeyInput.value.trim(),
      llmModel: customModelInput.value.trim() || llmModelSelect.value,
      llmBaseUrl: baseUrl,
      customModel: customModelInput.value.trim(),
    });
    saveStatus.classList.remove("hidden");
    saveStatus.textContent = "Saved!";
    setTimeout(() => saveStatus.classList.add("hidden"), 2000);
  });

  // Test LLM
  testLlmBtn.addEventListener("click", async () => {
    testResult.classList.remove("hidden");
    testResult.className = "test-result";
    testResult.textContent = "Testing LLM connection...";

    try {
      const key = llmApiKeyInput.value.trim();
      if (!key) throw new Error("Enter an API key first.");

      const provider = llmProviderSelect.value;
      const model = customModelInput.value.trim() || llmModelSelect.value;

      if (provider === "anthropic") {
        await testAnthropic(key, model);
      } else {
        const config = PROVIDER_CONFIG[provider];
        const baseUrl = provider === "openai-compatible"
          ? llmBaseUrlInput.value.trim()
          : config.baseUrl;
        await testOpenAI(key, model, baseUrl);
      }

      testResult.classList.add("success");
      testResult.textContent = "LLM connected successfully!";
    } catch (err) {
      testResult.classList.add("error");
      testResult.textContent = `Error: ${err.message}`;
    }
  });

  // List available models
  const listModelsBtn = document.getElementById("listModels");
  listModelsBtn.addEventListener("click", async () => {
    testResult.classList.remove("hidden");
    testResult.className = "test-result";
    testResult.textContent = "Fetching available models...";

    try {
      const key = llmApiKeyInput.value.trim();
      if (!key) throw new Error("Enter an API key first.");

      const provider = llmProviderSelect.value;
      if (provider === "anthropic") {
        const resp = await fetch("https://api.anthropic.com/v1/models", {
          headers: {
            "x-api-key": key,
            "anthropic-version": "2023-06-01",
            "anthropic-dangerous-direct-browser-access": "true",
          },
        });
        if (!resp.ok) {
          const errBody = await resp.text();
          throw new Error(`HTTP ${resp.status}: ${errBody}`);
        }
        const data = await resp.json();
        const modelIds = (data.data || []).map((m) => m.id).join("\n");
        testResult.classList.add("success");
        testResult.innerHTML = `<strong>Available models:</strong><br><pre style="margin:8px 0;font-size:12px;white-space:pre-wrap">${modelIds || "No models returned"}</pre>`;
      } else {
        testResult.textContent = "Model listing only works for Anthropic provider.";
      }
    } catch (err) {
      testResult.classList.add("error");
      testResult.textContent = `Error: ${err.message}`;
    }
  });

  async function testAnthropic(key, model) {
    const resp = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true",
      },
      body: JSON.stringify({
        model,
        max_tokens: 10,
        messages: [{ role: "user", content: "Say ok" }],
      }),
    });
    if (!resp.ok) {
      const errBody = await resp.text();
      let msg;
      try {
        const parsed = JSON.parse(errBody);
        msg = parsed.error?.message || errBody;
      } catch {
        msg = errBody;
      }
      throw new Error(`HTTP ${resp.status}: ${msg}`);
    }
  }

  async function testOpenAI(key, model, baseUrl) {
    if (!baseUrl) throw new Error("Enter a base URL.");
    const resp = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model,
        max_tokens: 10,
        messages: [{ role: "user", content: "Hi" }],
      }),
    });
    if (!resp.ok) {
      const err = await resp.json().catch(() => ({}));
      throw new Error(err.error?.message || err.message || `HTTP ${resp.status}`);
    }
  }
});
