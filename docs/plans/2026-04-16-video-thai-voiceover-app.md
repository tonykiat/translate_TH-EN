# English-to-Thai MP4 Voiceover App Implementation Plan

> For Hermes: use subagent-driven-development if executing this plan task-by-task.

Goal: Build a new app for tonyai that accepts an English MP4, transcribes the speech, translates it to Thai, generates Thai voice-over audio, muxes the new audio back into the MP4, and returns a downloadable Thai-version video.

Architecture: Keep this separate from the existing document dashboard so we do not destabilize ts.tonyai.au. Create a new standalone Node/React app plus a Python worker pipeline. The web app handles auth, uploads, job tracking, and downloads. The worker handles ffmpeg, transcription, translation, TTS, and final muxing. Expose it behind Caddy on a new subdomain.

Tech stack:
- Frontend: React + Vite
- API server: Node.js + Express + Postgres
- Worker: Python 3 pipeline scripts
- Media: ffmpeg
- Storage: local disk under /home/paperclip/video_dubber
- Reverse proxy: Caddy
- Optional AI providers for MVP: OpenAI/Deepgram/ElevenLabs or equivalent

Recommended subdomain:
- dub.tonyai.au or vt.tonyai.au

Recommended product/workspace name inside Paperclip:
- Thai Video Voiceover
- English -> Thai Video Dubbing

Why this shape:
- ffmpeg is already installed on the VPS
- speech/translation/TTS Python packages are not currently installed
- API-first MVP is the fastest path to working results
- keeping this separate from /root/translation-dashboard-app reduces risk

---

## Phase 0: Product decisions

Before implementation, lock these decisions:
1. Subdomain: dub.tonyai.au or vt.tonyai.au
2. Workspace/company name in Paperclip
3. Provider choice:
   - Fast MVP: cloud APIs for ASR + translation + TTS
   - Later: replace some stages with self-hosted models
4. Voice style:
   - female Thai narrator
   - male Thai narrator
   - optional multiple voices later
5. Output policy:
   - replace original audio entirely, or
   - keep original at low volume under Thai dub

Acceptance criteria:
- User uploads one MP4 in English
- User receives Thai MP4 plus transcript artifacts
- Job can be retried safely
- Status is visible in browser
- Admin can inspect failed jobs

---

## Phase 1: Create isolated app skeleton

Objective: create a new app separate from ts.tonyai.au.

Files:
- Create: /root/video-dub-app/package.json
- Create: /root/video-dub-app/server/index.js
- Create: /root/video-dub-app/server/config.js
- Create: /root/video-dub-app/server/db.js
- Create: /root/video-dub-app/server/initDb.js
- Create: /root/video-dub-app/client/package.json
- Create: /root/video-dub-app/client/src/main.jsx
- Create: /root/video-dub-app/client/src/App.jsx
- Create: /root/video-dub-app/.env.example
- Create: /root/video-dub-app/README.md

Steps:
1. Copy the overall shape of /root/translation-dashboard-app, but do not reuse its database or routes.
2. Keep one dedicated Postgres database for this app, for example video_dub_dashboard.
3. Run on localhost port 4310 so it fits the current Caddy + systemd pattern.
4. Keep auth simple: email/password + admin approval, matching the pattern already used in translation-dashboard-app.

Verification:
- npm install succeeds in /root/video-dub-app and /root/video-dub-app/client
- frontend builds
- server starts on 127.0.0.1:4310
- GET /health returns 200

---

## Phase 2: Add database schema for video jobs

Objective: store uploads, processing state, outputs, and errors.

Files:
- Create: /root/video-dub-app/server/initDb.js
- Create: /root/video-dub-app/server/videoJobStore.js
- Modify: /root/video-dub-app/server/db.js

Schema to add:
- users
- session
- video_jobs
- video_job_events

Suggested video_jobs columns:
- id SERIAL PRIMARY KEY
- source_filename TEXT NOT NULL
- source_video_path TEXT NOT NULL
- source_audio_path TEXT
- transcript_json_path TEXT
- translated_json_path TEXT
- thai_audio_path TEXT
- output_video_path TEXT
- status TEXT NOT NULL CHECK status IN ('uploaded','queued','extracting_audio','transcribing','translating','generating_voice','muxing','done','failed')
- progress_percent NUMERIC(5,2) NOT NULL DEFAULT 0
- source_language TEXT NOT NULL DEFAULT 'en'
- target_language TEXT NOT NULL DEFAULT 'th'
- selected_voice TEXT NOT NULL DEFAULT 'th-female-1'
- keep_original_audio BOOLEAN NOT NULL DEFAULT false
- provider_bundle TEXT NOT NULL
- duration_seconds NUMERIC(10,2)
- error_message TEXT
- created_by INTEGER REFERENCES users(id)
- created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
- updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()

