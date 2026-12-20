# MemoSpace Web Clipper (Manifest V3)

A separate MV3 browser extension that shares the scoped `/api/capture` API.

## Features

- Simplified article, full page, selection, bookmark/URL, YouTube page and visible screenshot capture.
- Context-menu actions: save selection, save page and capture screenshot.
- Metadata extraction (description, author, site name, image, favicon, page images).
- Destination choice: Universal Inbox (link/note item) or a new note; screenshots are saved as note attachments.
- Saved clips search, bookmarks, highlights and annotations live in MemoSpace under **Web clips**.

## Load unpacked (for development/testing)

1. In MemoSpace, open **Web clips** (`/clips`) and create a capture token. The raw token is shown once.
2. Open `chrome://extensions`, enable Developer mode, choose **Load unpacked** and select this `extension/` directory.
3. Open the extension options and paste the API URL (`http://169.58.108.61:8100` for the demo stack) and the capture token.
4. Visit a page, click the MemoSpace toolbar icon, pick a capture type/destination and save. Use the right-click menu for selection/page/screenshot shortcuts.

## Security

- Capture tokens are random 192-bit secrets stored hashed (SHA-256) on the server; only the token prefix is listed afterwards.
- Tokens are scoped to `capture` and to the workspace active when they were created, and can be revoked in **Web clips**.
- Chrome store publishing is blocked until a Chrome Web Store developer account is available; this package is load-unpacked ready only.
