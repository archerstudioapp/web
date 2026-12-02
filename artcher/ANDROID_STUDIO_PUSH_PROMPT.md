# Android Studio prompt: ARTcher push notifications

Update the existing ARTcher Android app to provide reliable Firebase Cloud Messaging (FCM) notifications for Android 8+ and keep it compatible with the website's existing notification bridge. First inspect the current project, package name, WebView setup, Firebase configuration, Gradle versions, and notification code; extend existing patterns instead of replacing the app architecture. Do not put Firebase server credentials or service-account keys in the app or website.

## Required Android behavior

- Add or update an `AndroidPush` JavaScript interface on the ARTcher WebView. Expose these methods with the exact names and signatures expected by the website:
  - `requestPermission()`: request `POST_NOTIFICATIONS` on Android 13+ from the Activity/UI thread, and report denial clearly. Do not prompt repeatedly after denial.
  - `getToken()`: return the most recently cached FCM registration token (or an empty string until one is available).
  - `showLocal(title, body, payloadJson)`: show a local notification for a foreground event using a notification channel, app icon, stable notification ID, and the supplied JSON payload.
  - `consumePendingOpen()`: return and clear a notification payload saved when the user tapped a notification before the WebView was ready.
- Implement `FirebaseMessagingService` token refresh handling. Cache the token and invoke `window.onPushToken(token)` in the WebView on the main thread once the page is ready. Ensure page startup can still retrieve a cached token through `getToken()`.
- Register/update that token through the existing website flow (`fwRegisterDevice`); do not invent a new endpoint or ship server credentials in the client. The page already provides `key`, `dev`, `token`, `platform: "android"`, `prefs`, and `name`.
- The existing Apps Script sends FCM HTTP v1 **data-only** messages. Read `RemoteMessage.getData()`; do not expect `RemoteMessage.getNotification()`. Its data keys are `id`, `type`, `title`, `body`, `entryId`, `event`, and `ts` (all values arrive as strings).
- Handle incoming FCM messages in foreground and background. Background delivery must create a visible notification even if the app process/WebView is closed. Use the Android 8+ notification channel and request runtime permission where required.
- Deduplicate by notification `id` across FCM delivery and the website's live notification path (`AndroidPush.showLocal`), so one event cannot create two Android notifications. In the background, the native service is responsible for displaying the data-only FCM message.
- Put the notification payload into the `PendingIntent`. On tap, persist it until the WebView is ready, then call `window.onNativeOpen(JSON.stringify(payload))`; if that callback is not ready yet, let the page retrieve the one-time payload through `consumePendingOpen()`.
- Avoid duplicate notifications when FCM data and notification payloads overlap. Respect app notification settings where available and handle missing/invalid payloads without crashing.
- Keep WebView JavaScript bridge methods narrowly scoped, validate inputs, and ensure Activity/WebView calls run on the correct thread.

## Verify

- Build and run the existing Android app; do not only provide code snippets.
- Test API 32 and API 33+ behavior, permission granted/denied, token refresh, foreground delivery, background delivery, process-closed delivery, notification tap before/after WebView load, and launch from a cold start.
- Confirm notification taps reach the correct ARTcher notification/drawing through `onNativeOpen` and that no duplicate alert is shown.
- Confirm the deployed Apps Script has its `FCM_SERVICE_ACCOUNT` Script Property configured for the same Firebase project that issues the Android app's registration tokens. Do not copy the service-account JSON into Android or the website.
- Report changed files, build/test results, any Firebase Console or Gradle setup still required, and exact manual device test steps. The Apps Script `fwTest` action confirms server acceptance, not necessarily delivery to a device; verify a registered Android token and check delivery on a physical device.