Suggested video_job_events columns:
- id SERIAL PRIMARY KEY
- job_id INTEGER NOT NULL REFERENCES video_jobs(id) ON DELETE CASCADE
- stage TEXT NOT NULL
- message TEXT NOT NULL
- created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()

Verification:
- node server/initDb.js creates the schema
- a seed admin user is inserted
- INSERT/SELECT on video_jobs works

---

## Phase 3: Build upload + auth API

Objective: let approved users log in, upload MP4s, and create jobs.

Files:
- Create: /root/video-dub-app/server/routes/auth.js
- Create: /root/video-dub-app/server/routes/jobs.js
- Modify: /root/video-dub-app/server/index.js
- Create: /root/video-dub-app/server/storage.js

Required endpoints:
- POST /api/auth/register
- POST /api/auth/login
- POST /api/auth/logout
- GET /api/me
- POST /api/jobs/upload
- GET /api/jobs
- GET /api/jobs/:id
- POST /api/jobs/:id/retry
- GET /api/jobs/:id/download

Upload rules:
- accept only .mp4
- reject files above configured max size
- save uploads under /home/paperclip/video_dubber/uploads
- create one working directory per job under /home/paperclip/video_dubber/jobs/<job-id>

Verification:
- login works
- uploading a small MP4 creates a queued job
- job row is visible in the DB
- uploaded file is stored on disk

---

## Phase 4: Build Python worker pipeline

Objective: process one queued job from start to finish.

Files:
- Create: /root/video-dub-app/worker/run_next.py
- Create: /root/video-dub-app/worker/pipeline_lib.py
- Create: /root/video-dub-app/worker/providers.py
- Create: /root/video-dub-app/worker/requirements.txt
- Create: /root/video-dub-app/worker/sample.env

Working directories:
- /home/paperclip/video_dubber/uploads
- /home/paperclip/video_dubber/jobs
- /home/paperclip/video_dubber/results
- /home/paperclip/video_dubber/tmp

Pipeline stages per job:
1. extract audio from MP4 using ffmpeg
2. transcribe English speech to timestamped segments
3. translate segments from English to Thai
4. generate Thai narration audio from translated segments
5. combine narration segments into one track
6. mux Thai track back into MP4
7. write artifacts and mark job done

Artifact files per job:
- source.mp4
- extracted_audio.wav
- transcript.en.json
- transcript.th.json
- thai_voice.wav or thai_voice.mp3
- output.th.mp4
- manifest.json

Verification:
- python worker/run_next.py processes one sample video end-to-end
- output.th.mp4 exists
- DB status moves through stages

---

## Phase 5: Provider abstraction for MVP

Objective: avoid hard-coding one AI vendor.

Files:
- Create: /root/video-dub-app/worker/providers.py
- Modify: /root/video-dub-app/worker/pipeline_lib.py
- Modify: /root/video-dub-app/server/config.js
- Modify: /root/video-dub-app/.env.example

Provider interface:
- transcribe_audio(path) -> transcript segments
- translate_segments(segments, source='en', target='th') -> translated segments
- synthesize_thai(segments, voice) -> output audio path

MVP recommendation:
- ASR: OpenAI Whisper API or Deepgram
- Translation: OpenAI or Google Translate API
- TTS: ElevenLabs, OpenAI TTS, or Google Cloud TTS with Thai voice support

Required env vars example:
- PORT=4310
- APP_URL=https://dub.tonyai.au
- APP_BASE_PATH=/
- SESSION_SECRET=...
- DATABASE_URL=postgres://...
- VIDEO_STORAGE_ROOT=/home/paperclip/video_dubber
- MAX_UPLOAD_MB=500
- ASR_PROVIDER=...
- ASR_API_KEY=...
- TRANSLATE_PROVIDER=...
- TRANSLATE_API_KEY=...
- TTS_PROVIDER=...
- TTS_API_KEY=...
- DEFAULT_THAI_VOICE=th-female-1

Verification:
- pipeline can swap providers using env only
- missing key errors are explicit and human-readable

---

## Phase 6: Frontend job dashboard

Objective: let users create and monitor jobs without SSH.

Files:
- Create: /root/video-dub-app/client/src/components/AuthScreen.jsx
- Create: /root/video-dub-app/client/src/components/UploadCard.jsx
- Create: /root/video-dub-app/client/src/components/JobList.jsx
- Create: /root/video-dub-app/client/src/components/JobDetail.jsx
- Create: /root/video-dub-app/client/src/components/AdminPanel.jsx
- Modify: /root/video-dub-app/client/src/App.jsx

