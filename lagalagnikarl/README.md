# Lagalag ni Karl

The mobile-first app entry point is `lagalag.html`. It includes a local A4 editor, PDF-to-page conversion, an in-app feature walkthrough, a side-by-side book reader, account and notification dialogs, reactions, friend feeds, and a release catalog.

## Deploy the account backend

The page is deliberately gated: account and publishing requests remain off until `?action=ping` reports the version 1.3.0 `persistentSessions` and `pdfArchiveChunks` features. The configured Apps Script URL may still point to the older deployment. Sign-in remains paused until the updated script is deployed.

1. Create or open a Google Apps Script project and replace its source with `backend/Code.gs`.
2. Create a Google spreadsheet for app data and a Drive folder for uploaded book pages. In **Project Settings → Script Properties**, set:
   - `SPREADSHEET_ID` — the spreadsheet ID.
   - `ROOT_FOLDER_ID` — the Drive folder ID.
   - `PASSWORD_PEPPER` — a randomly generated secret with at least 32 characters. Keep it out of the repository and never put it in frontend code.
   - `GETILLUSTRATIONS_API_KEY` — the app owner's GetIllustrations key. Store it only in Script Properties, not in the page or a browser. Rotate any key previously pasted into chat or stored in a browser before configuring it here.
3. Deploy as a **Web app**, executing as the account that owns the spreadsheet and Drive folder. Set access to **Anyone** so the public app and share links can reach the API. Review the Apps Script permissions requested by the deployment.
4. Update the existing web-app deployment to a new version, or create a new deployment. If the deployment URL changes, set `window.LAGALAG_API_URL` in `lagalag.html` before `resources/js/lagalagnikarl.js` loads.
5. Open the app and confirm the account area says books are ready to sync before registering or signing in.

The backend creates and extends its spreadsheet tables on first use. Public books are shared as viewable Drive files. Private and friends-only pages remain private in Drive; focus links use a long, unguessable bearer token, so anyone receiving one can view that book. Treat shared links as public.

The current password storage is unique-salt, server-pepper HMAC-SHA-256. It is not a dedicated slow password KDF such as Argon2id or scrypt, so do not use this deployment for sensitive or regulated data. Existing legacy accounts with passwords shorter than 12 characters are asked to upgrade after login.

## App features and storage

- Books created from the editor or PDF batch use strict A4 portrait pages at 1240 × 1754 pixels. Pages are saved as PNG, with a smaller JPEG used only when a page image is over 2.4 MB. The app archives the pages in an A4 PDF, then uploads page images in groups of one or two, up to 50 pages total.
- Published books start with a designed A4 front cover showing the title, author, ARCHERSTUDIO branding, and publication date, followed by uploaded pages and a matching back cover. Both covers count toward the 50-page limit, leaving room for up to 48 uploaded pages.
- The PDF archive is sent to Drive first. Page images are uploaded afterward, so an interrupted upload may leave an archive in Drive until the remaining pages are sent.
- Public books load their page links together and fetch the actual images lazily. Private books load small groups of protected page images as you turn. StPageFlip handles complete books; the lightweight reader remains available for private books and as a fallback.
- The A4 editor includes eight editable page layouts, movable text and pictures, full-page photos, and custom page backgrounds.
- A compact icon toolbar opens a docked, toggleable side panel for uploads, stickers, text, photo editing, layouts, backgrounds, layers, travel stamps/cards/QR codes, and book publishing. On phones the panel slides up from the bottom and can be dragged down to close.
- Resize text or pictures from any side or corner. Side handles adjust one direction; picture corners keep their proportions. Text can use four font styles and keeps its anchored edge when resized.
- Tap text on the page to edit it with the keyboard; desktop and mobile use the same in-place editor.
- The local photo gallery and page drafts store image data in IndexedDB, keeping large pictures out of localStorage. Existing gallery and draft pictures are migrated on first load. Pictures added to the page, including full-page photos, are saved to the gallery automatically. Tap a photo to add it, drag it onto the page, or replace a selected picture from its floating tools. Background photos can also be adjusted.
- The full-screen home view is a mountain-scene landing page. Books remain available from the Book view.
- The Friends view presents shared travel books in a scrollable feed, with search across book titles, friend names/usernames, and themes. Friends can be added by exact username; visibility settings control which books appear in the feed.
- The asset finder searches stickers and Twitch emotes through [StickersAPI](https://stickerapi.sbs/docs), plus illustrations and icons through [GetIllustrations](https://getillustrations.com/illustrations-api/docs) when signed in. Illustration search uses an authenticated Apps Script proxy to avoid browser CORS errors and keep the API key out of the frontend. Asset usage rights remain with their creators, so check the source terms before sharing or publishing.
- Travel tools create red souvenir-style stamps with today's date and, when requested, browser location, a full address from OpenStreetMap's Nominatim service, coordinates, and elevation from Open-Meteo. Location access is user-triggered, and the address lookup is attributed in the app. One-to-four-photo Polaroids and horizontal or vertical filmstrips use individually replaceable picture frames that move together as a group.
- The Layers panel opens from the toolbar and shows front-to-back order; reorder by dragging or using the move buttons, and change visibility, locking, or remove a layer with an in-app confirmation.
- Adding a page keeps the current design open and asks whether to keep editing or start a fresh page. Clearing the page and replacing it with a layout also use in-app confirmations.
- Editor changes, including placed pictures, are saved in this browser. Image data and queued book pages, including their editable snapshots, are stored in IndexedDB; small draft and gallery details remain in localStorage. Queued pages are restored after a refresh.
- Account preferences, friends, reactions, notifications, and book metadata are stored in the configured spreadsheet. Page images are stored in the configured Drive folder.
- The account session token is kept in browser local storage; passwords are not stored. Sessions do not expire automatically: the backend stores only a peppered token hash in its `Sessions` sheet and removes it when you sign out. Deploy the version 1.3.0 backend to enable persistent sessions and revocation. A still-active legacy session is migrated from the old cache when used; an already-expired legacy session requires signing in again.
- Since sessions have no automatic expiry, protect your browser profile and sign out on shared devices. A lost session token remains usable until that session is explicitly revoked.
- Editor undo/redo history is held in memory for the current editing session. Use Ctrl/Cmd+Z and Ctrl/Cmd+Y (or Shift+Z), Ctrl/Cmd+D to duplicate, Delete to remove, and arrow keys to nudge (Shift+arrow for larger steps).
- A custom MP3 page-turn sound can be stored in this browser from More → Preferences; it is local to this device and limited to 5 MB.
- PDF import loads PDF.js from a CDN on first use and needs an internet connection.
- `download/version.json` is the source for the app catalog and displayed app/website versions.

## Local-only mode

When the book service is unavailable, the feature walkthrough and A4 editor remain usable. No sample books are shown. Login and publishing are paused; the app does not send account details to an older service.
