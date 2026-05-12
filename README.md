# Slack Claude Analyzer — Chrome Extension

A Chrome extension that reads your Slack channels and uses Claude AI to analyze conversations, extract action items, summarize threads, and answer questions about your Slack discussions.

## Features

- **Channel Analysis** — Select any channel and analyze the last N messages
- **Thread Analysis** — Analyze specific threads directly from Slack's web UI
- **Preset Prompts** — Quick access to common analyses (Summarize, Action Items, Open Questions, Tech Decisions)
- **Custom Prompts** — Ask anything about the conversation
- **Side Panel** — View longer results in a dedicated side panel with follow-up questions
- **Content Script** — Floating button on app.slack.com for in-context analysis

## Setup

### 1. Install the Extension

1. Open Chrome and go to `chrome://extensions/`
2. Enable **Developer mode** (top-right toggle)
3. Click **Load unpacked**
4. Select the `slack-claude-extension` folder

### 2. Create a Slack App (for the API token)

1. Go to [api.slack.com/apps](https://api.slack.com/apps)
2. Click **Create New App** → **From scratch**
3. Name it anything (e.g., "Claude Analyzer") and select your workspace
4. Go to **OAuth & Permissions** → **User Token Scopes** and add:
   - `channels:history`
   - `channels:read`
   - `groups:history`
   - `groups:read`
   - `users:read`
   - `search:read`
5. Click **Install to Workspace** and authorize
6. Copy the **User OAuth Token** (`xoxp-...` or `xoxe.xoxp-...`)

### 3. Get a Claude API Key

1. Go to [console.anthropic.com](https://console.anthropic.com/settings/keys)
2. Create an API key
3. Copy it (`sk-ant-...`)

### 4. Configure the Extension

1. Click the extension icon → gear icon (or right-click → Options)
2. Paste your Slack token and Claude API key
3. Click **Save Settings**
4. Use the **Test** buttons to verify both connections

## Usage

### From the Popup

1. Click the extension icon in Chrome toolbar
2. Select a channel from the dropdown
3. Choose how many messages to fetch
4. Pick a preset prompt or write your own
5. Click **Analyze**

### From Slack Web App

1. Navigate to any channel or thread on [app.slack.com](https://app.slack.com)
2. Click the floating purple **Analyze** button (bottom-right)
3. Choose a preset or enter a custom question
4. Results appear in an overlay panel

## File Structure

```
slack-claude-extension/
├── manifest.json        — Extension configuration
├── background.js        — Service worker (API calls)
├── popup.html/js        — Extension popup UI
├── sidepanel.html/js    — Side panel for results
├── content.js           — Content script for Slack web
├── content-styles.css   — Content script styles
├── options.html/js      — Settings page
├── styles.css           — Shared popup/panel styles
└── icons/               — Extension icons
```

## Security Notes

- API keys are stored locally in `chrome.storage.local` (never sent anywhere except their respective APIs)
- The extension only communicates with `slack.com` and `api.anthropic.com`
- No data is collected or shared with third parties
