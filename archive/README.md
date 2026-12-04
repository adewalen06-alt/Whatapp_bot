---
title: Topai WhatsApp Bot
emoji: 🤖
colorFrom: green
colorTo: teal
sdk: docker
pinned: false
license: mit
---

# 🤖 Topai WhatsApp Bot — Multi-User Edition

A powerful, multi-user WhatsApp MD bot running on HuggingFace Spaces with a clean web interface for connecting any phone number via **pair code** or **QR code**.

## ✨ Features

- **Multi-User** — Connect as many WhatsApp numbers as you want simultaneously
- **Web UI** — Clean dashboard to connect/disconnect sessions
- **Accounts** — Sign up and log in with a phone number and password
- **Admin Panel** — Manage user configs, stop bots, delete accounts, and control commands globally or per user
- **Pair Code** — Connect without scanning QR (just enter your phone number)
- **QR Code** — Traditional QR code connection
- **Session Persistence** — Sessions survive server restarts
- **YouTube** — Download audio (`.song`) and video (`.video`)
- **TikTok** — Download videos without watermark (`.tiktok`)
- **Instagram** — Download posts and reels (`.ig`)
- **AI Chat** — Built-in AI responses (`.ai`)
- **Sticker Maker** — Convert images to stickers (`.sticker`)
- **QR Generator** — Generate QR from any text (`.qr`)
- **Translation** — 50+ languages (`.tr`)
- **Weather** — Real-time weather, no API key (`.weather`)
- **Group Management** — Full admin tools
- **Fun Commands** — Trivia, quotes, dice, coin flip, and more

## 🚀 Quick Start

### Create an account and connect

1. Open the dashboard URL and create an account with your phone number and password.
2. Choose **Pair Code** or **QR Code**.
3. Follow the on-screen instructions to link the account’s WhatsApp number.
4. Sign in later with the same phone number and password to manage the bot.

The admin account is configured using `ADMIN_PHONE` and `ADMIN_PASSWORD` environment variables. If `ADMIN_PHONE` is blank, `BOT_NUMBER` is used. Set these before starting the server; do not put admin credentials in source files.

YouTube audio and video downloads use `yt-dlp` and FFmpeg. On Linux, Python 3.11 or newer must be available during dependency installation and at runtime; the Docker image installs Python and FFmpeg.

For a local Linux/macOS shell, start the backend from this directory with:

```sh
ADMIN_PHONE=2347026096039 ADMIN_PASSWORD='replace-with-a-strong-password' npm start
```

Replace the example phone and password, keep the password private, and restart the backend after changing either value. Sign out and back in afterward so the dashboard refreshes the account role.

User data is stored under `data/<phone>/config.json`, with Baileys authentication files under `data/<phone>/session/`. Existing account/session data under `sessions/<phone>/` is migrated when the account is read or its bot reconnects.

On backend startup, accounts with `autoConnect` enabled and saved WhatsApp credentials are restored automatically. Transient disconnects retry with increasing delays. If WhatsApp reports that the device was logged out, its credentials are invalidated and the account must be paired again; automatic reconnect cannot restore a revoked link.

If a session closes with WhatsApp status `405`, automatic retries are paused and saved credentials are kept. Check outbound network access and restart once; if the same status persists, use **Reset saved pairing and try again** and link the device again. `ETIMEDOUT` from a command’s external service is a separate network failure and does not by itself mean the WhatsApp session is invalid.

### Using Pair Code (Recommended)

1. Open WhatsApp → **Linked Devices** → **Link a Device**
2. Tap **Link with phone number instead**
3. Enter your phone number
4. Type the 8-digit code shown on the web UI

## 📦 Commands

### 🎵 Media
| Command | Description |
|---------|-------------|
| `.song <name/URL>` | Download YouTube audio |
| `.video <name/URL>` | Download YouTube video |
| `.tiktok <URL>` | Download TikTok video (no watermark) |
| `.ig <URL>` | Download Instagram post/reel |
| `.lyrics <song>` | Find song lyrics |

### 🛠️ Utility
| Command | Description |
|---------|-------------|
| `.sticker` | Convert image to sticker (reply to image) |
| `.qr <text>` | Generate QR code |
| `.tr <lang> <text>` | Translate text |
| `.weather <city>` | Get weather info |
| `.shorten <URL>` | Shorten a URL |
| `.calc <expression>` | Calculator |
| `.ping` | Check bot response time |
| `.info` | Bot info & system stats |

### 🎮 Fun
| Command | Description |
|---------|-------------|
| `.trivia` | Random trivia question |
| `.quote` | Motivational quote |
| `.coinflip` | Flip a coin |
| `.dice [sides]` | Roll a dice |
| `.joke` | Random joke |
| `.dare` / `.truth` | Truth or dare |

### 🤖 AI
| Command | Description |
|---------|-------------|
| `.ai <question>` | Chat with AI |
| `.gptimage <prompt>` | AI image editing |

### 👑 Group Admin
| Command | Description |
|---------|-------------|
| `.kick @user` | Remove member |
| `.promote @user` | Make admin |
| `.demote @user` | Remove admin |
| `.mute` / `.unmute` | Mute/unmute group |
| `.tagall` | Tag all members |
| `.welcome on/off` | Welcome messages |
| `.antilink on/off` | Anti-link protection |

## ⚙️ Environment Variables

| Variable | Description |
|----------|-------------|
| `PORT` | Server port (default: 7860 for HF Spaces) |
| `SESSION_ID` | Pre-loaded session string (optional) |
| `ADMIN_PHONE` | Phone number reserved for admin login (digits with country code) |
| `ADMIN_PASSWORD` | Admin password; use a strong secret |

## 🐳 HuggingFace Spaces Deployment

This bot is pre-configured for HuggingFace Spaces Docker:
- Port: **7860** (Spaces default)
- Persistent user and session data stored in `/app/data/`
- No API keys required for core features

## ⚠️ Disclaimer

This bot is for educational purposes. Using third-party WhatsApp clients may violate WhatsApp's Terms of Service.
