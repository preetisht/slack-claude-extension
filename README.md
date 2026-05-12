# Slack Claude Analyzer — Chrome Extension

A Chrome extension that reads your Slack channels and uses Claude AI to analyze conversations, extract action items, summarize threads, and answer questions about your Slack discussions.

No Slack app or token setup needed — the extension uses your existing Slack browser session.

## Features

- **Full Channel History** — Fetches last 24 hours of messages via Slack's API using your existing session
- **Thread Analysis** — Automatically reads thread replies (not just top-level messages)
- **Preset Prompts** — Summarize, Action Items, Open Questions, Tech Decisions, Blockers & Risks
- **Custom Prompts** — Ask anything about the conversation
- **Floating Button** — Purple "Analyze" button appears on app.slack.com for quick access
- **Side Panel** — View longer results with follow-up questions

## Setup

### 1. Install the Extension

1. Open Chrome and go to `chrome://extensions/`
2. Enable **Developer mode** (top-right toggle)
3. Click **Load unpacked**
4. Select this folder

### 2. Configure LLM Provider

1. Click the extension icon → gear icon (or right-click → Options)
2. Choose a provider (Anthropic, OpenRouter, or custom)
3. Paste your API key
4. Click **Save Settings**

## Usage

1. Go to [app.slack.com](https://app.slack.com) and open any channel
2. Click the purple **Analyze** button (bottom-right corner)
3. Select "Last 24 hours + threads" for full history, or "Visible only" for quick analysis
4. Pick a preset prompt or type your own question
5. Results appear in an overlay panel

You can also use the extension popup (click the icon in Chrome toolbar) for the same functionality.

## File Structure

```
├── manifest.json        — Chrome extension config (Manifest V3)
├── background.js        — Service worker (Slack API + LLM calls)
├── content.js           — Content script injected on app.slack.com
├── content-styles.css   — Styles for the floating UI
├── popup.html/js        — Extension popup
├── sidepanel.html/js    — Side panel for longer results
├── options.html/js      — Settings page (API key config)
├── styles.css           — Shared styles
└── icons/               — Extension icons
```

## How It Works

1. The content script extracts your Slack session token from the browser (you're already logged in)
2. Uses that token to call Slack's API for full message history and thread replies
3. Sends the conversation to your configured LLM (Claude/GPT/etc.) for analysis
4. Displays the result in an overlay or side panel

## Security

- No Slack token is stored — it's extracted fresh from your active session each time
- LLM API key is stored locally in `chrome.storage.local`
- No data is sent anywhere except Slack's API and your chosen LLM provider