UI requirements:
- login/register screen
- upload form with:
  - mp4 file input
  - Thai voice selector
  - checkbox for keeping original audio quietly underneath
- jobs table with status, progress, created time, duration, and download link
- job detail page with event log and artifact links
- admin panel for approving users and retrying failed jobs

Verification:
- user can upload from browser
- job list auto-refreshes every 10-15 seconds
- completed jobs show a download button

---

## Phase 7: Background runner and systemd

Objective: make the worker reliable after reboot.

Files:
- Create: /etc/systemd/system/video-dub-app.service
- Create: /etc/systemd/system/video-dub-worker.service
- Create: /etc/systemd/system/video-dub-worker.timer
- Create: /root/video-dub-app/scripts/start-server.sh

Service pattern:
- video-dub-app.service runs Node app on 127.0.0.1:4310
- video-dub-worker.service runs the Python queue processor once
- video-dub-worker.timer runs every minute or 90 seconds

Use the same host style already used on tonyai:
- localhost service
- Caddy reverse proxy in front
- systemd for startup

Verification:
- systemctl start video-dub-app.service succeeds
- timer triggers worker automatically
- queued jobs are processed without manual intervention

---

## Phase 8: Caddy and domain exposure

Objective: publish the app externally.

Files:
- Modify: /etc/caddy/Caddyfile

Add block:
- dub.tonyai.au {
    import common
    reverse_proxy 127.0.0.1:4310
  }

Or if user chooses vt.tonyai.au, replace the hostname accordingly.

Verification:
- caddy validate passes
- systemctl reload caddy succeeds
- curl -I https://dub.tonyai.au returns 200 or redirect to login

---

## Phase 9: Paperclip workspace/company setup

Objective: create a clean business/app identity in Paperclip for this new product.

Files:
- No code required initially; use the Paperclip UI/admin flow
- Optional documentation: /root/video-dub-app/docs/paperclip-workspace-notes.md

Workspace values to use:
- company/workspace name: Thai Video Voiceover
- app description: Upload English MP4 videos and receive Thai voice-over versions
- primary workflow: upload -> process -> review -> download
- admin email: use your chosen owner/admin account

Important note:
- Paperclip should be the management/workspace layer
- the actual media-processing service should still run as its own localhost app on tonyai for reliability and control

Verification:
- Paperclip workspace exists
- workspace metadata matches the new app
- domain and app naming are consistent

---

## Phase 10: Operational safeguards

Objective: make failures debuggable and retries safe.

Files:
- Create: /root/video-dub-app/server/logger.js
- Modify: /root/video-dub-app/server/index.js
- Modify: /root/video-dub-app/worker/pipeline_lib.py
- Create: /root/video-dub-app/docs/operations.md

Must-have safeguards:
- structured per-job logs
- disk cleanup policy for tmp files
- retry button only for failed jobs
- idempotent stage checks so reruns do not duplicate work
- user-facing error messages for unsupported codecs, API failures, oversized files, and timeouts

Verification:
- one forced failure can be retried cleanly
- logs make root cause obvious

---

## Phase 11: Nice-to-have after MVP

Do not block MVP on these:
- subtitle burn-in option
- multiple Thai voices per speaker
- speaker diarization
- original/background music preservation with ducking
- queue priority controls
- webhook/email completion notifications
- S3 object storage instead of local disk
- usage accounting and billing

---

## Execution order

Recommended actual build order:
1. app skeleton
2. DB schema
3. auth + upload API
4. worker with mocked providers
5. frontend upload + status UI
6. real providers
7. systemd services
8. Caddy domain
9. Paperclip workspace polish

---

## Concrete commands for build phase

Repo bootstrap:
- mkdir -p /root/video-dub-app/{server,client/src,worker,scripts,docs}
- cd /root/video-dub-app
- npm init -y
- npm install express express-session connect-pg-simple cors multer dotenv bcryptjs pg
- npm --prefix client init vite@latest client -- --template react
- python3 -m venv .venv
- . .venv/bin/activate && pip install -r worker/requirements.txt

Server run:
- cd /root/video-dub-app && node server/initDb.js
- cd /root/video-dub-app && node server/index.js

Worker run:
- cd /root/video-dub-app && . .venv/bin/activate && python worker/run_next.py

Frontend build:
- cd /root/video-dub-app && npm --prefix client run build

---

## Definition of done

This project is done when:
- a user can upload an English MP4 from the browser
- the system transcribes, translates, synthesizes Thai audio, and outputs a Thai MP4
- the resulting file is downloadable from the dashboard
- the app survives reboot via systemd
- the app is reachable on its own subdomain through Caddy
- the new product identity/workspace is represented inside Paperclip
