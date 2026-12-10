(function () {
  "use strict";

  const A4_WIDTH = 1240;
  const A4_HEIGHT = 1754;
  const MAX_BOOK_PAGES = 50;
  const MAX_CONTENT_PAGES = MAX_BOOK_PAGES - 2;
  const MAX_PAGE_BYTES = 2.4 * 1000 * 1000;
  const PAGE_CHUNK_SIZE = 2;
  const MAX_PDF_DATA_URL_BYTES = 42 * 1024 * 1024;
  const STORAGE_KEY = "lagalag-settings-v1";
  const EDITOR_STORAGE_KEY = "lagalag-editor-draft-v1";
  const GALLERY_STORAGE_KEY = "lagalag-photo-gallery-v1";
  const PHOTO_DATABASE_NAME = "lagalag-local-media-v1";
  const PHOTO_DATABASE_STORE = "photos";
  const API_CACHE_DATABASE_NAME = "lagalag-api-cache-v1";
  const API_CACHE_STORE = "api-cache";
  const BOOK_BATCH_MANIFEST_ID = "book-batch:manifest";
  const BOOK_BATCH_RECORD_PREFIX = "book-batch:page:";
  const BOOK_UPLOAD_STATE_ID = "book-upload:state";
  const BOOK_UPLOAD_COVER_PREFIX = "book-upload:cover:";
  const BOOK_UPLOAD_SPACER_PREFIX = "book-upload:spacer:";
  const BOOK_UPLOAD_ARCHIVE_PREFIX = "book-upload:archive:";
  const CUSTOM_PAGE_TURN_SOUND_ID = "settings:custom-page-turn-sound";
  const MAX_GALLERY_ITEMS = 12;
  const MAX_HISTORY_ENTRIES = 40;
  const MAX_PAGE_TURN_SOUND_BYTES = 5 * 1024 * 1024;
  const SIDEBAR_STORAGE_KEY = "lagalag-sidebar-collapsed-v1";
  const ACCOUNT_KEY = "lagalag-account-v1";
  const VISITOR_KEY = "lagalag-visitor-v1";
  const API_URL = window.LAGALAG_API_URL || "https://script.google.com/macros/s/AKfycbxFpiI0SColWi5E-nP7fCvGkpkpTls37JrIbSiagsXetV_NC9yDqcfRIZpPdUB6-VIoWQ/exec";
  const walkthroughSteps = [
    { icon: "ri-book-open-line", title: "Your books", copy: "Browse your stories here, filter them by type, then open a book to read or share it.", view: "book", target: "#bookFilter" },
    { icon: "ri-palette-line", title: "Start a page", copy: "This opens a portrait A4 canvas. Add a page when you are ready, then build it with the editor tools.", view: "create", target: "#editorAddPage" },
    { icon: "ri-image-add-line", title: "Add your memories", copy: "Add photos to your gallery, then place them on the canvas and adjust them with the photo tools.", view: "create", pane: "upload", target: "#galleryUploadLabel" },
    { icon: "ri-text", title: "Make it yours", copy: "Add text to the page, then move or resize it directly on the canvas.", view: "create", pane: "text", target: "#addText" },
    { icon: "ri-stack-line", title: "Arrange layers", copy: "Reorder page elements here, or hide and lock them while you work.", view: "create", pane: "layers", target: "#layersTourTarget" },
    { icon: "ri-map-pin-line", title: "Add travel details", copy: "Create a travel stamp with today's date and location, then add a Polaroid or one horizontal or vertical filmstrip.", view: "create", pane: "travel", target: "#createTravelStamp" },
    { icon: "ri-book-2-line", title: "Build your book", copy: "Quick Import adds photos as editable pages. Add or rearrange pages, review them, and publish only when you are ready.", view: "create", pane: "book", target: "#quickBookButton" },
    { icon: "ri-share-line", title: "Read and share", copy: "Open a book from its cover to turn pages, react, use focus mode, or share its link.", view: "book", target: "#allBooks .book-tile", fallbackTarget: "#bookshelfHeading" },
    { icon: "ri-settings-3-line", title: "Your space, your way", copy: "Manage your account, book visibility, and preferences like sound, motion, and cover previews in More.", view: "more", target: "#bookCoversSettingRow" }
  ];

  const settings = loadSettings();
  let account = loadAccount();
  const books = [];
  const canvas = document.getElementById("a4DesignCanvas");
  const pageContext = canvas.getContext("2d");
  const ctx = pageContext;
  const toast = document.getElementById("toast");
  const dialog = document.getElementById("bookDialog");
  const items = [];
  let friendsFeedBooks = [];
  let friendsFeedRequestId = 0;
  let friendsFeedCategory = "";
  let friendsFeedLoading = false;
  const galleryItems = loadGallery();
  const photoDatabasePromise = openPhotoDatabase();
  const apiCacheDatabasePromise = openApiCacheDatabase();
  let photoStorageAvailable = true;
  const galleryReady = hydrateGallery().catch(function (error) {
    photoStorageAvailable = false;
    console.error("Could not open saved pictures on this device.", error);
    showToast("This browser couldn't open saved pictures. Check its storage settings and reload.");
  });
  let assetSearchResults = [];
  const batch = [];
  let copiedBatchPage = null;
  let isBatchMutating = false;
  const BOOK_THEME_PALETTES = {
    travel: { primary: "#718b70", dark: "#49634b", light: "#f1f5ed", accent: "#d8c28c", icon: "ri-compass-3-line", motif: "compass" },
    adventure: { primary: "#bb7552", dark: "#814d38", light: "#fbf0e8", accent: "#e7c58e", icon: "ri-mountain-line", motif: "mountain" },
    city: { primary: "#657f97", dark: "#43596d", light: "#edf3f7", accent: "#d3bb87", icon: "ri-building-2-line", motif: "city" },
    culture: { primary: "#98795f", dark: "#68513f", light: "#f5efe7", accent: "#dfc996", icon: "ri-bank-line", motif: "culture" },
    ocean: { primary: "#4e898e", dark: "#35666b", light: "#eaf5f3", accent: "#ddc98e", icon: "ri-ship-line", motif: "wave" },
    food: { primary: "#bd755c", dark: "#84503f", light: "#fbf0e9", accent: "#edc16e", icon: "ri-restaurant-line", motif: "plate" },
    family: { primary: "#87799d", dark: "#5c506e", light: "#f2eef6", accent: "#ddc994", icon: "ri-home-heart-line", motif: "home" },
    nature: { primary: "#5f8c70", dark: "#3d634d", light: "#edf5ee", accent: "#d2bf83", icon: "ri-leaf-line", motif: "leaf" },
    everyday: { primary: "#a78650", dark: "#705b38", light: "#f7f1e4", accent: "#e5cf9c", icon: "ri-sun-line", motif: "sun" },
    celebration: { primary: "#b86f83", dark: "#794858", light: "#f8edf1", accent: "#e6ce9b", icon: "ri-sparkling-line", motif: "star" },
    wellness: { primary: "#78958b", dark: "#4d6b62", light: "#eef4f0", accent: "#d9c897", icon: "ri-heart-pulse-line", motif: "wellness" },
    general: { primary: "#718596", dark: "#4b5e6b", light: "#edf2f5", accent: "#d7c38c", icon: "ri-book-open-line", motif: "book" }
  };
  let selectedBatchPageId = "";
  const selectedBatchPageIds = new Set();
  let pageSelectionMode = false;
  let editingBatchPageId = "";
  let preBatchEditSnapshot = null;
  let preBatchEditPane = "";
  let backgroundColor = "#fffdf8";
  let backgroundImage = null;
  let backgroundImageData = "";
  let backgroundAssetId = "";
  let backgroundAdjustments = { brightness: 100, contrast: 100, saturation: 100, blur: 0 };
  let selectedItemId = null;
  let activeBook = null;
  let activePage = 0;
  let createReturnView = "home";
  let turningDirection = 0;
  let walkthroughIndex = 0;
  let walkthroughOriginView = "";
  let walkthroughHighlightedTarget = null;
  let walkthroughRenderId = 0;
  let filmstripOrientation = "horizontal";
  let pageFlipInstance = null;
  let pageFlipPortrait = false;
  let pendingFlipImageLoadCancels = [];
  let apiReady = false;
  let androidPushReady = false;
  let pendingAndroidPushToken = "";
  let androidDeviceKey = "";
  let androidVersionInfo = null;
  let resumableUploadsReady = false;
  let backendCheckComplete = false;
  let batchRestoreComplete = false;
  let networkActivityId = 0;
  let activeNetworkRequests = [];
  let backendVersion = "";
  let versionInfo = { versionName: "1.0.0", appVersion: "1.0.0", changeLog: "", siteChangeLog: "", apkUrl: "" };
  let notifications = [];
  let notificationsLoading = false;
  let notificationsError = "";
  let notificationsRequestId = 0;
  let hasManuallyChosenShelfFilter = false;
  let toastTimer = 0;
  let dragState = null;
  let activeInlineTextId = null;
  let inlineMoveState = null;
  let draggedLayerId = "";
  let editorSheetTransition = 0;
  let editorSheetPointer = null;
  let grainPattern = null;
  let audioContext = null;
  let customPageTurnAudio = null;
  let pdfScriptPromise = null;
  let draftSaveTimer = 0;
  let draftSaveRevision = 0;
  let markerCount = 0;
  let publishState = null;
  let isPublishing = false;
  let publishProgressMessage = "";
  let publishProgressIndeterminate = false;
  let pendingPublishResumeStarted = false;
  let isAddingPage = false;
  let isQuickGenerating = false;
  let isTurningPage = false;
  let bookOpenRequestId = 0;
  let undoHistory = [];
  let redoHistory = [];
  let historySnapshot = null;
  let historyTimer = 0;
  let restoringHistory = false;

  function loadSettings() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
      return {
        displayName: typeof saved.displayName === "string" ? saved.displayName : "",
        privacy: ["public", "friends", "private"].includes(saved.privacy) ? saved.privacy : "public",
        sound: saved.sound !== false,
        reducedMotion: saved.reducedMotion === true,
        showBookCoversInEditor: saved.showBookCoversInEditor === true,
        showPageThumbnails: saved.showPageThumbnails === true
      };
    } catch (error) {
      console.error("Could not read Lagalag settings from this browser.", error);
      return { displayName: "", privacy: "public", sound: true, reducedMotion: false, showBookCoversInEditor: false, showPageThumbnails: false };
    }
  }

  function loadAccount() {
    try {
      const saved = JSON.parse(localStorage.getItem(ACCOUNT_KEY) || "null");
      if (!saved || typeof saved !== "object" || typeof saved.sessionToken !== "string" || !saved.sessionToken) return null;
      if (!saved.user || typeof saved.user.username !== "string") return null;
      return {
        sessionToken: saved.sessionToken,
        user: saved.user
      };
    } catch (error) {
      console.error("Could not read the saved Lagalag account session.", error);
      return null;
    }
  }

  function saveAccount() {
    try {
      if (account) localStorage.setItem(ACCOUNT_KEY, JSON.stringify(account));
      else localStorage.removeItem(ACCOUNT_KEY);
    } catch (error) {
      console.error("Could not save the Lagalag account session.", error);
      showToast("Your browser could not save the sign-in session. Try another browser or check storage settings.");
    }
  }

  const apiActivityLabels = {
    auth: "Updating account…",
    changePassword: "Updating password…",
    createBookBatch: "Posting book pages…",
    addFriend: "Updating friends…",
    logout: "Signing out…",
    updateSettings: "Updating preferences…"
  };

  function renderNetworkActivity() {
    const activity = activeNetworkRequests[activeNetworkRequests.length - 1];
    const isActive = Boolean(activity);
    const hasPendingUpload = Boolean(publishState);
    const showUpload = isPublishing || hasPendingUpload;
    const readerOpen = dialog.open;
    const topActivity = document.getElementById("topActivity");
    const readerActivity = document.getElementById("readerActivity");
    if (topActivity) {
      document.getElementById("topActivityLabel").textContent = showUpload
        ? (isPublishing ? "Publishing your book…" : "Book upload saved")
        : (activity ? activity.label : "");
      topActivity.classList.toggle("has-upload-progress", showUpload);
      topActivity.hidden = !(isActive || showUpload) || (readerOpen && !showUpload);
      const spinner = topActivity.querySelector(".activity-spinner");
      spinner.hidden = !isActive && !isPublishing;
      renderPublishProgress();
    }
    if (readerActivity) {
      document.getElementById("readerActivityLabel").textContent = activity ? activity.label : (showUpload ? "Uploading your book…" : "");
      readerActivity.hidden = !isActive || !readerOpen;
    }
  }

  function renderPublishProgress() {
    const progress = document.getElementById("uploadProgress");
    if (!progress) return;
    const active = isPublishing || Boolean(publishState);
    progress.hidden = !active;
    const resumeButton = document.getElementById("resumePublishButton");
    resumeButton.hidden = !publishState || isPublishing;
    resumeButton.textContent = account ? "Continue upload" : "Sign in to continue";
    if (!active) return;

    const pages = publishState && Array.isArray(publishState.pages) ? publishState.pages : [];
    const total = (publishState ? pages.length : batch.length + 2) + 1;
    const completed = publishState
      ? publishState.stage === "complete"
        ? total
        : publishState.bookId
          ? Math.min(total, 1 + publishState.nextPage)
          : 0
      : 0;
    const percent = total ? Math.round(completed / total * 100) : 0;
    const track = document.getElementById("uploadProgressTrack");
    track.classList.toggle("is-indeterminate", publishProgressIndeterminate);
    track.setAttribute("aria-valuenow", String(percent));
    document.getElementById("uploadProgressBar").style.width = publishProgressIndeterminate ? "" : percent + "%";
    document.getElementById("uploadProgressLabel").textContent = publishProgressMessage ||
      (isPublishing ? "Preparing your book…" : "Book upload paused. Continue when ready.");
    document.getElementById("uploadProgressValue").textContent = percent + "%";
  }

  function setPublishProgress(message, indeterminate) {
    publishProgressMessage = message || "";
    publishProgressIndeterminate = Boolean(indeterminate);
    renderNetworkActivity();
  }

  function beginNetworkActivity(label) {
    const id = ++networkActivityId;
    activeNetworkRequests.push({ id: id, label: label });
    renderNetworkActivity();
    return id;
  }

  function updateNetworkActivity(id, label) {
    const activity = activeNetworkRequests.find(function (request) { return request.id === id; });
    if (!activity) return;
    activity.label = label;
    renderNetworkActivity();
  }

  function endNetworkActivity(id) {
    activeNetworkRequests = activeNetworkRequests.filter(function (request) { return request.id !== id; });
    renderNetworkActivity();
  }

  async function apiRequest(action, data) {
    if (!apiReady) throw new Error("This feature isn't ready yet. Please try again later.");
    const activityLabel = Object.prototype.hasOwnProperty.call(apiActivityLabels, action)
      ? apiActivityLabels[action]
      : "";
    const activityId = activityLabel ? beginNetworkActivity(activityLabel) : null;
    try {
      const response = await fetch(API_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(Object.assign({ action: action }, data || {}))
      });
      if (!response.ok) throw new Error("The account service returned HTTP " + response.status + ".");
      const result = await response.json();
      if (!result || result.ok !== true) throw new Error(result && result.error ? result.error : "The account service rejected the request.");
      return result;
    } finally {
      if (activityId !== null) endNetworkActivity(activityId);
    }
  }

  function callAndroidBridge(bridgeName, methodName, args) {
    const bridge = window[bridgeName];
    if (!bridge || typeof bridge[methodName] !== "function") return { available: false, value: null };
    try {
      return { available: true, value: bridge[methodName].apply(bridge, args || []) };
    } catch (error) {
      console.warn("Android bridge method failed: " + bridgeName + "." + methodName, error);
      return { available: false, value: null };
    }
  }

  function isAndroidApp() {
    return Boolean(window.AndroidPush || window.AndroidIntent || window.AndroidHaptic || window.Android) ||
      new URLSearchParams(location.search).get("app") === "1";
  }

  function createAndroidDeviceKey() {
    if (window.crypto && typeof window.crypto.getRandomValues === "function") {
      const bytes = new Uint8Array(16);
      window.crypto.getRandomValues(bytes);
      return Array.prototype.map.call(bytes, function (byte) {
        return ("0" + byte.toString(16)).slice(-2);
      }).join("");
    }
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 20);
  }

  function getAndroidDeviceKey() {
    if (androidDeviceKey) return androidDeviceKey;
    try {
      const existing = localStorage.getItem("lagalag-android-device-key");
      if (existing && /^[A-Za-z0-9._:-]{16,128}$/.test(existing)) {
        androidDeviceKey = existing;
        return androidDeviceKey;
      }
      androidDeviceKey = createAndroidDeviceKey();
      localStorage.setItem("lagalag-android-device-key", androidDeviceKey);
    } catch (error) {
      console.warn("Could not persist the Android device registration key.", error);
      androidDeviceKey = createAndroidDeviceKey();
    }
    return androidDeviceKey;
  }

  async function copyTextToClipboard(text) {
    const value = String(text || "");
    if (callAndroidBridge("Android", "copyToClipboard", [value]).available) return;
    if (!navigator.clipboard || typeof navigator.clipboard.writeText !== "function") {
      throw new Error("Copy isn't available here.");
    }
    await navigator.clipboard.writeText(value);
  }

  function setAndroidKeepScreenOn(enabled) {
    callAndroidBridge("Android", "setKeepScreenOn", [Boolean(enabled)]);
  }

  function readAndroidVersionInfo() {
    const result = callAndroidBridge("Android", "getVersionInfo");
    if (!result.available || typeof result.value !== "string" || !result.value.trim()) return null;
    try {
      const version = JSON.parse(result.value);
      const versionCode = Number(version && version.versionCode);
      const versionName = String(version && version.versionName || "").trim();
      if (!Number.isInteger(versionCode) || versionCode < 0 || !versionName) {
        throw new Error("The Android app returned incomplete version information.");
      }
      return { versionCode: versionCode, versionName: versionName };
    } catch (error) {
      console.warn("Could not read the Android app version.", error);
      return null;
    }
  }

  function triggerAndroidHaptic(milliseconds) {
    callAndroidBridge("AndroidHaptic", "vibrate", [Math.max(1, Math.min(1000, Number(milliseconds) || 12))]);
  }

  async function registerAndroidPushToken(token) {
    if (typeof token !== "string" || !token.trim()) return;
    pendingAndroidPushToken = token.trim();
    if (!isAndroidApp() || !account || !apiReady || !androidPushReady) return;
    try {
      const result = await apiRequest("registerDevice", {
        sessionToken: account.sessionToken,
        key: getAndroidDeviceKey(),
        dev: "Android",
        token: pendingAndroidPushToken,
        platform: "android",
        prefs: JSON.stringify({ albumAlerts: true, friendAlerts: true }),
        name: account.user.displayName || account.user.username
      });
      if (!result || result.ok !== true) throw new Error("The account service did not register this Android device.");
    } catch (error) {
      console.error("Could not register this Android device for notifications.", error);
    }
  }

  function parseAndroidPayload(payload) {
    if (typeof payload === "string") {
      if (!payload.trim()) return null;
      try {
        payload = JSON.parse(payload);
      } catch (error) {
        console.warn("The Android notification payload wasn't valid JSON.", error);
        return null;
      }
    }
    return payload && typeof payload === "object" && !Array.isArray(payload) ? payload : null;
  }

  function openAndroidBook(bookId, payload) {
    const pageNumber = Number(payload.page || payload.pageNumber);
    const pageIndex = Number.isInteger(pageNumber) && pageNumber > 0 ? pageNumber - 1 : null;
    switchView("book");
    openBook(
      bookId,
      payload.focus === true || String(payload.focus || "") === "1",
      String(payload.shareToken || payload.token || ""),
      null,
      pageIndex
    );
  }

  function handleAndroidOpen(payloadValue) {
    const payload = parseAndroidPayload(payloadValue);
    if (!payload) return;
    const type = String(payload.type || payload.event || "").toLowerCase();
    const bookId = String(payload.bookId || payload.albumId ||
      ((type.indexOf("book") >= 0 || type.indexOf("album") >= 0) ? payload.entryId : "") || "").trim();
    if (bookId) {
      openAndroidBook(bookId, payload);
      return;
    }
    if (type.indexOf("friend") >= 0) {
      switchView("friends");
      return;
    }
    switchView("book");
    const notificationDialog = document.getElementById("notificationDialog");
    if (!notificationDialog.open) notificationDialog.showModal();
    renderNotifications();
    if (account && apiReady) {
      loadNotifications().catch(function (error) {
        console.error("Could not refresh notifications opened from Android.", error);
      });
    }
  }

  function handleAndroidDeepLink(urlString) {
    let url;
    try {
      url = new URL(String(urlString || ""), location.href);
    } catch (error) {
      console.warn("The Android deep link wasn't a valid URL.", error);
      return false;
    }
    if (url.protocol !== "https:" && url.protocol !== "http:" && url.protocol !== "file:") return false;
    const isAppHost = url.hostname === "archerstudioapp.github.io" &&
      /^\/web\/lagalagnikarl(?:\/|$)/.test(url.pathname);
    if (url.origin !== location.origin && !isAppHost) return false;
    const params = url.searchParams;
    const bookId = String(params.get("book") || params.get("bookId") || "").trim();
    if (bookId) {
      openAndroidBook(bookId, {
        page: params.get("page"),
        focus: params.get("focus"),
        token: params.get("token")
      });
      return true;
    }
    const view = params.get("view") || url.hash.replace(/^#/, "");
    if (["home", "book", "create", "friends", "more"].indexOf(view) >= 0) {
      switchView(view);
      return true;
    }
    if (activeBook && params.has("page")) {
      const pageNumber = Number(params.get("page"));
      if (Number.isInteger(pageNumber) && pageNumber > 0) {
        activePage = Math.min(pageNumber - 1, activeBook.pages.length - 1);
        initializePageFlip();
        renderReaderPage();
        return true;
      }
    }
    return false;
  }

  window.onPushToken = function (token) {
    registerAndroidPushToken(token);
  };
  window.onNativeOpen = handleAndroidOpen;
  window.__handleLagalagDeepLink = handleAndroidDeepLink;
  window.onNativeMessage = function (payloadValue) {
    const payload = parseAndroidPayload(payloadValue);
    if (!payload) return;
    const title = String(payload.title || "Lagalag ni Karl");
    const body = String(payload.body || "");
    callAndroidBridge("AndroidPush", "showLocal", [title, body, JSON.stringify(payload)]);
  };

  function initializeAndroidIntegration() {
    if (!isAndroidApp()) return false;
    androidVersionInfo = readAndroidVersionInfo();
    if (androidVersionInfo) {
      document.getElementById("appVersion").textContent = androidVersionInfo.versionName;
    }
    const tokenResult = callAndroidBridge("AndroidPush", "getToken");
    if (typeof tokenResult.value === "string" && tokenResult.value) registerAndroidPushToken(tokenResult.value);
    const pendingResult = callAndroidBridge("AndroidPush", "consumePendingOpen");
    if (typeof pendingResult.value === "string" && pendingResult.value) {
      handleAndroidOpen(pendingResult.value);
      return true;
    }
    return false;
  }

  async function checkBackend() {
    try {
      await Promise.all([
        loadShelf(false),
        account ? loadNotifications(false) : Promise.resolve(),
        account ? loadFriendsFeed(false) : Promise.resolve()
      ]);
      const activityId = beginNetworkActivity("Checking account service…");
      let response;
      try {
        response = await fetch(API_URL + "?action=ping&_t=" + Date.now(), { cache: "no-store" });
      } finally {
        endNetworkActivity(activityId);
      }
      if (!response.ok) throw new Error("HTTP " + response.status);
      const result = await response.json();
      backendVersion = String(result.version || "unknown");
      const features = Array.isArray(result.features) ? result.features : [];
      apiReady = result.ok === true &&
        features.indexOf("sessions") >= 0 &&
        features.indexOf("persistentSessions") >= 0 &&
        features.indexOf("pdfArchiveChunks") >= 0;
      resumableUploadsReady = result.ok === true && features.indexOf("resumableUploads") >= 0;
      androidPushReady = result.ok === true && features.indexOf("androidPush") >= 0;
      if (!apiReady) {
        document.getElementById("accountHint").textContent = "Books are getting a little update before sign-in is ready";
      }
      if (apiReady) {
        try {
          await loadShelf();
          if (account) await Promise.all([loadNotifications(), loadFriendsFeed()]);
        } catch (error) {
          console.error("The account service is online, but could not load your shelf.", error);
        }
      }
      renderBackendStatus();
      if (account && pendingAndroidPushToken && androidPushReady) {
        registerAndroidPushToken(pendingAndroidPushToken);
      }
    } catch (error) {
      apiReady = false;
      androidPushReady = false;
      resumableUploadsReady = false;
      backendVersion = "";
      renderBackendStatus(error);
    } finally {
      backendCheckComplete = true;
      maybeResumePendingPublish();
    }
  }

  function setSidebarCollapsed(collapsed, persist) {
    const toggle = document.getElementById("sidebarToggle");
    document.body.classList.toggle("sidebar-collapsed", collapsed);
    toggle.setAttribute("aria-expanded", String(!collapsed));
    toggle.setAttribute("aria-label", collapsed ? "Expand navigation" : "Collapse navigation");
    toggle.title = collapsed ? "Expand navigation" : "Collapse navigation";
    toggle.innerHTML = collapsed ? '<i class="ri-menu-unfold-line"></i>' : '<i class="ri-menu-fold-line"></i>';
    if (!persist) return;
    try {
      localStorage.setItem(SIDEBAR_STORAGE_KEY, String(collapsed));
    } catch (error) {
      console.error("Could not save the navigation preference.", error);
      showToast("Your navigation preference couldn't be saved.");
    }
  }

  function loadSidebarCollapsed() {
    try {
      return localStorage.getItem(SIDEBAR_STORAGE_KEY) === "true";
    } catch (error) {
      console.error("Could not read the navigation preference.", error);
      return false;
    }
  }

  function escapeHtml(value) {
    return String(value || "").replace(/[&<>"']/g, function (char) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char];
    });
  }

  function toApiPrivacy(value) {
    const normalized = String(value || "").toUpperCase();
    if (["PUBLIC", "FRIENDS", "ONLY_ME"].indexOf(normalized) >= 0) return normalized;
    return { public: "PUBLIC", friends: "FRIENDS", private: "ONLY_ME" }[value] || "PUBLIC";
  }

  function fromApiPrivacy(value) {
    return { PUBLIC: "public", FRIENDS: "friends", ONLY_ME: "private" }[String(value || "").toUpperCase()] || "public";
  }

  function persistSettings() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch (error) {
      console.error("Could not save Lagalag settings in this browser.", error);
      showToast("Your browser could not save this setting. Check its storage permissions.");
    }
  }

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add("visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { toast.classList.remove("visible"); }, 3400);
  }

  function runWithButtonLoading(button, action) {
    if (button.disabled) return Promise.resolve();
    button.disabled = true;
    button.classList.add("is-loading");
    button.setAttribute("aria-busy", "true");
    return Promise.resolve().then(action).catch(function (error) {
      console.error("The requested action couldn't be completed.", error);
      showToast(error.message || "This action couldn't be completed.");
    }).finally(function () {
      button.disabled = false;
      button.classList.remove("is-loading");
      button.removeAttribute("aria-busy");
    });
  }

  function showConfirmation(title, message, confirmLabel) {
    const modal = document.getElementById("confirmDialog");
    modal.returnValue = "";
    document.getElementById("confirmTitle").textContent = title;
    document.getElementById("confirmMessage").textContent = message;
    document.getElementById("acceptConfirm").textContent = confirmLabel || "Continue";
    return new Promise(function (resolve) {
      modal.addEventListener("close", function () {
        resolve(modal.returnValue === "confirm");
      }, { once: true });
      document.getElementById("acceptConfirm").onclick = function () { modal.close("confirm"); };
      document.getElementById("cancelConfirm").onclick = function () { modal.close("cancel"); };
      modal.showModal();
    });
  }

  function loadGallery() {
    try {
      const saved = JSON.parse(localStorage.getItem(GALLERY_STORAGE_KEY) || "[]");
      return Array.isArray(saved)
        ? saved.filter(function (photo) {
          return photo && typeof photo.id === "string" &&
            (typeof photo.data !== "string" || photo.data.startsWith("data:image/"));
        }).slice(0, MAX_GALLERY_ITEMS)
        : [];
    } catch (error) {
      console.error("Could not read the saved photo gallery.", error);
      return [];
    }
  }

  function openPhotoDatabase() {
    return new Promise(function (resolve, reject) {
      if (!window.indexedDB) {
        reject(new Error("Picture storage isn't available in this browser."));
        return;
      }
      const request = window.indexedDB.open(PHOTO_DATABASE_NAME, 1);
      request.onupgradeneeded = function () {
        const database = request.result;
        if (!database.objectStoreNames.contains(PHOTO_DATABASE_STORE)) {
          database.createObjectStore(PHOTO_DATABASE_STORE, { keyPath: "id" });
        }
      };
      request.onsuccess = function () {
        request.result.onversionchange = function () { request.result.close(); };
        resolve(request.result);
      };
      request.onerror = function () { reject(request.error || new Error("Picture storage couldn't be opened.")); };
      request.onblocked = function () { reject(new Error("Close other Lagalag tabs, then reload to open picture storage.")); };
    });
  }

  function openApiCacheDatabase() {
    return new Promise(function (resolve, reject) {
      if (!window.indexedDB) {
        reject(new Error("Offline account data isn't available in this browser."));
        return;
      }
      const request = window.indexedDB.open(API_CACHE_DATABASE_NAME, 1);
      request.onupgradeneeded = function () {
        const database = request.result;
        if (!database.objectStoreNames.contains(API_CACHE_STORE)) {
          database.createObjectStore(API_CACHE_STORE, { keyPath: "id" });
        }
      };
      request.onsuccess = function () {
        request.result.onversionchange = function () { request.result.close(); };
        resolve(request.result);
      };
      request.onerror = function () { reject(request.error || new Error("Offline account data couldn't be opened.")); };
      request.onblocked = function () { reject(new Error("Close other Lagalag tabs, then reload to open offline account data.")); };
    });
  }

  function storePhotoRecords(records, removedIds) {
    return photoDatabasePromise.then(function (database) {
      return new Promise(function (resolve, reject) {
        const transaction = database.transaction(PHOTO_DATABASE_STORE, "readwrite");
        const store = transaction.objectStore(PHOTO_DATABASE_STORE);
        records.forEach(function (record) { store.put(record); });
        (removedIds || []).forEach(function (id) { store.delete(id); });
        transaction.oncomplete = resolve;
        transaction.onerror = function () { reject(transaction.error || new Error("A picture couldn't be saved.")); };
        transaction.onabort = function () { reject(transaction.error || new Error("A picture couldn't be saved.")); };
      });
    });
  }

  function readPhotoData(id) {
    if (!id) return Promise.resolve("");
    return photoDatabasePromise.then(function (database) {
      return new Promise(function (resolve, reject) {
        const request = database.transaction(PHOTO_DATABASE_STORE, "readonly")
          .objectStore(PHOTO_DATABASE_STORE).get(id);
        request.onsuccess = function () {
          resolve(request.result && typeof request.result.data === "string" ? request.result.data : "");
        };
        request.onerror = function () { reject(request.error || new Error("A saved picture couldn't be opened.")); };
      });
    });
  }

  function readPhotoRecord(id) {
    if (!id) return Promise.resolve(null);
    return photoDatabasePromise.then(function (database) {
      return new Promise(function (resolve, reject) {
        const request = database.transaction(PHOTO_DATABASE_STORE, "readonly")
          .objectStore(PHOTO_DATABASE_STORE).get(id);
        request.onsuccess = function () { resolve(request.result || null); };
        request.onerror = function () { reject(request.error || new Error("Saved book pages couldn't be opened.")); };
      });
    });
  }

  function getApiCacheScope() {
    if (!account) return "guest";
    const user = account.user || {};
    return "account:" + encodeURIComponent(String(user.userId || user.username || "").toLowerCase());
  }

  function getApiCacheId(resource, key, scope) {
    return (scope || getApiCacheScope()) + "|" + resource + "|" + key;
  }

  function getBookCacheId(bookId, offset, limit, scope) {
    return getApiCacheId("book", encodeURIComponent(bookId) + "|" + offset + "|" + limit, scope);
  }

  function readApiCache(id) {
    return apiCacheDatabasePromise.then(function (database) {
      return new Promise(function (resolve, reject) {
        const request = database.transaction(API_CACHE_STORE, "readonly").objectStore(API_CACHE_STORE).get(id);
        request.onsuccess = function () { resolve(request.result ? request.result.data : null); };
        request.onerror = function () { reject(request.error || new Error("Saved account data couldn't be opened.")); };
      });
    }).catch(function (error) {
      console.warn("Could not read saved account data.", error);
      return null;
    });
  }

  function writeApiCache(id, data) {
    return apiCacheDatabasePromise.then(function (database) {
      return new Promise(function (resolve, reject) {
        const transaction = database.transaction(API_CACHE_STORE, "readwrite");
        transaction.objectStore(API_CACHE_STORE).put({ id: id, data: data, updatedAt: Date.now() });
        transaction.oncomplete = resolve;
        transaction.onerror = function () { reject(transaction.error || new Error("Account data couldn't be saved on this device.")); };
        transaction.onabort = function () { reject(transaction.error || new Error("Account data couldn't be saved on this device.")); };
      });
    }).catch(function (error) {
      console.warn("Could not save account data for offline use.", error);
    });
  }

  function deleteApiCacheForScope(scope) {
    const prefix = scope + "|";
    return apiCacheDatabasePromise.then(function (database) {
      return new Promise(function (resolve, reject) {
        const transaction = database.transaction(API_CACHE_STORE, "readwrite");
        const store = transaction.objectStore(API_CACHE_STORE);
        const request = store.openCursor();
        request.onsuccess = function () {
          const cursor = request.result;
          if (!cursor) return;
          if (String(cursor.key).indexOf(prefix) === 0) cursor.delete();
          cursor.continue();
        };
        transaction.oncomplete = resolve;
        transaction.onerror = function () { reject(transaction.error || new Error("Saved account data couldn't be cleared.")); };
        transaction.onabort = function () { reject(transaction.error || new Error("Saved account data couldn't be cleared.")); };
      });
    });
  }

  function persistBatchState(nextBatch, changedEntries, removedIds, additionalRemovedIds) {
    return photoDatabasePromise.then(function (database) {
      return new Promise(function (resolve, reject) {
        const transaction = database.transaction(PHOTO_DATABASE_STORE, "readwrite");
        const store = transaction.objectStore(PHOTO_DATABASE_STORE);
        (removedIds || []).forEach(function (id) {
          store.delete(BOOK_BATCH_RECORD_PREFIX + id);
        });
        (additionalRemovedIds || []).forEach(function (id) { store.delete(id); });
        (changedEntries || []).forEach(function (entry) {
          store.put({
            id: BOOK_BATCH_RECORD_PREFIX + entry.id,
            blob: entry.blob,
            name: entry.name,
            snapshot: entry.snapshot || null
          });
        });
        store.put({
          id: BOOK_BATCH_MANIFEST_ID,
          pageIds: nextBatch.map(function (entry) { return entry.id; })
        });
        transaction.oncomplete = resolve;
        transaction.onerror = function () { reject(transaction.error || new Error("Book pages couldn't be saved on this device.")); };
        transaction.onabort = function () { reject(transaction.error || new Error("Book pages couldn't be saved on this device.")); };
      });
    });
  }

  function deletePhotoData(ids) {
    if (!ids.length) return Promise.resolve();
    return photoDatabasePromise.then(function (database) {
      return new Promise(function (resolve, reject) {
        const transaction = database.transaction(PHOTO_DATABASE_STORE, "readwrite");
        const store = transaction.objectStore(PHOTO_DATABASE_STORE);
        ids.forEach(function (id) { store.delete(id); });
        transaction.oncomplete = resolve;
        transaction.onerror = function () { reject(transaction.error || new Error("A removed picture couldn't be cleared.")); };
        transaction.onabort = function () { reject(transaction.error || new Error("A removed picture couldn't be cleared.")); };
      });
    });
  }

  function persistGalleryMetadata() {
    const metadata = galleryItems.map(function (photo) {
      return { id: photo.id, name: photo.name };
    });
    try {
      localStorage.setItem(GALLERY_STORAGE_KEY, JSON.stringify(metadata));
    } catch (error) {
      try {
        localStorage.removeItem(GALLERY_STORAGE_KEY);
        localStorage.setItem(GALLERY_STORAGE_KEY, JSON.stringify(metadata));
      } catch (retryError) {
        console.error("Could not save photo gallery details on this device.", retryError);
        return false;
      }
    }
    return true;
  }

  async function hydrateGallery() {
    const legacy = galleryItems.filter(function (photo) { return typeof photo.data === "string"; });
    if (legacy.length) {
      await storePhotoRecords(legacy.map(function (photo) { return { id: "gallery:" + photo.id, data: photo.data }; }));
    }
    for (let index = galleryItems.length - 1; index >= 0; index -= 1) {
      const photo = galleryItems[index];
      if (typeof photo.data !== "string") {
        photo.data = await readPhotoData("gallery:" + photo.id);
      }
      if (!photo.data) galleryItems.splice(index, 1);
    }
    if (!persistGalleryMetadata()) throw new Error("Gallery details couldn't be saved on this device.");
  }

  async function saveGallery() {
    await galleryReady;
    if (!photoStorageAvailable) return false;
    try {
      await storePhotoRecords(galleryItems.filter(function (photo) {
        return typeof photo.data === "string" && photo.data.startsWith("data:image/");
      }).map(function (photo) {
        return { id: "gallery:" + photo.id, data: photo.data };
      }));
      if (!persistGalleryMetadata()) throw new Error("Gallery details couldn't be saved.");
      return true;
    } catch (error) {
      console.error("Could not save the photo gallery on this device.", error);
      showToast("Couldn't save this picture. Check your device storage and try again.");
      return false;
    }
  }

  async function addPreparedPhotoToGallery(data, name) {
    await galleryReady;
    const existing = galleryItems.find(function (photo) { return photo.data === data; });
    if (existing) return existing.id;
    if (galleryItems.length >= MAX_GALLERY_ITEMS) {
      showToast("Your gallery is full. Remove a photo to make room.");
      return "";
    }
    const photo = {
      id: makeItemId(),
      name: (name || "Photo").slice(0, 60),
      data: data
    };
    galleryItems.push(photo);
    if (!(await saveGallery())) {
      galleryItems.pop();
      return "";
    }
    renderGallery();
    return photo.id;
  }

  function preparePhotoData(file) {
    return new Promise(function (resolve, reject) {
      if (!file || !file.type.startsWith("image/")) {
        reject(new Error("Choose a picture file to add to your gallery."));
        return;
      }
      const sourceUrl = URL.createObjectURL(file);
      const source = new Image();
      source.onload = function () {
        try {
          const scale = Math.min(1, 1800 / Math.max(source.naturalWidth, source.naturalHeight));
          const photoCanvas = document.createElement("canvas");
          photoCanvas.width = Math.max(1, Math.round(source.naturalWidth * scale));
          photoCanvas.height = Math.max(1, Math.round(source.naturalHeight * scale));
          const photoContext = photoCanvas.getContext("2d");
          photoContext.imageSmoothingEnabled = true;
          photoContext.imageSmoothingQuality = "high";
          photoContext.drawImage(source, 0, 0, photoCanvas.width, photoCanvas.height);
          resolve(photoCanvas.toDataURL("image/webp", 0.86));
        } catch (error) {
          reject(new Error("That picture couldn't be prepared. Try another one."));
        } finally {
          URL.revokeObjectURL(sourceUrl);
        }
      };
      source.onerror = function () {
        URL.revokeObjectURL(sourceUrl);
        reject(new Error("That picture couldn't be opened. Try another one."));
      };
      source.src = sourceUrl;
    });
  }

  function renderGallery() {
    const gallery = document.getElementById("photoGallery");
    if (!gallery) return;
    gallery.replaceChildren();
    if (!galleryItems.length) {
      const empty = document.createElement("p");
      empty.className = "gallery-empty";
      empty.textContent = "Your saved pictures will show up here.";
      gallery.appendChild(empty);
      return;
    }
    galleryItems.forEach(function (photo) {
      const card = document.createElement("div");
      card.className = "gallery-item";
      card.draggable = true;
      card.dataset.galleryId = photo.id;
      const addButton = document.createElement("button");
      addButton.type = "button";
      addButton.className = "gallery-photo";
      addButton.dataset.galleryAdd = photo.id;
      addButton.setAttribute("aria-label", "Add " + photo.name + " to the page");
      const image = document.createElement("img");
      image.src = photo.data;
      image.alt = "";
      const name = document.createElement("span");
      name.textContent = photo.name;
      addButton.append(image, name);
      const removeButton = document.createElement("button");
      removeButton.type = "button";
      removeButton.className = "gallery-remove";
      removeButton.dataset.galleryRemove = photo.id;
      removeButton.setAttribute("aria-label", "Remove " + photo.name + " from gallery");
      removeButton.innerHTML = '<i class="ri-close-line"></i>';
      card.append(addButton, removeButton);
      gallery.appendChild(card);
    });
  }

  function addPhotoDataToPage(data, galleryId, pageX, pageY, allowDuringPageAction) {
    if ((isAddingPage && !allowDuringPageAction) || publishState) {
      showToast("Finish the current page action before adding a picture.");
      return;
    }
    const image = new Image();
    image.onload = function () {
      const width = Math.min(.68, .8 * A4_HEIGHT / (A4_WIDTH * image.naturalHeight / image.naturalWidth));
      const height = width * A4_WIDTH * image.naturalHeight / image.naturalWidth / A4_HEIGHT;
      const centerX = Number.isFinite(pageX) ? pageX : .5;
      const centerY = Number.isFinite(pageY) ? pageY : .48;
      const item = {
        id: makeItemId(),
        type: "image",
        image: image,
        imageData: data,
        galleryId: galleryId || "",
        width: width,
        initialWidth: width,
        height: null,
        initialHeight: null,
        fullPage: false,
        filter: "none",
        adjustments: { brightness: 100, contrast: 100, saturation: 100, blur: 0 },
        x: Math.max(0, Math.min(1 - width, centerX - width / 2)),
        y: Math.max(0, Math.min(1 - height, centerY - height / 2))
      };
      items.push(item);
      selectedItemId = item.id;
      syncSelectionControls();
      drawCanvas(true);
      pulseCanvas();
      saveDraft();
    };
    image.onerror = function () { showToast("That gallery picture couldn't be added. Try it again."); };
    image.src = data;
  }

  function addGalleryPhotoToPage(photo, pageX, pageY) {
    if (!photo) return;
    addPhotoDataToPage(photo.data, photo.id, pageX, pageY);
  }

  function replaceCanvasImageItem(item, data, galleryId) {
    if (!item || item.type !== "image" || item.locked) {
      showToast("Choose an unlocked photo frame to replace.");
      return;
    }
    const image = new Image();
    image.onload = function () {
      item.image = image;
      item.imageData = data;
      item.galleryId = galleryId || "";
      item.assetId = "item:" + item.id;
      item.filter = "none";
      item.adjustments = { brightness: 100, contrast: 100, saturation: 100, blur: 0 };
      selectedItemId = item.id;
      syncSelectionControls();
      drawCanvas(true);
      saveDraft();
    };
    image.onerror = function () { showToast("That picture couldn't be opened for this frame."); };
    image.src = data;
  }

  async function addPhotoToGallery(file) {
    if (!file) return;
    const label = document.getElementById("galleryUploadLabel");
    label.classList.add("is-loading");
    label.setAttribute("aria-busy", "true");
    try {
      const data = await preparePhotoData(file);
      const before = galleryItems.length;
      const photoId = await addPreparedPhotoToGallery(data, file.name || "Photo");
      if (photoId && galleryItems.length > before) showToast("Added to your gallery.");
    } catch (error) {
      showToast(error.message || "That picture couldn't be added.");
    } finally {
      label.classList.remove("is-loading");
      label.removeAttribute("aria-busy");
    }
  }

  function openEditorToolsPane(name) {
    const panel = document.getElementById("editorToolsPanel");
    const layout = document.getElementById("createLayout");
    const pane = panel.querySelector('[data-tool-pane="' + name + '"]');
    if (!pane) return;
    editorSheetTransition += 1;
    const activeButton = document.querySelector("[data-editor-pane].is-active");
    if (!panel.hidden && panel.classList.contains("is-open") && activeButton && activeButton.dataset.editorPane === name) {
      closeEditorToolsPanel();
      return;
    }
    const titles = {
      upload: "Add pictures",
      assets: "Search assets",
      text: "Add or edit text",
      photo: "Edit selected picture",
      layout: "Choose a layout",
      travel: "Travel details",
      background: "Page background",
      layers: "Layers",
      book: "Pages and book"
    };
    document.getElementById("editorToolsTitle").textContent = titles[name] || "Page tools";
    panel.querySelectorAll("[data-tool-pane]").forEach(function (toolPane) {
      toolPane.hidden = toolPane !== pane;
    });
    panel.hidden = false;
    const isMobile = window.matchMedia && window.matchMedia("(max-width: 700px)").matches;
    if (isMobile) {
      document.getElementById("editorToolsBackdrop").hidden = false;
      document.body.classList.add("tools-sheet-open");
      window.requestAnimationFrame(function () { panel.classList.add("is-open"); });
    } else {
      panel.classList.add("is-open");
    }
    layout.classList.add("has-editor-tools");
    document.querySelectorAll("[data-editor-pane]").forEach(function (button) {
      button.classList.toggle("is-active", button.dataset.editorPane === name);
      button.setAttribute("aria-expanded", String(button.dataset.editorPane === name));
    });
    document.getElementById("toggleLayers").setAttribute("aria-expanded", String(name === "layers" && !panel.hidden));
    if (name === "layers") renderLayers();
    if (name === "background") syncBackgroundTools();
  }

  function closeEditorToolsPanel() {
    const panel = document.getElementById("editorToolsPanel");
    const isMobile = window.matchMedia && window.matchMedia("(max-width: 700px)").matches;
    panel.classList.remove("is-open");
    panel.style.removeProperty("--sheet-drag-offset");
    document.getElementById("editorToolsBackdrop").hidden = true;
    document.body.classList.remove("tools-sheet-open");
    const transition = ++editorSheetTransition;
    if (isMobile) {
      window.setTimeout(function () {
        if (transition === editorSheetTransition) panel.hidden = true;
      }, 280);
    } else panel.hidden = true;
    document.getElementById("createLayout").classList.remove("has-editor-tools");
    document.querySelectorAll("[data-editor-pane]").forEach(function (button) {
      button.classList.remove("is-active");
      button.setAttribute("aria-expanded", "false");
    });
  }

  function startEditorSheetDrag(event) {
    if (!window.matchMedia || !window.matchMedia("(max-width: 700px)").matches ||
        event.button !== undefined && event.button !== 0) return;
    editorSheetPointer = { id: event.pointerId, startY: event.clientY, deltaY: 0 };
    event.preventDefault();
  }

  function moveEditorSheetDrag(event) {
    if (!editorSheetPointer || event.pointerId !== editorSheetPointer.id) return;
    editorSheetPointer.deltaY = Math.max(0, event.clientY - editorSheetPointer.startY);
    document.getElementById("editorToolsPanel").style.setProperty(
      "--sheet-drag-offset",
      Math.min(editorSheetPointer.deltaY, window.innerHeight * 0.8) + "px"
    );
  }

  function endEditorSheetDrag(event) {
    if (!editorSheetPointer || event.pointerId !== editorSheetPointer.id) return;
    const shouldClose = editorSheetPointer.deltaY > 90;
    editorSheetPointer = null;
    if (shouldClose) closeEditorToolsPanel();
    else document.getElementById("editorToolsPanel").style.removeProperty("--sheet-drag-offset");
  }

  function resolveAssetUrl(value, baseUrl) {
    if (typeof value !== "string" || !value) return "";
    try {
      const url = new URL(value, baseUrl);
      return url.protocol === "https:" ? url.href : "";
    } catch (error) {
      return "";
    }
  }

  function setAssetSearchStatus(message) {
    document.getElementById("assetSearchStatus").textContent = message;
  }

  function renderAssetSearchResults() {
    const results = document.getElementById("assetResults");
    results.replaceChildren();
    assetSearchResults.forEach(function (asset, index) {
      const card = document.createElement("article");
      card.className = "asset-result";
      const source = asset.assetProvider;
      const previewUrl = resolveAssetUrl(asset.preview || asset.image, "https://api.openverse.org");
      const placeholder = document.createElement("span");
      placeholder.className = "asset-result-placeholder";
      placeholder.innerHTML = '<i class="ri-image-line" aria-hidden="true"></i>';
      if (previewUrl) {
        const image = document.createElement("img");
        image.src = previewUrl;
        image.alt = "";
        image.loading = "lazy";
        image.referrerPolicy = "no-referrer";
        image.addEventListener("error", function () {
          if (image.parentNode) image.replaceWith(placeholder);
        }, { once: true });
        card.appendChild(image);
      } else {
        card.appendChild(placeholder);
      }
      const name = document.createElement("strong");
      name.textContent = asset.name || asset.title || "Untitled";
      const sourceUrl = resolveAssetUrl(asset.sourceUrl, source === "iconify" ? "https://iconify.design" : "https://api.openverse.org");
      const category = document.createElement(sourceUrl && sourceUrl.indexOf("https://") === 0 ? "a" : "small");
      category.className = "asset-result-source";
      category.textContent = source === "iconify"
        ? "Icon · " + asset.collectionName + " · " + asset.licenseLabel
        : "Openverse · " + asset.licenseLabel + (asset.creator ? " · " + asset.creator : "");
      if (category.tagName === "A") {
        category.href = sourceUrl;
        category.target = "_blank";
        category.rel = "noopener noreferrer";
        category.title = "View source and license information";
      }
      const addButton = document.createElement("button");
      addButton.type = "button";
      addButton.className = "btn btn-soft btn-sm";
      addButton.dataset.assetIndex = String(index);
      addButton.textContent = "Add to page";
      card.append(name, category, addButton);
      results.appendChild(card);
    });
  }

  function assetSearchTokens(value) {
    return String(value || "").toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  }

  function getOpenverseCandidates(data, query) {
    const assetTypeTerms = new Set([
      "sticker", "stickers", "icon", "icons", "illustration", "illustrations",
      "clipart", "image", "images", "photo", "photos", "emote", "emotes",
      "emoji", "emojis", "png", "svg", "asset", "assets", "artwork"
    ]);
    const requestedTokens = assetSearchTokens(query);
    const semanticTokens = requestedTokens.filter(function (token) { return !assetTypeTerms.has(token); });
    const queryTokens = semanticTokens.length ? semanticTokens : requestedTokens;
    const minimumMatches = Math.max(1, Math.ceil(queryTokens.length * 0.5));
    return (Array.isArray(data.results) ? data.results : [])
      .filter(function (asset) {
        return asset && ["cc0", "pdm"].includes(String(asset.license || "").toLowerCase()) &&
          asset.mature !== true && typeof asset.url === "string" && typeof asset.thumbnail === "string";
      })
      .map(function (asset) {
        const title = String(asset.title || "Untitled image");
        const tags = Array.isArray(asset.tags)
          ? asset.tags.map(function (tag) { return tag && tag.name || ""; }).join(" ")
          : "";
        const contentTokens = new Set(assetSearchTokens(title + " " + tags));
        const matchCount = queryTokens.filter(function (token) { return contentTokens.has(token); }).length;
        return {
          name: title,
          image: asset.url,
          preview: asset.thumbnail,
          sourceUrl: asset.foreign_landing_url || asset.detail_url || "",
          creator: String(asset.creator || ""),
          licenseLabel: String(asset.license || "").toLowerCase() === "cc0" ? "CC0" : "Public Domain",
          matchCount: matchCount,
          relevance: matchCount + (title.toLocaleLowerCase().includes(query.toLocaleLowerCase()) ? 2 : 0),
          assetProvider: "openverse"
        };
      })
      .filter(function (asset) { return !queryTokens.length || asset.matchCount >= minimumMatches; })
      .sort(function (first, second) { return second.relevance - first.relevance; })
      .slice(0, 24);
  }

  async function searchAssetProvider(query, provider) {
    if (provider === "openverse") {
      const endpoint = new URL("https://api.openverse.org/v1/images/");
      endpoint.searchParams.set("q", query);
      endpoint.searchParams.set("page_size", "20");
      endpoint.searchParams.set("license", "cc0,pdm");
      endpoint.searchParams.set("filter_dead", "true");
      endpoint.searchParams.set("mature", "false");
      const response = await fetch(endpoint.href, { mode: "cors" });
      if (!response.ok) throw new Error("Openverse image search is unavailable.");
      return getOpenverseCandidates(await response.json(), query);
    }
    const endpoint = new URL("https://api.iconify.design/search");
    endpoint.searchParams.set("query", query);
    endpoint.searchParams.set("limit", "32");
    const response = await fetch(endpoint.href, { mode: "cors" });
    if (!response.ok) throw new Error("Iconify icon search is unavailable.");
    const data = await response.json();
    const collections = data.collections || {};
    return (Array.isArray(data.icons) ? data.icons : []).slice(0, 24).map(function (icon) {
      if (typeof icon !== "string") return null;
      const separator = icon.indexOf(":");
      if (separator <= 0) return null;
      const prefix = icon.slice(0, separator);
      const iconName = icon.slice(separator + 1);
      const collection = collections[prefix] || {};
      const license = collection.license || {};
      if (!license.title || !iconName) return null;
      const imageUrl = new URL(
        "https://api.iconify.design/" + encodeURIComponent(prefix) + "/" + encodeURIComponent(iconName) + ".svg"
      );
      imageUrl.searchParams.set("width", "128");
      imageUrl.searchParams.set("height", "128");
      imageUrl.searchParams.set("color", "#718b70");
      return {
        name: iconName.replace(/[-_]/g, " "),
        image: imageUrl.href,
        preview: imageUrl.href,
        sourceUrl: license.url || collection.author && collection.author.url || "",
        collectionName: collection.name || prefix,
        licenseLabel: license.title,
        assetProvider: "iconify"
      };
    }).filter(Boolean);
  }

  async function searchAssets(event) {
    event.preventDefault();
    const query = document.getElementById("assetQuery").value.trim().slice(0, 100);
    if (query.length < 2) {
      setAssetSearchStatus("Type at least two letters to search.");
      return;
    }
    const button = document.getElementById("assetSearchButton");
    button.disabled = true;
    button.classList.add("is-loading");
    const providers = ["openverse", "iconify"];
    const providerLabels = { openverse: "Openverse images", iconify: "Iconify icons" };
    const providerResults = {};
    try {
      const cacheIds = providers.map(function (provider) {
        return getApiCacheId("asset-search", provider + "|" + encodeURIComponent(query.toLowerCase()), "shared");
      });
      const cachedResults = await Promise.all(cacheIds.map(readApiCache));
      let hasCachedResults = false;
      cachedResults.forEach(function (results, index) {
        if (!Array.isArray(results)) return;
        providerResults[providers[index]] = results;
        hasCachedResults = true;
      });
      if (hasCachedResults) {
        renderAssetProviderResults(providerResults);
        setAssetSearchStatus("Showing saved open assets while refreshing…");
      } else {
        setAssetSearchStatus("Searching CC0/public-domain images and openly licensed icons...");
      }

      const results = await Promise.allSettled(providers.map(async function (provider, index) {
        const freshResults = await searchAssetProvider(query, provider);
        await writeApiCache(cacheIds[index], freshResults);
        return freshResults;
      }));
      const failedProviders = [];
      results.forEach(function (result, index) {
        if (result.status === "fulfilled") providerResults[providers[index]] = result.value;
        else failedProviders.push(providerLabels[providers[index]]);
      });
      const assets = renderAssetProviderResults(providerResults);
      const notes = [];
      if (failedProviders.length) {
        notes.push("Unavailable: " + failedProviders.join(", ") + ".");
      }
      if (assets.length) {
        setAssetSearchStatus(assets.length + " open assets. " + notes.join(" "));
      } else if (failedProviders.length) {
        setAssetSearchStatus("Search failed for " + failedProviders.join(" and ") + ". Check your connection and try again.");
      } else {
        setAssetSearchStatus("No open matches this time. Try a more specific word. " + notes.join(" "));
      }
    } catch (error) {
      setAssetSearchStatus(error.message || "Search didn't work just now. Check your connection and try again.");
    } finally {
      button.disabled = false;
      button.classList.remove("is-loading");
    }
  }

  function renderAssetProviderResults(providerResults) {
    assetSearchResults = [];
    const images = providerResults.openverse || [];
    const icons = providerResults.iconify || [];
    for (let index = 0; index < Math.max(images.length, icons.length) && assetSearchResults.length < 48; index += 1) {
      if (images[index]) assetSearchResults.push(images[index]);
      if (icons[index]) assetSearchResults.push(icons[index]);
    }
    renderAssetSearchResults();
    return assetSearchResults;
  }

  function cleanSvgForCanvas(source) {
    const documentSvg = new DOMParser().parseFromString(source, "image/svg+xml");
    const svg = documentSvg.documentElement;
    if (!svg || svg.localName !== "svg" || documentSvg.querySelector("parsererror")) {
      throw new Error("This illustration couldn't be opened.");
    }
    documentSvg.querySelectorAll("script, foreignObject").forEach(function (node) { node.remove(); });
    documentSvg.querySelectorAll("style").forEach(function (node) {
      if (/@import|url\s*\(\s*['"]?(?:https?:|\/\/|data:text)/i.test(node.textContent)) node.remove();
    });
    documentSvg.querySelectorAll("*").forEach(function (node) {
      Array.from(node.attributes).forEach(function (attribute) {
        const name = attribute.name.toLowerCase();
        const value = attribute.value.trim();
        if (name.startsWith("on") || ((name === "href" || name.endsWith(":href")) &&
            value && !value.startsWith("#") && !value.startsWith("data:image/"))) {
          node.removeAttribute(attribute.name);
        }
        if (name === "style" && /url\s*\(\s*['"]?(?:https?:|\/\/|data:text)/i.test(value)) node.removeAttribute(attribute.name);
      });
    });
    return new XMLSerializer().serializeToString(svg);
  }

  async function addAssetToPage(asset, source) {
    source = asset.assetProvider || source;
    if (isAddingPage || publishState) {
      showToast("Finish the current page action before adding an image.");
      return;
    }
    setAssetSearchStatus("Getting your picture ready...");
    try {
      const baseUrl = source === "iconify" ? "https://api.iconify.design" : "https://api.openverse.org";
      const urls = [asset.image, asset.preview].map(function (value) {
        return resolveAssetUrl(value, baseUrl);
      }).filter(function (url, index, list) { return url && list.indexOf(url) === index; });
      let blob = null;
      for (const url of urls) {
        try {
          const response = await fetch(url, { mode: "cors" });
          if (!response.ok) continue;
          const candidate = await response.blob();
          if (candidate.type.startsWith("image/")) {
            blob = candidate;
            break;
          }
        } catch (error) {
          blob = null;
        }
      }
      if (!blob) throw new Error("This open asset couldn't be opened. Try another result.");
      if (source === "iconify" || blob.type.indexOf("svg") >= 0) {
        blob = new Blob([cleanSvgForCanvas(await blob.text())], { type: "image/svg+xml" });
      }
      const data = await preparePhotoData(blob);
      const assetName = (asset.name || "Saved artwork") +
        (source === "iconify" ? " (" + asset.licenseLabel + ")" : " (CC0/Public Domain)");
      const galleryId = await addPreparedPhotoToGallery(data, assetName);
      addPhotoDataToPage(data, galleryId);
      const licenseNote = source === "iconify" ? asset.licenseLabel : "CC0/Public Domain";
      setAssetSearchStatus(galleryId
        ? "Added to your page and gallery · " + licenseNote + "."
        : "Added to the page · " + licenseNote + ". Your gallery couldn't save another copy.");
    } catch (error) {
      setAssetSearchStatus(error.message || "This picture couldn't be added. Try another one.");
    }
  }

  function renderLayers() {
    const list = document.getElementById("layerList");
    if (!list) return;
    list.replaceChildren();
    if (!items.length) {
      const empty = document.createElement("p");
      empty.className = "layer-empty";
      empty.textContent = "Add text or a picture to see its layer here.";
      list.appendChild(empty);
      return;
    }
    items.slice().reverse().forEach(function (item) {
      const index = items.indexOf(item);
      const label = item.type === "text"
        ? "Text · " + String(item.text || "Untitled").split("\n")[0]
        : item.type === "image" && item.frameStyle === "filmstrip-frame"
          ? "Filmstrip photo " + (Number(item.groupIndex) + 1)
          : item.type === "image" && item.frameStyle === "polaroid"
            ? "Polaroid photo " + (Number(item.groupIndex) + 1)
            : item.type === "image" ? "Picture" : "Marker";
      const row = document.createElement("div");
      row.className = "layer-row" + (item.id === selectedItemId ? " is-selected" : "") +
        (item.visible === false ? " is-hidden" : "");
      row.draggable = true;
      row.dataset.layerId = item.id;
      const grip = document.createElement("span");
      grip.className = "layer-grip";
      grip.innerHTML = '<i class="ri-draggable"></i>';
      grip.setAttribute("aria-hidden", "true");
      const select = document.createElement("button");
      select.type = "button";
      select.className = "layer-name";
      select.dataset.layerSelect = item.id;
      select.textContent = label;
      select.title = label;
      const moveUp = document.createElement("button");
      moveUp.type = "button";
      moveUp.className = "layer-action";
      moveUp.dataset.layerMove = "up";
      moveUp.dataset.layerId = item.id;
      moveUp.disabled = index === items.length - 1;
      moveUp.setAttribute("aria-label", "Move " + label + " forward");
      moveUp.innerHTML = '<i class="ri-arrow-up-line"></i>';
      const moveDown = document.createElement("button");
      moveDown.type = "button";
      moveDown.className = "layer-action";
      moveDown.dataset.layerMove = "down";
      moveDown.dataset.layerId = item.id;
      moveDown.disabled = index === 0;
      moveDown.setAttribute("aria-label", "Move " + label + " backward");
      moveDown.innerHTML = '<i class="ri-arrow-down-line"></i>';
      const visibility = document.createElement("button");
      visibility.type = "button";
      visibility.className = "layer-action";
      visibility.dataset.layerVisibility = item.id;
      visibility.setAttribute("aria-label", (item.visible === false ? "Show " : "Hide ") + label);
      visibility.innerHTML = item.visible === false ? '<i class="ri-eye-off-line"></i>' : '<i class="ri-eye-line"></i>';
      const lock = document.createElement("button");
      lock.type = "button";
      lock.className = "layer-action";
      lock.dataset.layerLock = item.id;
      lock.setAttribute("aria-label", (item.locked ? "Unlock " : "Lock ") + label);
      lock.innerHTML = item.locked ? '<i class="ri-lock-line"></i>' : '<i class="ri-lock-unlock-line"></i>';
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "layer-action";
      remove.dataset.layerDelete = item.id;
      remove.setAttribute("aria-label", "Remove " + label);
      remove.innerHTML = '<i class="ri-delete-bin-line"></i>';
      row.append(grip, select, moveUp, moveDown, visibility, lock, remove);
      list.appendChild(row);
    });
  }

  function reorderLayer(movingId, targetId) {
    const from = items.findIndex(function (item) { return item.id === movingId; });
    const target = items.findIndex(function (item) { return item.id === targetId; });
    if (from < 0 || target < 0 || from === target) return;
    const moving = items.splice(from, 1)[0];
    const targetNow = items.findIndex(function (item) { return item.id === targetId; });
    items.splice(targetNow + 1, 0, moving);
    renderLayers();
    drawCanvas(true);
    saveDraft();
  }

  function createBookTile(book, additionalClass) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "book-tile" + (additionalClass ? " " + additionalClass : "");
    button.dataset.bookId = book.id;
    const cover = document.createElement("span");
    cover.className = "book-cover";
    const theme = getBookThemePalette(book.category);
    cover.style.background = "linear-gradient(145deg, " + theme.primary + ", " + shadeColor(theme.primary, -18) + ")";
    const icon = document.createElement("i");
    icon.className = theme.icon;
    const titleText = book.title || "Untitled travel book";
    const title = document.createElement("strong");
    title.textContent = titleText;
    const coverLabel = document.createElement("small");
    coverLabel.textContent = book.category || "Lagalag ni Karl";
    cover.append(icon, title, coverLabel);
    const meta = document.createElement("span");
    meta.className = "book-meta";
    const metaTitle = document.createElement("strong");
    metaTitle.textContent = titleText;
    const metaDetails = document.createElement("small");
    const pageCount = Number(book.pageCount) || (book.pages || []).length;
    metaDetails.textContent = pageCount + (pageCount === 1 ? " page" : " pages") + " · " + (book.author || "Lagalag ni Karl");
    meta.append(metaTitle, metaDetails);
    button.setAttribute("aria-label", "Open " + titleText + ", " + pageCount + (pageCount === 1 ? " page" : " pages"));
    button.append(cover, meta);
    return button;
  }

  function renderBooks(target, list) {
    const fragment = document.createDocumentFragment();
    list.forEach(function (book) { fragment.appendChild(createBookTile(book)); });
    target.replaceChildren(fragment);
  }

  const FEED_REACTIONS = [
    { emoji: "❤️", label: "Heart" },
    { emoji: "⭐", label: "Star" },
    { emoji: "🔥", label: "Fire" }
  ];

  function getFeedAuthor(book) {
    return String(book.ownerName || book.author || book.ownerUsername || "A friend").trim() || "A friend";
  }

  function createFeedElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function createFeedIcon(className) {
    const icon = createFeedElement("i", className);
    icon.setAttribute("aria-hidden", "true");
    return icon;
  }

  function createFriendAvatar(name) {
    const avatar = createFeedElement("span", "friend-avatar", (Array.from(name)[0] || "F").toUpperCase());
    const hue = Array.from(name).reduce(function (total, char) { return (total + char.codePointAt(0) * 47) % 360; }, 0);
    avatar.style.background = "hsl(" + hue + " 34% 40%)";
    avatar.setAttribute("aria-hidden", "true");
    return avatar;
  }

  function getFeedTimestamp(book) {
    const value = Date.parse(book.publishedAt || book.createdAt || book.updatedAt || "");
    return Number.isFinite(value) ? value : 0;
  }

  function formatFeedTime(timestamp) {
    if (!timestamp) return "";
    const minutes = Math.floor((Date.now() - timestamp) / 60000);
    if (minutes < 1) return "Just now";
    if (minutes < 60) return minutes + "m";
    if (minutes < 1440) return Math.floor(minutes / 60) + "h";
    if (minutes < 10080) return Math.floor(minutes / 1440) + "d";
    const date = new Date(timestamp);
    const options = { month: "short", day: "numeric" };
    if (date.getFullYear() !== new Date().getFullYear()) options.year = "numeric";
    return date.toLocaleDateString(undefined, options);
  }

  function createFriendPost(book) {
    const authorName = getFeedAuthor(book);
    const titleText = book.title || "Untitled travel book";
    const theme = getBookThemePalette(book.category);
    const pageCount = Number(book.pageCount) || 0;
    const pageLabel = pageCount ? pageCount + (pageCount === 1 ? " page" : " pages") : "";

    const post = createFeedElement("article", "friend-post feed-card");
    post.dataset.postId = book.id;
    post.setAttribute("aria-label", titleText + " by " + authorName);

    const header = createFeedElement("header", "friend-post-header");
    const author = createFeedElement("div", "friend-post-author");
    const name = createFeedElement("p");
    name.append(createFeedElement("strong", "", authorName), document.createTextNode(" shared a book"));
    const details = createFeedElement("small");
    const parts = [formatFeedTime(getFeedTimestamp(book)), book.ownerUsername ? "@" + book.ownerUsername : ""].filter(Boolean);
    details.textContent = parts.join(" · ") + (parts.length ? " · " : "");
    const privacy = String(book.privacy || "").toUpperCase();
    const audience = createFeedIcon(privacy === "PUBLIC" ? "ri-earth-line" : "ri-group-line");
    audience.title = privacy === "PUBLIC" ? "Public" : "Shared with friends";
    details.appendChild(audience);
    author.append(name, details);
    header.append(createFriendAvatar(authorName), author);
    post.appendChild(header);

    const captionText = String(book.subtitle || book.description || "").trim();
    if (captionText) post.appendChild(createFeedElement("p", "friend-post-caption", captionText));

    const media = createFeedElement("button", "book-tile friend-post-media");
    media.type = "button";
    media.dataset.bookId = book.id;
    media.setAttribute("aria-label", "Read " + titleText + (pageLabel ? ", " + pageLabel : ""));
    media.style.setProperty("--theme", theme.primary);
    media.style.setProperty("--theme-light", theme.light);
    const cover = createFeedElement("span", "book-cover");
    cover.style.background = "linear-gradient(145deg, " + theme.primary + ", " + shadeColor(theme.primary, -18) + ")";
    cover.append(createFeedIcon(theme.icon), createFeedElement("strong", "", titleText), createFeedElement("small", "", authorName));
    media.appendChild(cover);
    const strip = createFeedElement("span", "friend-post-strip");
    const stripCopy = createFeedElement("span");
    stripCopy.append(
      createFeedElement("small", "", [book.category || "General", pageLabel].filter(Boolean).join(" · ")),
      createFeedElement("strong", "", titleText)
    );
    strip.append(stripCopy, createFeedElement("span", "friend-post-read", "Read book"));
    media.appendChild(strip);
    post.appendChild(media);

    const counts = book.reactions && book.reactions.counts || {};
    const used = FEED_REACTIONS.filter(function (reaction) { return Number(counts[reaction.emoji]) > 0; });
    if (used.length) {
      const total = used.reduce(function (sum, reaction) { return sum + Number(counts[reaction.emoji]); }, 0);
      const summary = createFeedElement("p", "friend-post-summary");
      summary.append(
        createFeedElement("span", "friend-post-emojis", used.map(function (reaction) { return reaction.emoji; }).join("")),
        createFeedElement("span", "", total + (total === 1 ? " reaction" : " reactions"))
      );
      post.appendChild(summary);
    }

    const actions = createFeedElement("div", "friend-post-actions");
    FEED_REACTIONS.forEach(function (reaction) {
      const button = createFeedElement("button");
      button.type = "button";
      button.dataset.feedReaction = reaction.emoji;
      const pressed = Boolean(book.myReactions && book.myReactions[reaction.emoji]);
      button.setAttribute("aria-pressed", String(pressed));
      button.append(createFeedElement("span", "", reaction.emoji), createFeedElement("span", "", reaction.label));
      actions.appendChild(button);
    });
    const share = createFeedElement("button");
    share.type = "button";
    share.dataset.feedShare = "true";
    share.append(createFeedIcon("ri-share-forward-line"), createFeedElement("span", "", "Share"));
    actions.appendChild(share);
    post.appendChild(actions);
    return post;
  }

  function renderFriendBooks(target, list) {
    const fragment = document.createDocumentFragment();
    list.forEach(function (book) { fragment.appendChild(createFriendPost(book)); });
    target.replaceChildren(fragment);
  }

  function updateFriendPost(book) {
    const post = Array.from(document.querySelectorAll("#friendBooks .friend-post"))
      .find(function (element) { return element.dataset.postId === String(book.id); });
    if (post) post.replaceWith(createFriendPost(book));
  }

  function syncFeedReactions(book) {
    const feedBook = book && friendsFeedBooks.find(function (entry) { return entry.id === (book.bookId || book.id); });
    if (!feedBook || !book.reactions) return;
    feedBook.reactions = book.reactions;
    feedBook.myReactions = Object.assign({}, feedBook.myReactions, book.myReactions);
    updateFriendPost(feedBook);
  }

  async function reactFromFeed(book, emoji, button) {
    if (!apiReady) {
      showToast("Reactions aren't available right now. Please try again later.");
      return;
    }
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    try {
      const result = await apiRequest("reactBook", {
        bookId: book.id,
        emoji: emoji,
        sessionToken: account ? account.sessionToken : "",
        visitorId: getVisitorId(),
        shareToken: book.shareToken || ""
      });
      book.reactions = result.reactions;
      book.myReactions = Object.assign({}, book.myReactions);
      book.myReactions[emoji] = !result.toggledOff;
      updateFriendPost(book);
      const post = Array.from(document.querySelectorAll("#friendBooks .friend-post"))
        .find(function (element) { return element.dataset.postId === String(book.id); });
      const next = post && Array.from(post.querySelectorAll("[data-feed-reaction]"))
        .find(function (element) { return element.dataset.feedReaction === emoji; });
      if (next) next.focus({ preventScroll: true });
    } catch (error) {
      console.error("Could not save the feed reaction.", error);
    } finally {
      button.disabled = false;
      button.removeAttribute("aria-busy");
    }
  }

  function renderFeedFilters() {
    const people = new Map();
    friendsFeedBooks.forEach(function (book) {
      const key = book.ownerUsername || getFeedAuthor(book);
      if (!people.has(key)) people.set(key, getFeedAuthor(book));
    });
    const search = document.getElementById("friendsFeedSearch");
    const strip = document.getElementById("friendPeople");
    strip.hidden = people.size < 2;
    strip.replaceChildren();
    people.forEach(function (name, key) {
      const button = createFeedElement("button", "feed-person");
      button.type = "button";
      button.dataset.feedPerson = key;
      button.setAttribute("aria-pressed", String(search.value === key));
      button.append(createFriendAvatar(name), createFeedElement("span", "", name.split(/\s+/)[0]));
      strip.appendChild(button);
    });

    const categories = Array.from(new Set(friendsFeedBooks.map(function (book) { return String(book.category || "General"); })));
    if (categories.indexOf(friendsFeedCategory) < 0) friendsFeedCategory = "";
    const chips = document.getElementById("friendsFeedChips");
    chips.hidden = categories.length < 2;
    chips.replaceChildren();
    [""].concat(categories).forEach(function (category) {
      const chip = createFeedElement("button", "feed-chip", category || "All");
      chip.type = "button";
      chip.dataset.feedCategory = category;
      chip.setAttribute("aria-pressed", String(category === friendsFeedCategory));
      chips.appendChild(chip);
    });
  }

  function renderFriendsFeed() {
    const query = document.getElementById("friendsFeedSearch").value.trim().toLocaleLowerCase();
    renderFeedFilters();
    const matchingBooks = friendsFeedBooks.filter(function (book) {
      const searchText = [book.title, book.author, book.ownerName, book.ownerUsername, book.category]
        .filter(Boolean).join(" ").toLocaleLowerCase();
      return (!query || searchText.includes(query)) &&
        (!friendsFeedCategory || String(book.category || "General") === friendsFeedCategory);
    });
    const filtered = Boolean(query || friendsFeedCategory);
    const feed = document.getElementById("friendBooks");
    const showSkeleton = friendsFeedLoading && !friendsFeedBooks.length;
    renderFriendBooks(feed, matchingBooks);
    feed.setAttribute("aria-busy", String(friendsFeedLoading));
    if (showSkeleton) {
      for (let index = 0; index < 2; index += 1) feed.appendChild(createFeedElement("div", "feed-card feed-skeleton"));
    }
    document.getElementById("clearFriendsFeedSearch").hidden = !query;
    const count = document.getElementById("friendsFeedCount");
    count.hidden = !friendsFeedBooks.length;
    count.textContent = filtered
      ? matchingBooks.length + " of " + friendsFeedBooks.length + " books"
      : friendsFeedBooks.length + (friendsFeedBooks.length === 1 ? " book" : " books");
    document.querySelector(".friends-feed-tools").hidden = !friendsFeedBooks.length;
    document.getElementById("friendsEmpty").hidden = showSkeleton || friendsFeedBooks.length > 0;
    document.getElementById("friendsNoResults").hidden = !filtered || matchingBooks.length > 0 || friendsFeedBooks.length === 0;

    const signedIn = Boolean(account);
    const user = signedIn ? account.user : null;
    const myName = String(user && (user.displayName || user.username) || "");
    document.getElementById("feedComposer").hidden = !signedIn;
    document.getElementById("composerAvatar").textContent = (Array.from(myName)[0] || "U").toUpperCase();
    document.getElementById("composerPrompt").textContent = "Share a new journey" + (myName ? ", " + myName.split(/\s+/)[0] : "") + "…";
    document.getElementById("friendsEmptyTitle").textContent = signedIn ? "Your circle is ready." : "Your circle starts here.";
    document.getElementById("friendsEmptyCopy").textContent = signedIn
      ? "Add a friend by username. Their books will appear here when they share them with friends."
      : "Sign in to find friends and see the travel books they choose to share.";
    document.getElementById("friendsEmptyAction").innerHTML = signedIn
      ? '<i class="ri-user-search-line"></i> Find a friend'
      : '<i class="ri-login-box-line"></i> Sign in or register';
  }

  function resetFriendsFilters() {
    const search = document.getElementById("friendsFeedSearch");
    search.value = "";
    friendsFeedCategory = "";
    renderFriendsFeed();
  }

  function setFriendFinderOpen(open) {
    document.getElementById("friendFinder").classList.toggle("is-open", open);
    document.getElementById("toggleFriendFinder").setAttribute("aria-expanded", String(open));
    if (open) document.getElementById("friendUsername").focus();
  }

  function renderFilteredBooks() {
    const filter = document.getElementById("bookFilter").value;
    const visibleBooks = filter === "all" ? books : books.filter(function (book) {
      if (filter === "uploaded") return book.isMine;
      return String(book.category || "General") === filter;
    });
    const shelf = document.getElementById("allBooks");
    renderBooks(shelf, visibleBooks);
    if (!visibleBooks.length) {
      const empty = document.createElement("p");
      empty.className = "empty-message shelf-empty";
      empty.textContent = filter === "uploaded"
        ? "You haven't published a book yet. Start with a page in Create."
        : books.length ? "No books match this choice yet." : "Your bookshelf is empty. Make a page and publish your first book.";
      shelf.appendChild(empty);
    }
  }

  function makeLandscapeData(seed, portrait) {
    const palettes = [
      ["#c9e8f1", "#b8d981", "#73944d", "#f7e6bd"],
      ["#d9e8f5", "#c5d6a5", "#6f8b72", "#f3d9a1"],
      ["#d4e9e9", "#a9cbb9", "#588777", "#f8dfb2"],
      ["#d9e5fa", "#c2d2a7", "#778a59", "#f4ce98"]
    ];
    const colors = palettes[seed % palettes.length];
    const width = portrait ? 480 : 720;
    const height = portrait ? 850 : 480;
    const horizon = Math.round(height * 0.62);
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height + '" viewBox="0 0 ' + width + ' ' + height + '">' +
      '<defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="' + colors[0] + '"/><stop offset="1" stop-color="#f8fcf6"/></linearGradient></defs>' +
      '<rect width="100%" height="100%" fill="url(#sky)"/><circle cx="' + Math.round(width * .72) + '" cy="' + Math.round(height * .2) + '" r="' + Math.round(width * .09) + '" fill="' + colors[3] + '" opacity=".88"/>' +
      '<path d="M0 ' + horizon + ' Q' + Math.round(width * .28) + ' ' + Math.round(height * .42) + ' ' + Math.round(width * .5) + ' ' + horizon + ' T' + width + ' ' + Math.round(height * .55) + ' V' + height + ' H0Z" fill="' + colors[1] + '"/>' +
      '<path d="M0 ' + Math.round(height * .68) + ' Q' + Math.round(width * .2) + ' ' + Math.round(height * .54) + ' ' + Math.round(width * .42) + ' ' + Math.round(height * .7) + ' T' + width + ' ' + Math.round(height * .64) + ' V' + height + ' H0Z" fill="' + colors[2] + '"/>' +
      '<g fill="#fff" opacity=".8"><ellipse cx="' + Math.round(width * .24) + '" cy="' + Math.round(height * .24) + '" rx="' + Math.round(width * .08) + '" ry="' + Math.round(height * .04) + '"/><ellipse cx="' + Math.round(width * .31) + '" cy="' + Math.round(height * .22) + '" rx="' + Math.round(width * .1) + '" ry="' + Math.round(height * .055) + '"/><ellipse cx="' + Math.round(width * .38) + '" cy="' + Math.round(height * .24) + '" rx="' + Math.round(width * .075) + '" ry="' + Math.round(height * .04) + '"/></g></svg>';
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  }

  function makeTemplateText(text, x, y, size, width, color) {
    return {
      id: makeItemId(),
      type: "text",
      text: text,
      font: "sans",
      color: color || "#344b48",
      size: size || 48,
      width: width || .78,
      x: x,
      y: y,
      isPlaceholder: true
    };
  }

  function createFilmstripItems(count, orientation) {
    const horizontal = orientation === "horizontal";
    const groupId = makeItemId();
    const groupX = horizontal ? .06 : .27;
    const groupY = horizontal ? .325 : .07;
    const groupWidth = horizontal ? .88 : .46;
    const groupHeight = horizontal ? .35 : .86;
    const itemsForStrip = [];
    for (let index = 0; index < count; index += 1) {
      const gap = horizontal ? groupWidth * .012 : groupHeight * .012;
      const margin = horizontal ? groupWidth * .03 : groupHeight * .03;
      const frameWidth = horizontal
        ? (groupWidth - margin * 2 - gap * (count - 1)) / count
        : groupWidth * .70;
      const frameHeight = horizontal
        ? groupHeight * .76
        : (groupHeight - margin * 2 - gap * (count - 1)) / count;
      const x = horizontal
        ? groupX + margin + index * (frameWidth + gap)
        : groupX + groupWidth * .15;
      const y = horizontal
        ? groupY + groupHeight * .12
        : groupY + margin + index * (frameHeight + gap);
      const item = makeTemplateImage(
        x, y, frameWidth, index, !horizontal || count > 2, frameHeight
      );
      Object.assign(item, {
        frameStyle: "filmstrip-frame",
        groupId: groupId,
        groupType: "filmstrip",
        groupIndex: index,
        groupCount: count,
        groupOrientation: orientation,
        groupX: groupX,
        groupY: groupY,
        groupWidth: groupWidth,
        groupHeight: groupHeight
      });
      itemsForStrip.push(item);
    }
    return itemsForStrip;
  }

  function makeTemplateImage(x, y, width, seed, portrait, height) {
    const imageData = makeLandscapeData(seed, portrait);
    const image = new Image();
    image.onload = function () { drawCanvas(true); };
    image.src = imageData;
    return {
      id: makeItemId(),
      type: "image",
      image: image,
      imageData: imageData,
      width: width,
      initialWidth: width,
      height: height || null,
      initialHeight: height || null,
      fullPage: width === 1 && height === 1,
      filter: "none",
      adjustments: { brightness: 100, contrast: 100, saturation: 100, blur: 0 },
      x: x,
      y: y
    };
  }

  function drawFittedText(context, text, x, y, maxWidth, size, family) {
    let fontSize = size;
    context.font = "700 " + fontSize + "px " + family;
    while (fontSize > 12 && context.measureText(text).width > maxWidth) {
      fontSize -= 2;
      context.font = "700 " + fontSize + "px " + family;
    }
    context.fillText(text, x, y, maxWidth);
  }

  function drawRoundedRect(context, x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    context.beginPath();
    context.moveTo(x + r, y);
    context.lineTo(x + width - r, y);
    context.quadraticCurveTo(x + width, y, x + width, y + r);
    context.lineTo(x + width, y + height - r);
    context.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
    context.lineTo(x + r, y + height);
    context.quadraticCurveTo(x, y + height, x, y + height - r);
    context.lineTo(x, y + r);
    context.quadraticCurveTo(x, y, x + r, y);
    context.closePath();
  }

  async function addGeneratedCanvasToPage(sourceCanvas, name) {
    if (isAddingPage || publishState) {
      showToast("Finish the current page action before adding another item.");
      return;
    }
    isAddingPage = true;
    updateBatchControls();
    try {
      const blob = await new Promise(function (resolve, reject) {
        sourceCanvas.toBlob(function (value) {
          if (value) resolve(value);
          else reject(new Error("This travel design couldn't be prepared."));
        }, "image/png");
      });
      const data = await preparePhotoData(blob);
      const galleryId = await addPreparedPhotoToGallery(data, name);
      addPhotoDataToPage(data, galleryId, undefined, undefined, true);
      showToast(galleryId ? "Added to your page and gallery." : "Added to your page.");
    } catch (error) {
      showToast(error.message || "That travel design couldn't be added.");
    } finally {
      isAddingPage = false;
      updateBatchControls();
    }
  }

  function localDateValue(date) {
    return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" +
      String(date.getDate()).padStart(2, "0");
  }

  function geolocationErrorMessage(error) {
    if (error && error.code === 1) return "Location permission was denied. Allow location access and try again.";
    if (error && error.code === 2) return "Your current location couldn't be determined. Try again where GPS is available.";
    if (error && error.code === 3) return "Location lookup timed out. Try again.";
    return "Your current location couldn't be found.";
  }

  async function reverseGeocode(latitude, longitude) {
    const url = new URL("https://nominatim.openstreetmap.org/reverse");
    url.searchParams.set("lat", String(latitude));
    url.searchParams.set("lon", String(longitude));
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("addressdetails", "1");
    url.searchParams.set("zoom", "18");
    const controller = new AbortController();
    const timeout = window.setTimeout(function () { controller.abort(); }, 12000);
    let response;
    try {
      response = await fetch(url.href, {
        mode: "cors",
        headers: { "Accept-Language": "en" },
        signal: controller.signal
      });
    } catch (error) {
      if (error.name === "AbortError") throw new Error("Full address lookup timed out.");
      throw new Error("Full address lookup couldn't connect.");
    } finally {
      window.clearTimeout(timeout);
    }
    if (!response.ok) throw new Error("Full address lookup is unavailable.");
    const result = await response.json();
    const address = result.address || {};
    const place = address.city || address.town || address.village || address.municipality ||
      address.hamlet || address.suburb || address.state || result.name || "";
    const fullAddress = typeof result.display_name === "string" ? result.display_name.trim() : "";
    if (typeof place !== "string" || !place.trim()) throw new Error("No nearby place name was found.");
    if (!fullAddress) throw new Error("No full address was returned for this location.");
    return { place: place.trim(), fullAddress: fullAddress };
  }

  async function lookupElevation(latitude, longitude) {
    const url = new URL("https://api.open-meteo.com/v1/elevation");
    url.searchParams.set("latitude", String(latitude));
    url.searchParams.set("longitude", String(longitude));
    const controller = new AbortController();
    const timeout = window.setTimeout(function () { controller.abort(); }, 12000);
    let response;
    try {
      response = await fetch(url.href, { mode: "cors", signal: controller.signal });
    } catch (error) {
      if (error.name === "AbortError") throw new Error("Elevation lookup timed out.");
      throw new Error("Elevation lookup couldn't connect.");
    } finally {
      window.clearTimeout(timeout);
    }
    if (!response.ok) throw new Error("Elevation lookup is unavailable.");
    const result = await response.json();
    const elevation = Array.isArray(result.elevation) ? result.elevation[0] : null;
    if (!Number.isFinite(elevation)) throw new Error("No elevation result was returned.");
    return Math.round(elevation) + " m";
  }

  async function useCurrentLocation() {
    const button = document.getElementById("useCurrentLocation");
    const status = document.getElementById("travelLocationStatus");
    const coordinatesInput = document.getElementById("travelCoordinates");
    const elevationInput = document.getElementById("travelElevation");
    const placeInput = document.getElementById("travelPlace");
    const addressInput = document.getElementById("travelAddress");
    const dateInput = document.getElementById("travelStampDate");
    if (!navigator.geolocation) {
      status.textContent = "This browser doesn't support location access.";
      showToast("This browser doesn't support location access.");
      return;
    }
    button.disabled = true;
    button.classList.add("is-loading");
    button.setAttribute("aria-busy", "true");
    status.textContent = "Requesting your current location...";
    dateInput.value = localDateValue(new Date());
    try {
      const position = await new Promise(function (resolve, reject) {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: false,
          timeout: 15000,
          maximumAge: 60000
        });
      });
      const latitude = position.coords.latitude;
      const longitude = position.coords.longitude;
      coordinatesInput.value = latitude.toFixed(5) + ", " + longitude.toFixed(5);
      status.textContent = "Coordinates found. Looking up place and elevation...";
      const lookups = await Promise.allSettled([
        reverseGeocode(latitude, longitude),
        lookupElevation(latitude, longitude)
      ]);
      const warnings = [];
      if (lookups[0].status === "fulfilled") {
        placeInput.value = lookups[0].value.place;
        addressInput.value = lookups[0].value.fullAddress;
      } else warnings.push("Full address unavailable");
      if (lookups[1].status === "fulfilled") elevationInput.value = lookups[1].value;
      else warnings.push("Elevation unavailable");
      status.textContent = "Coordinates added" +
        (lookups[0].status === "fulfilled" ? " for " + lookups[0].value.place : "") +
        (lookups[0].status === "fulfilled" ? " · address from OpenStreetMap contributors" : "") +
        (lookups[1].status === "fulfilled" ? " · elevation " + lookups[1].value : "") +
        (warnings.length ? " · " + warnings.join(" and ").toLowerCase() : ".");
      if (warnings.length) showToast(warnings.join(". ") + ". Coordinates were added.");
    } catch (error) {
      status.textContent = geolocationErrorMessage(error);
      showToast(geolocationErrorMessage(error));
    } finally {
      button.disabled = false;
      button.classList.remove("is-loading");
      button.removeAttribute("aria-busy");
    }
  }

  function drawWrappedStampText(context, text, x, y, maxWidth, lineHeight, maxLines) {
    const words = String(text || "").split(/\s+/).filter(Boolean);
    const lines = [];
    let line = "";
    words.forEach(function (word) {
      const candidate = line ? line + " " + word : word;
      if (line && context.measureText(candidate).width > maxWidth) {
        lines.push(line);
        line = word;
      } else line = candidate;
    });
    if (line) lines.push(line);
    const visibleLines = lines.slice(0, maxLines);
    if (lines.length > maxLines) {
      let last = visibleLines[maxLines - 1];
      while (last && context.measureText(last + "…").width > maxWidth) last = last.slice(0, -1);
      visibleLines[maxLines - 1] = last.trimEnd() + "…";
    }
    visibleLines.forEach(function (entry, index) { context.fillText(entry, x, y + index * lineHeight, maxWidth); });
  }

  function drawStampStar(context, x, y, radius) {
    context.beginPath();
    for (let point = 0; point < 10; point += 1) {
      const angle = -Math.PI / 2 + point * Math.PI / 5;
      const distance = point % 2 ? radius * .42 : radius;
      const px = x + Math.cos(angle) * distance;
      const py = y + Math.sin(angle) * distance;
      if (!point) context.moveTo(px, py);
      else context.lineTo(px, py);
    }
    context.closePath();
    context.fill();
  }

  async function createTravelStamp() {
    const place = document.getElementById("travelPlace").value.trim();
    if (!place) {
      showToast("Add a place name for your stamp.");
      document.getElementById("travelPlace").focus();
      return;
    }
    const stamp = document.createElement("canvas");
    stamp.width = 1100;
    stamp.height = 840;
    const context = stamp.getContext("2d");
    const ink = "#b6423b";
    const address = document.getElementById("travelAddress").value.trim();
    const dateValue = document.getElementById("travelStampDate").value;
    const formattedDate = dateValue
      ? new Date(dateValue + "T00:00:00").toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })
      : new Date().toLocaleDateString();
    context.strokeStyle = ink;
    context.fillStyle = ink;
    context.lineWidth = 18;
    drawRoundedRect(context, 34, 34, 1032, 772, 44);
    context.stroke();
    context.setLineDash([8, 15]);
    context.lineWidth = 5;
    drawRoundedRect(context, 65, 65, 970, 710, 32);
    context.stroke();
    context.setLineDash([]);
    context.textAlign = "center";
    drawStampStar(context, 210, 146, 22);
    drawStampStar(context, 890, 146, 22);
    context.font = '700 28px "DM Sans", sans-serif';
    context.fillText("PASSPORT SOUVENIR", 550, 157);
    drawFittedText(context, "VISITED", 550, 267, 720, 86, '"DM Sans", sans-serif');
    drawFittedText(context, place.toUpperCase(), 550, 390, 870, 66, '"Playfair Display", serif');
    if (address) {
      context.font = '500 29px "DM Sans", sans-serif';
      drawWrappedStampText(context, address, 550, 449, 790, 36, 3);
    }
    context.beginPath();
    context.moveTo(150, 570);
    context.lineTo(950, 570);
    context.lineWidth = 4;
    context.setLineDash([6, 10]);
    context.stroke();
    context.setLineDash([]);
    context.font = '700 31px "DM Sans", sans-serif';
    context.fillText(formattedDate.toUpperCase(), 550, 632, 780);
    const coordinates = document.getElementById("travelCoordinates").value.trim();
    const elevation = document.getElementById("travelElevation").value.trim();
    context.font = '600 24px "DM Sans", sans-serif';
    if (coordinates) context.fillText("GPS  " + coordinates, 550, 686, 800);
    if (elevation) context.fillText("ALT  " + elevation, 550, 724, 800);
    context.font = '700 21px "DM Sans", sans-serif';
    context.fillText("LAGALAG NI KARL  ·  ARCHERSTUDIO", 550, 757, 850);
    await addGeneratedCanvasToPage(stamp, place + " travel stamp");
  }

  function makeItemId() {
    return crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2);
  }

  async function applyTemplate(templateName) {
    if (publishState || isAddingPage) {
      showToast("Finish the current page action before changing layouts.");
      return;
    }
    if ((items.length || backgroundImageData) &&
        !await showConfirmation("Replace this page?", "This layout will replace the text and pictures on your current page.", "Choose layout")) return;
    finishInlineTextEdit();

    let filmstripItems = [];
    if (templateName === "filmstrip") {
      const count = Math.max(1, Math.min(4, Number(document.getElementById("travelPhotoCount").value) || 1));
      filmstripItems = createFilmstripItems(count, filmstripOrientation);
    }

    backgroundColor = "#fffdf8";
    backgroundImage = null;
    backgroundImageData = "";
    backgroundAssetId = "";
    backgroundAdjustments = { brightness: 100, contrast: 100, saturation: 100, blur: 0 };
    syncBackgroundTools();
    let nextItems = [];
    if (templateName === "cover") {
      backgroundColor = "#d8edf2";
      nextItems = [makeTemplateImage(0, 0, 1, 0, true, 1)];
    } else if (templateName === "story") {
      nextItems = [
        makeTemplateText("YOUR STORY", .1, .055, 58, .8),
        makeTemplateText("Write a few lines about the place, the people, or the little things you want to remember.", .1, .12, 35, .8),
        makeTemplateText("Add another note here. You can change the words, size, and color.", .1, .27, 35, .8),
        makeTemplateImage(.03, .48, .94, 1, false, .47),
        makeTemplateImage(.06, .4, .34, 2, true, .27)
      ];
      nextItems[0].align = "center";
    } else if (templateName === "captions") {
      nextItems = [
        makeTemplateText("A DAY TO REMEMBER", .12, .04, 52, .78),
        makeTemplateImage(.12, .1, .76, 0, false, .26),
        makeTemplateText("A LITTLE MOMENT", .12, .39, 48, .78),
        makeTemplateImage(.12, .46, .76, 2, false, .26),
        makeTemplateText("Add a short note beneath your photo.", .12, .82, 38, .78)
      ];
      nextItems[0].align = "center";
      nextItems[2].align = "center";
      nextItems[4].align = "center";
    } else if (templateName === "split") {
      nextItems = [
        makeTemplateImage(.015, .015, .46, 3, true, .96),
        makeTemplateText("A PLACE I LOVE", .54, .12, 48, .4),
        makeTemplateText("Tell the story behind this picture. What did you notice first? What do you want to remember?", .54, .2, 34, .4),
        makeTemplateText("Add another memory or a few more details here.", .54, .56, 34, .4)
      ];
      nextItems[1].align = "center";
    } else if (templateName === "collage") {
      nextItems = [
        makeTemplateImage(.04, .035, .48, 0, false, .19),
        makeTemplateImage(.49, .16, .46, 1, false, .24),
        makeTemplateImage(.3, .38, .43, 2, true, .2),
        makeTemplateImage(.04, .62, .48, 3, false, .28),
        makeTemplateImage(.5, .76, .46, 0, false, .19)
      ];
    } else if (templateName === "feature") {
      nextItems = [
        makeTemplateText("A small note to set the scene for this page.", .1, .045, 36, .8),
        makeTemplateImage(.1, .19, .8, 1, false, .31),
        makeTemplateText("Add a longer story here. Give your memory room to breathe.", .1, .53, 34, .36),
        makeTemplateText("Add a second thought, detail, or favorite quote.", .53, .53, 34, .36)
      ];
    } else if (templateName === "scrapbook") {
      nextItems = [
        makeTemplateImage(.025, .02, .59, 2, true, .52),
        makeTemplateImage(.64, .02, .33, 1, false, .18),
        makeTemplateImage(.64, .25, .33, 3, false, .18),
        makeTemplateText("A note from this day.", .08, .73, 38, .82),
        makeTemplateText("Add one more little detail here.", .08, .84, 38, .82)
      ];
    } else if (templateName === "hero") {
      nextItems = [
        makeTemplateText("TRAVEL NOTES · A DAY TO REMEMBER", .08, .045, 28, .84),
        makeTemplateImage(.06, .12, .88, 0, false, .64),
        makeTemplateText("A moment worth keeping", .08, .79, 52, .84),
        makeTemplateText("Write a little note about what made this day special.", .08, .88, 30, .84)
      ];
    } else if (templateName === "triptych") {
      nextItems = [
        makeTemplateText("THREE MOMENTS", .08, .04, 46, .84),
        makeTemplateImage(.07, .16, .38, 0, false, .19),
        makeTemplateText("The first thing we saw.", .52, .18, 34, .41),
        makeTemplateImage(.55, .42, .38, 1, false, .19),
        makeTemplateText("A favorite detail from the day.", .07, .44, 34, .42),
        makeTemplateImage(.07, .68, .38, 2, false, .19),
        makeTemplateText("One last memory to take home.", .52, .7, 34, .41)
      ];
    } else if (templateName === "grid4") {
      nextItems = [
        makeTemplateText("LITTLE COLLECTIONS", .08, .04, 44, .84),
        makeTemplateImage(.07, .14, .4, 0, false, .34),
        makeTemplateImage(.53, .14, .4, 1, false, .34),
        makeTemplateImage(.07, .55, .4, 2, false, .34),
        makeTemplateImage(.53, .55, .4, 3, false, .34),
        makeTemplateText("Four snapshots from one lovely day.", .08, .92, 28, .84)
      ];
      nextItems[0].align = "center";
      nextItems[5].align = "center";
    } else if (templateName === "photoEssay") {
      nextItems = [
        makeTemplateText("A PLACE IN THE SUN", .08, .04, 44, .84),
        makeTemplateImage(.08, .13, .84, 0, false, .42),
        makeTemplateText("Tell the story behind this view. What did you notice first?", .08, .59, 34, .84),
        makeTemplateImage(.08, .75, .38, 1, false, .15),
        makeTemplateImage(.54, .75, .38, 2, false, .15),
        makeTemplateText("Add a final thought or a favorite detail.", .08, .92, 27, .84)
      ];
    } else if (templateName === "quote") {
      nextItems = [
        makeTemplateText("“Some places stay with you.”", .1, .07, 58, .8),
        makeTemplateImage(.14, .28, .72, 0, false, .48),
        makeTemplateText("A photo that brings the whole day back.", .1, .79, 32, .8),
        makeTemplateText("PLACE · DATE", .1, .9, 25, .8, "#71816f")
      ];
      nextItems[0].align = "center";
      nextItems[3].align = "center";
    } else if (templateName === "postcard") {
      nextItems = [
        makeTemplateImage(.06, .06, .88, 0, false, .57),
        makeTemplateText("GREETINGS FROM HERE", .08, .68, 46, .84),
        makeTemplateText("Write a short postcard note to remember this place.", .08, .78, 34, .84),
        makeTemplateText("YOUR JOURNEY · PLACE · DATE", .08, .92, 25, .84, "#71816f")
      ];
    } else if (templateName === "panorama") {
      nextItems = [
        makeTemplateText("THE VIEW FROM HERE", .08, .04, 44, .84),
        makeTemplateImage(.07, .14, .86, 0, false, .27),
        makeTemplateText("The first view of the day.", .07, .43, 29, .86),
        makeTemplateImage(.07, .53, .86, 1, false, .27),
        makeTemplateText("The last light before heading home.", .07, .82, 29, .86),
        makeTemplateText("PLACE · DATE", .07, .92, 24, .86, "#71816f")
      ];
    } else if (templateName === "timeline") {
      nextItems = [
        makeTemplateText("A DAY IN THREE PARTS", .08, .04, 44, .84),
        makeTemplateImage(.06, .15, .36, 0, false, .25),
        makeTemplateText("MORNING\nA fresh start and the first stop.", .49, .17, 32, .44),
        makeTemplateText("AFTERNOON\nA small adventure worth remembering.", .06, .47, 31, .44),
        makeTemplateImage(.57, .46, .37, 1, false, .25),
        makeTemplateImage(.06, .77, .36, 2, false, .18),
        makeTemplateText("EVENING\nOne last favorite moment.", .49, .79, 31, .44)
      ];
    } else if (templateName === "contactSheet") {
      nextItems = [
        makeTemplateText("SIX FRAMES FROM THE ROAD", .08, .04, 40, .84),
        makeTemplateImage(.06, .15, .27, 0, false, .31),
        makeTemplateImage(.365, .15, .27, 1, false, .31),
        makeTemplateImage(.67, .15, .27, 2, false, .31),
        makeTemplateImage(.06, .56, .27, 3, false, .31),
        makeTemplateImage(.365, .56, .27, 4, false, .31),
        makeTemplateImage(.67, .56, .27, 5, false, .31),
        makeTemplateText("A few small things that made the day.", .08, .9, 27, .84)
      ];
      nextItems[0].align = "center";
      nextItems[7].align = "center";
    } else if (templateName === "journal") {
      nextItems = [
        makeTemplateText("FIELD NOTES", .08, .04, 46, .84),
        makeTemplateImage(.07, .14, .53, 0, false, .52),
        makeTemplateImage(.64, .14, .29, 1, false, .24),
        makeTemplateImage(.64, .42, .29, 2, false, .24),
        makeTemplateText("What I want to remember about this place.", .07, .71, 36, .86),
        makeTemplateText("PLACE · DATE · A LITTLE DETAIL", .07, .91, 24, .86, "#71816f")
      ];
    } else if (templateName === "filmstrip") {
      nextItems = filmstripItems;
    } else if (templateName === "polaroid") {
      const count = Math.max(1, Math.min(4, Number(document.getElementById("travelPhotoCount").value) || 1));
      const positionsByCount = {
        1: [{ x: .12, y: .08, width: .76, height: .82 }],
        2: [{ x: .07, y: .16, width: .42, height: .66 }, { x: .51, y: .16, width: .42, height: .66 }],
        3: [{ x: .06, y: .12, width: .53, height: .7 }, { x: .62, y: .12, width: .32, height: .32 }, { x: .62, y: .5, width: .32, height: .32 }],
        4: [{ x: .06, y: .08, width: .42, height: .39 }, { x: .52, y: .08, width: .42, height: .39 }, { x: .06, y: .53, width: .42, height: .39 }, { x: .52, y: .53, width: .42, height: .39 }]
      };
      positionsByCount[count].forEach(function (position, index) {
        const polaroidGroupId = makeItemId();
        const imageItem = makeTemplateImage(
          position.x, position.y, position.width, index, index % 2 === 0, position.height
        );
        imageItem.frameStyle = "polaroid";
        imageItem.groupId = polaroidGroupId;
        imageItem.groupType = "polaroid";
        imageItem.groupIndex = index;
        nextItems.push(imageItem);
        const caption = makeTemplateText(
          "PLACE · DATE",
          position.x + position.width * .07,
          position.y + position.height * .82,
          Math.max(18, Math.round(position.height * 36)),
          position.width * .86,
          "#566253"
        );
        caption.font = "hand";
        caption.align = "center";
        caption.groupId = polaroidGroupId;
        caption.groupType = "polaroid";
        caption.groupIndex = index;
        nextItems.push(caption);
      });
    }
    items.splice(0, items.length, ...nextItems);
    selectedItemId = nextItems.length ? nextItems[0].id : null;
    document.querySelectorAll(".swatch").forEach(function (swatch) {
      swatch.classList.toggle("selected", swatch.dataset.background === backgroundColor);
    });
    document.querySelectorAll(".template-choice").forEach(function (button) {
      button.classList.toggle("selected", button.dataset.template === templateName);
    });
    if (backgroundImageData) {
      backgroundImage = new Image();
      backgroundImage.onload = function () { drawCanvas(true); };
      backgroundImage.onerror = function () { showToast("The layout background couldn't be opened."); };
      backgroundImage.src = backgroundImageData;
    }
    syncSelectionControls();
    drawCanvas(true);
    pulseCanvas();
    saveDraft();
  }

  function shadeColor(hex, amount) {
    const raw = hex.replace("#", "");
    const value = parseInt(raw, 16);
    const red = Math.max(0, Math.min(255, (value >> 16) + amount));
    const green = Math.max(0, Math.min(255, ((value >> 8) & 255) + amount));
    const blue = Math.max(0, Math.min(255, (value & 255) + amount));
    return "#" + ((red << 16) | (green << 8) | blue).toString(16).padStart(6, "0");
  }

  function setWalkthroughTarget(target) {
    if (walkthroughHighlightedTarget) walkthroughHighlightedTarget.classList.remove("walkthrough-target");
    walkthroughHighlightedTarget = target;
    if (walkthroughHighlightedTarget) walkthroughHighlightedTarget.classList.add("walkthrough-target");
  }

  function positionWalkthrough() {
    const layer = document.getElementById("walkthroughDialog");
    if (layer.hidden) return;
    const spotlight = document.getElementById("walkthroughSpotlight");
    const card = layer.querySelector(".walkthrough-shell");
    const target = walkthroughHighlightedTarget;
    if (!target || !target.getClientRects().length) {
      spotlight.hidden = true;
      card.style.left = Math.max(12, (window.innerWidth - card.offsetWidth) / 2) + "px";
      card.style.top = Math.max(12, (window.innerHeight - card.offsetHeight) / 2) + "px";
      return;
    }

    spotlight.hidden = false;
    const rect = target.getBoundingClientRect();
    const padding = 7;
    spotlight.style.left = rect.left - padding + "px";
    spotlight.style.top = rect.top - padding + "px";
    spotlight.style.width = rect.width + padding * 2 + "px";
    spotlight.style.height = rect.height + padding * 2 + "px";

    const margin = 12;
    const gap = 16;
    const cardRect = card.getBoundingClientRect();
    const cardWidth = cardRect.width;
    const cardHeight = cardRect.height;
    const right = rect.right + gap;
    const left = rect.left - cardWidth - gap;
    let cardLeft = right + cardWidth <= window.innerWidth - margin
      ? right
      : left >= margin
        ? left
        : rect.left + (rect.width - cardWidth) / 2;
    let cardTop;
    if (rect.bottom + gap + cardHeight <= window.innerHeight - margin) {
      cardTop = rect.bottom + gap;
    } else if (rect.top - gap - cardHeight >= margin) {
      cardTop = rect.top - gap - cardHeight;
    } else {
      cardTop = rect.top + rect.height / 2 < window.innerHeight / 2
        ? window.innerHeight - cardHeight - margin
        : margin;
    }
    card.style.left = Math.max(margin, Math.min(window.innerWidth - cardWidth - margin, cardLeft)) + "px";
    card.style.top = Math.max(margin, Math.min(window.innerHeight - cardHeight - margin, cardTop)) + "px";
  }

  async function renderWalkthroughStep() {
    const renderId = ++walkthroughRenderId;
    const step = walkthroughSteps[walkthroughIndex];
    document.getElementById("walkthroughArt").innerHTML = '<i class="' + step.icon + '"></i>';
    document.getElementById("walkthroughStep").textContent = (walkthroughIndex + 1) + " / " + walkthroughSteps.length;
    document.getElementById("walkthroughHeading").textContent = step.title;
    document.getElementById("walkthroughCopy").textContent = step.copy;
    document.getElementById("walkthroughPrevious").disabled = walkthroughIndex === 0;
    document.getElementById("walkthroughNext").disabled = true;
    document.getElementById("walkthroughNext").innerHTML = walkthroughIndex === walkthroughSteps.length - 1
      ? 'Let’s make a page <i class="ri-arrow-right-line"></i>'
      : 'Next <i class="ri-arrow-right-line"></i>';
    const progress = document.getElementById("walkthroughProgress");
    progress.replaceChildren();
    walkthroughSteps.forEach(function (unusedStep, index) {
      const dot = document.createElement("span");
      dot.className = index === walkthroughIndex ? "active" : "";
      dot.setAttribute("aria-hidden", "true");
      progress.appendChild(dot);
    });

    setWalkthroughTarget(null);
    if (step.view === "create") {
      switchView("create");
      if (walkthroughOriginView) createReturnView = walkthroughOriginView;
      if (step.pane) openEditorToolsPane(step.pane);
      else closeEditorToolsPanel();
    } else {
      closeEditorToolsPanel();
      switchView(step.view);
    }

    await new Promise(function (resolve) {
      window.requestAnimationFrame(function () { window.requestAnimationFrame(resolve); });
    });
    if (step.pane && window.matchMedia && window.matchMedia("(max-width: 700px)").matches) {
      await new Promise(function (resolve) { window.setTimeout(resolve, 320); });
    }
    if (renderId !== walkthroughRenderId) return;

    let target = document.querySelector(step.target);
    if ((!target || !target.getClientRects().length) && step.fallbackTarget) target = document.querySelector(step.fallbackTarget);
    if (!target || !target.getClientRects().length) {
      console.error("Walkthrough target is unavailable: " + step.target);
      showToast("This tour step could not find its highlighted control.");
      document.getElementById("walkthroughNext").disabled = false;
      positionWalkthrough();
      return;
    }
    target.scrollIntoView({ block: "center", inline: "nearest", behavior: "auto" });
    await new Promise(function (resolve) { window.requestAnimationFrame(resolve); });
    if (renderId !== walkthroughRenderId) return;
    setWalkthroughTarget(target);
    positionWalkthrough();
    document.getElementById("walkthroughNext").disabled = false;
  }

  function openWalkthrough() {
    walkthroughIndex = 0;
    const activePanel = document.querySelector("[data-view-panel].active");
    walkthroughOriginView = activePanel ? activePanel.dataset.viewPanel : "home";
    document.getElementById("walkthroughDialog").hidden = false;
    renderWalkthroughStep();
    document.getElementById("closeWalkthrough").focus();
  }

  function closeWalkthrough(restoreFocus) {
    const activePanel = document.querySelector("[data-view-panel].active");
    if (activePanel && activePanel.dataset.viewPanel === "create" && walkthroughOriginView) createReturnView = walkthroughOriginView;
    walkthroughRenderId += 1;
    setWalkthroughTarget(null);
    document.getElementById("walkthroughDialog").hidden = true;
    document.getElementById("walkthroughSpotlight").hidden = true;
    walkthroughOriginView = "";
    if (restoreFocus === false || !activePanel) return;
    const focusTarget = Array.from(document.querySelectorAll('.nav-btn[data-view="' + activePanel.dataset.viewPanel + '"]'))
      .find(function (button) { return button.getClientRects().length > 0; });
    if (focusTarget) focusTarget.focus({ preventScroll: true });
    else if (activePanel.dataset.viewPanel === "create") document.getElementById("editorAddPage").focus({ preventScroll: true });
  }

  function bindWheelToHorizontalScroll(element) {
    element.addEventListener("wheel", function (event) {
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      const maxScroll = element.scrollWidth - element.clientWidth;
      if (maxScroll <= 0) return;
      const nextScroll = Math.max(0, Math.min(maxScroll, element.scrollLeft + event.deltaY));
      if (nextScroll === element.scrollLeft) return;
      event.preventDefault();
      element.scrollLeft = nextScroll;
    }, { passive: false });
  }

  let scrollbarHideTimer = 0;
  document.addEventListener("scroll", function () {
    document.documentElement.classList.add("scrollbars-visible");
    window.clearTimeout(scrollbarHideTimer);
    scrollbarHideTimer = window.setTimeout(function () {
      document.documentElement.classList.remove("scrollbars-visible");
    }, 850);
  }, true);

  function switchView(name) {
    const panel = document.querySelector('[data-view-panel="' + name + '"]');
    if (!panel) return;
    const activePanel = document.querySelector("[data-view-panel].active");
    if (name === "create" && activePanel !== panel) {
      createReturnView = activePanel ? activePanel.dataset.viewPanel : "home";
    }
    const isCreate = name === "create";
    document.getElementById("view-create").classList.toggle("editor-fullscreen", isCreate);
    document.body.classList.toggle("editor-is-fullscreen", isCreate);
    document.querySelector(".app-main").classList.toggle("home-landing", name === "home");
    document.querySelectorAll("[data-view-panel]").forEach(function (view) { view.hidden = view !== panel; view.classList.toggle("active", view === panel); });
    document.querySelectorAll(".nav-btn[data-view]").forEach(function (button) { button.classList.toggle("active", button.dataset.view === name); });
    if (location.hash !== "#" + name) {
      const url = new URL(location.href);
      url.hash = name;
      history.replaceState(null, "", url.toString());
    }
    window.scrollTo({ top: 0, behavior: settings.reducedMotion ? "auto" : "smooth" });
    if (isCreate) window.requestAnimationFrame(function () {
      window.dispatchEvent(new Event("editor:fit"));
      syncSelectionToolbarPosition();
    });
    if (apiReady && name === "friends" && account) loadFriendsFeed();
  }

  async function loadShelf(refresh) {
    const scope = getApiCacheScope();
    const cacheId = getApiCacheId("shelf", "all", scope);
    const cached = await readApiCache(cacheId);
    const hasCachedShelf = Boolean(cached && Array.isArray(cached.myBooks) && Array.isArray(cached.publicBooks));
    if (scope !== getApiCacheScope()) return;
    if (hasCachedShelf) renderShelfData(cached);
    if (!apiReady || refresh === false) return;
    try {
      const result = await apiRequest("getShelf", { sessionToken: account ? account.sessionToken : "" });
      if (scope !== getApiCacheScope()) return;
      if (!result || !Array.isArray(result.myBooks) || !Array.isArray(result.publicBooks)) {
        throw new Error("The account service returned an invalid bookshelf.");
      }
      await writeApiCache(cacheId, result);
      renderShelfData(result);
    } catch (error) {
      if (!hasCachedShelf) throw error;
      console.warn("Could not refresh the bookshelf; showing saved books.", error);
    }
  }

  function renderShelfData(result) {
    const mineBooks = result.myBooks || [];
    const publicBooks = result.publicBooks || [];
    const serverBooks = mineBooks.map(function (book) {
      return Object.assign({}, book, { isMine: true });
    }).concat(publicBooks.map(function (book) {
      return Object.assign({}, book, { isMine: false });
    })).map(function (book) {
      return Object.assign({}, book, {
        id: book.bookId,
        author: book.ownerName || book.ownerUsername || "Lagalag ni Karl",
        color: book.color || "#789078",
        icon: "ri-book-open-line",
        pageCount: Number(book.pageCount) || 0,
        pages: [],
        serverBook: true
      });
    });
    books.splice(0, books.length, ...serverBooks);
    if (!hasManuallyChosenShelfFilter) {
      document.getElementById("bookFilter").value = mineBooks.length ? "uploaded" : "all";
    }
    renderFilteredBooks();
    document.getElementById("shelfNote").textContent = account
      ? ""
      : "Sign in to sync the books you publish.";
  }

  async function loadFriendsFeed(refresh) {
    const requestId = ++friendsFeedRequestId;
    if (!account) {
      friendsFeedBooks = [];
      friendsFeedLoading = false;
      renderFriendsFeed();
      return;
    }
    const scope = getApiCacheScope();
    const cacheId = getApiCacheId("friends-feed", "all", scope);
    const cached = await readApiCache(cacheId);
    const hasCachedFeed = Boolean(cached && Array.isArray(cached.books));
    if (requestId !== friendsFeedRequestId || scope !== getApiCacheScope()) return;
    if (hasCachedFeed) {
      friendsFeedBooks = mapFriendsFeedBooks(cached.books);
      friendsFeedLoading = false;
      renderFriendsFeed();
    }
    if (!apiReady || refresh === false) {
      status.textContent = "";
      return;
    }
    status.textContent = "Refreshing your circle…";
    if (!hasCachedFeed) {
      friendsFeedLoading = true;
      renderFriendsFeed();
    }
    try {
      const result = await apiRequest("getFriendsFeed", { sessionToken: account.sessionToken });
      if (requestId !== friendsFeedRequestId || scope !== getApiCacheScope()) return;
      if (!result || !Array.isArray(result.books)) throw new Error("The account service returned an invalid friends feed.");
      await writeApiCache(cacheId, result);
      friendsFeedBooks = mapFriendsFeedBooks(result.books);
      friendsFeedLoading = false;
      status.textContent = "";
      renderFriendsFeed();
    } catch (error) {
      if (requestId !== friendsFeedRequestId || scope !== getApiCacheScope()) return;
      friendsFeedLoading = false;
      renderFriendsFeed();
      status.textContent = hasCachedFeed
        ? "Showing saved books. Your circle couldn't be refreshed."
        : "Your circle couldn't be refreshed. Try again in a moment.";
      console.error("Could not load the friends feed.", error);
    }
  }

  function mapFriendsFeedBooks(booksToMap) {
    return booksToMap.map(function (book) {
      return Object.assign({}, book, {
        id: book.bookId,
        author: book.ownerName || book.ownerUsername,
        color: "#819b83",
        icon: "ri-book-open-line",
        pageCount: Number(book.pageCount) || 0,
        pages: [],
        serverBook: true
      });
    }).sort(function (first, second) { return getFeedTimestamp(second) - getFeedTimestamp(first); });
  }

  function renderProfile() {
    const user = account && account.user;
    const name = user && user.displayName ? user.displayName : settings.displayName.trim();
    document.getElementById("accountName").textContent = name || "Guest";
    document.getElementById("accountHint").textContent = user ? "@" + user.username : "Sign in to keep your books and alerts together";
    document.getElementById("profileShortcut").textContent = name ? Array.from(name)[0].toUpperCase() : "A";
    document.getElementById("accountAuthButton").hidden = Boolean(user);
    document.getElementById("logout").hidden = !user;
    document.querySelectorAll('input[name="privacy"]').forEach(function (input) { input.checked = input.value === settings.privacy; });
    document.getElementById("publishPrivacy").value = toApiPrivacy(settings.privacy);
    document.getElementById("soundSetting").checked = settings.sound;
    document.getElementById("motionSetting").checked = settings.reducedMotion;
    document.getElementById("bookCoversSetting").checked = settings.showBookCoversInEditor;
    document.body.classList.toggle("reduced-motion", settings.reducedMotion);
    document.getElementById("createLayout").classList.toggle("book-covers-visible", settings.showBookCoversInEditor);
    renderFriendsFeed();
  }

  function buildBookFromApiResult(bookId, shareToken, sourceBook, result) {
    if (!result || !result.book) throw new Error("The account service returned an invalid book.");
    const pageCount = Number(result.pageCount || result.book.pageCount) || (result.pages || []).length;
    const pages = new Array(pageCount);
    if (sourceBook && Array.isArray(sourceBook.pages)) {
      sourceBook.pages.forEach(function (page, index) {
        if (index < pages.length && page) pages[index] = page;
      });
    }
    (result.pages || []).forEach(function (page, index) {
      const pageIndex = Number(page.pageNumber) > 0 ? Number(page.pageNumber) - 1 : Number(result.pageOffset || 0) + index;
      if (pageIndex >= 0 && pageIndex < pages.length) pages[pageIndex] = page;
    });
    return Object.assign({}, sourceBook || {}, result.book, {
      id: bookId,
      author: result.book.ownerName || result.book.ownerUsername || "Lagalag ni Karl",
      color: sourceBook && sourceBook.color || "#819b83",
      icon: sourceBook && sourceBook.icon || "ri-book-open-line",
      pages: pages,
      pageCount: pageCount,
      shareToken: shareToken || (sourceBook && sourceBook.shareToken) || "",
      serverBook: true
    });
  }

  async function displayOpenedBook(book, focusMode, requestId, resetPage, initialPage) {
    if (!book) throw new Error("That book isn't available in this browser.");
    if (!Array.isArray(book.pages) || !book.pages.length) throw new Error("This book doesn't have any pages ready yet.");
    if (requestId !== bookOpenRequestId) return;

    if (!book.serverBook) {
      try {
        const counts = JSON.parse(localStorage.getItem("lagalag-reactions:" + book.id) || "{}");
        book.reactions = { counts: counts };
        book.myReactions = Object.keys(counts).reduce(function (result, emoji) {
          result[emoji] = Number(counts[emoji]) > 0;
          return result;
        }, {});
      } catch (error) {
        console.warn("Could not read local book reactions.", error);
      }
    }
    const previousPage = activeBook && activeBook.id === book.id ? activePage : 0;
    activeBook = book;
    activePage = Number.isInteger(initialPage) && initialPage >= 0
      ? Math.min(initialPage, book.pages.length - 1)
      : resetPage ? 0 : Math.min(previousPage, book.pages.length - 1);
    setAndroidKeepScreenOn(true);
    isTurningPage = false;
    document.getElementById("readerBookTitle").textContent = book.title;
    dialog.classList.toggle("focus-mode", Boolean(focusMode));
    syncFocusButton();
    document.getElementById("bookStage").hidden = false;
    initializePageFlip();
    if (pageFlipInstance) {
      const activityId = beginNetworkActivity("Preparing book pages…");
      try {
        await ensureFlipPageImagesLoaded(book, activePage, Math.min(book.pages.length, activePage + (pageFlipPortrait ? 1 : 2)));
      } catch (error) {
        console.warn("Some opening pages are still loading.", error);
      } finally {
        endNetworkActivity(activityId);
      }
      if (requestId !== bookOpenRequestId) return;
    }
    document.getElementById("readerLoading").hidden = true;
    renderReaderPage();
    renderReactions();
    document.getElementById("reactionBar").hidden = false;
    document.getElementById("readerFooter").hidden = false;
  }

  async function openBook(bookId, focusMode, shareToken, sourceTile, initialPage) {
    const requestId = ++bookOpenRequestId;
    let found = books.find(function (book) { return book.id === bookId; });
    const cacheScope = getApiCacheScope();
    let displayedCachedBook = false;
    const readerLoading = document.getElementById("readerLoading");
    const bookStage = document.getElementById("bookStage");
    const reactionBar = document.getElementById("reactionBar");
    const readerFooter = document.getElementById("readerFooter");
    document.getElementById("readerBookTitle").textContent = found ? found.title : "Opening your book…";
    readerLoading.hidden = false;
    bookStage.hidden = true;
    reactionBar.hidden = true;
    readerFooter.hidden = true;
    dialog.classList.remove("focus-mode");
    if (!dialog.open) dialog.showModal();
    if (sourceTile) {
      sourceTile.classList.add("is-opening");
      sourceTile.setAttribute("aria-busy", "true");
    }

    try {
      const serverBook = Boolean(found && found.serverBook) || !found;
      if (serverBook) {
        const effectiveShareToken = shareToken || (found && found.shareToken) || "";
        const requestAllPages = found && String(found.privacy || "").toUpperCase() === "PUBLIC";
        const pageLimit = requestAllPages ? 50 : 4;
        let cachedLimit = pageLimit;
        let initialCacheId = getBookCacheId(bookId, 0, cachedLimit, cacheScope);
        let cachedResult = await readApiCache(initialCacheId);
        if (!cachedResult && pageLimit === 50) {
          cachedLimit = 4;
          initialCacheId = getBookCacheId(bookId, 0, cachedLimit, cacheScope);
          cachedResult = await readApiCache(initialCacheId);
        }
        if (requestId !== bookOpenRequestId || cacheScope !== getApiCacheScope()) return;
        if (cachedResult && cachedResult.book && Array.isArray(cachedResult.pages)) {
          found = buildBookFromApiResult(bookId, effectiveShareToken, found, cachedResult);
          await displayOpenedBook(found, focusMode, requestId, true, initialPage);
          displayedCachedBook = Boolean(activeBook && activeBook.id === bookId);
        }
        if (!apiReady) {
          if (!displayedCachedBook) throw new Error("This book isn't available offline yet.");
          return;
        }

        const freshCacheId = getBookCacheId(bookId, 0, pageLimit, cacheScope);
        const result = await apiRequest("getBook", {
          bookId: bookId,
          sessionToken: account ? account.sessionToken : "",
          shareToken: effectiveShareToken,
          pageOffset: 0,
          pageLimit: pageLimit
        });
        if (requestId !== bookOpenRequestId || cacheScope !== getApiCacheScope()) return;
        if (cacheScope !== "guest" || String(result.book.privacy || "").toUpperCase() === "PUBLIC") {
          await writeApiCache(freshCacheId, result);
        }
        found = buildBookFromApiResult(bookId, effectiveShareToken, found, result);
        if (String(result.book.privacy || "").toUpperCase() === "PUBLIC" && found.pages.filter(Boolean).length < found.pageCount) {
          const offset = found.pages.filter(Boolean).length;
          const remainingLimit = Math.min(50 - offset, found.pageCount - offset);
          const remainingCacheId = getBookCacheId(bookId, offset, remainingLimit, cacheScope);
          const remaining = await apiRequest("getBook", {
            bookId: bookId,
            sessionToken: account ? account.sessionToken : "",
            shareToken: effectiveShareToken,
            pageOffset: offset,
            pageLimit: remainingLimit
          });
          if (requestId !== bookOpenRequestId || cacheScope !== getApiCacheScope()) return;
          if (cacheScope !== "guest" || String(remaining.book.privacy || "").toUpperCase() === "PUBLIC") {
            await writeApiCache(remainingCacheId, remaining);
          }
          found = buildBookFromApiResult(bookId, effectiveShareToken, found, remaining);
        }
      }
      await displayOpenedBook(found, focusMode, requestId, !displayedCachedBook, initialPage);
    } catch (error) {
      if (requestId === bookOpenRequestId) {
        if (!displayedCachedBook) {
          activeBook = null;
          dialog.close();
        }
        console.error("That book couldn't be opened.", error);
      }
    } finally {
      if (sourceTile) {
        sourceTile.classList.remove("is-opening");
        sourceTile.removeAttribute("aria-busy");
      }
    }
  }

  let flipWatchdog = 0;
  function armFlipWatchdog(on) {
    window.clearTimeout(flipWatchdog);
    if (!on) return;
    flipWatchdog = window.setTimeout(function () {
      if (!isTurningPage || !pageFlipInstance || !activeBook) return;
      activePage = pageFlipInstance.getCurrentPageIndex();
      isTurningPage = false;
      turningDirection = 0;
      initializePageFlip();
      renderReaderPage();
    }, 1800);
  }

  function centerFlipbook() {
    const flipbook = document.getElementById("flipbook");
    if (!flipbook || !pageFlipInstance) return;
    const block = flipbook.querySelector(".stf__block");
    const total = Number(activeBook && activeBook.pageCount) || (activeBook && activeBook.pages.length) || 0;
    const index = pageFlipInstance.getCurrentPageIndex();
    let shift = 0;
    if (!pageFlipPortrait && block && total > 1) {
      const quarter = block.getBoundingClientRect().width / 4;
      if (index === 0) shift = -quarter;
      else if (index >= total - 1 && total % 2 === 0) shift = quarter;
    }
    flipbook.style.transform = shift ? "translateX(" + Math.round(shift) + "px)" : "";
  }

  function destroyPageFlip() {
    window.clearTimeout(flipWatchdog);
    pendingFlipImageLoadCancels.slice().forEach(function (cancel) { cancel(); });
    pendingFlipImageLoadCancels = [];
    isTurningPage = false;
    turningDirection = 0;
    const oldBook = document.getElementById("flipbook");
    if (oldBook) oldBook.style.transform = "";
    if (pageFlipInstance) {
      try {
        pageFlipInstance.destroy();
      } catch (error) {
        showToast("The book reader needed a fresh start.");
      }
      pageFlipInstance = null;
    }
    let flipbook = document.getElementById("flipbook");
    const bookStage = document.getElementById("bookStage");
    if (!flipbook && bookStage) {
      flipbook = document.createElement("div");
      flipbook.id = "flipbook";
      flipbook.className = "flipbook";
      bookStage.insertBefore(flipbook, document.getElementById("nextPage"));
    }
    if (flipbook) {
      flipbook.replaceChildren();
      flipbook.hidden = true;
    }
    const spread = document.getElementById("bookSpread");
    if (spread) spread.hidden = false;
  }

  function initializePageFlip() {
    destroyPageFlip();
    if (!activeBook || !window.St || typeof window.St.PageFlip !== "function") return;
    const flipbook = document.getElementById("flipbook");
    const pages = activeBook.pages.filter(Boolean);
    const totalPages = Number(activeBook.pageCount) || activeBook.pages.length;
    if (!pages.length || pages.length !== totalPages) return;
    flipbook.hidden = false;
    document.getElementById("bookSpread").hidden = true;
    pages.forEach(function (page, index) {
      const article = document.createElement("article");
      article.className = "page book-page";
      if (index === 0 || index === pages.length - 1) {
        article.classList.add("cover");
        article.dataset.density = "hard";
      }
      const prefix = "flipPage" + index;
      const kicker = document.createElement("span");
      kicker.className = "page-kicker";
      kicker.id = prefix + "PageKicker";
      const heading = document.createElement("h2");
      heading.id = prefix + "PageHeading";
      const copy = document.createElement("p");
      copy.id = prefix + "PageCopy";
      const image = document.createElement("img");
      image.className = "reader-page-image";
      image.id = prefix + "PageImage";
      image.alt = "";
      image.hidden = true;
      image.loading = "lazy";
      image.decoding = "async";
      const number = document.createElement("span");
      number.className = "page-number";
      number.id = prefix + "PageNumber";
      article.append(kicker, heading, copy, image, number);
      flipbook.appendChild(article);
      renderPageContent(page, index, article, prefix);
    });
    try {
      const mobile = window.matchMedia && window.matchMedia("(max-width: 700px)").matches;
      pageFlipPortrait = Boolean(mobile);
      pageFlipInstance = new window.St.PageFlip(flipbook, {
        width: mobile ? 320 : 460,
        height: mobile ? 452 : 650,
        size: "stretch",
        minWidth: 260,
        maxWidth: 520,
        minHeight: 367,
        maxHeight: 735,
        maxShadowOpacity: 0.45,
        flippingTime: 520,
        swipeDistance: 24,
        showCover: true,
        mobileScrollSupport: false,
        usePortrait: mobile,
        drawShadow: true,
        startPage: Math.max(0, Math.min(activePage, pages.length - 1))
      });
      pageFlipInstance.loadFromHTML(Array.from(flipbook.querySelectorAll(".page")));
      pageFlipInstance.on("flip", function (event) {
        armFlipWatchdog(false);
        activePage = Number.isFinite(event.data) ? event.data : pageFlipInstance.getCurrentPageIndex();
        isTurningPage = false;
        turningDirection = 0;
        playPageTurn();
        renderReaderPage();
      });
      pageFlipInstance.on("changeState", function (event) {
        isTurningPage = event.data === "flipping";
        armFlipWatchdog(isTurningPage);
        if (event.data === "read") { turningDirection = 0; centerFlipbook(); }
        renderReaderPage();
      });
      window.requestAnimationFrame(centerFlipbook);
    } catch (error) {
      destroyPageFlip();
      showToast("The page-turning effect couldn't start. You can still read with the simple page view.");
    }
  }

  function renderPageContent(page, pageIndex, article, prefix) {
    const image = document.getElementById(prefix + "PageImage");
    const kicker = document.getElementById(prefix + "PageKicker");
    const heading = document.getElementById(prefix + "PageHeading");
    const copy = document.getElementById(prefix + "PageCopy");
    const number = document.getElementById(prefix + "PageNumber");
    article.hidden = !page;
    if (!page) {
      image.hidden = true;
      image.removeAttribute("src");
      kicker.hidden = true;
      heading.hidden = true;
      copy.hidden = true;
      number.textContent = "";
      return;
    }
    number.textContent = String(pageIndex + 1).padStart(2, "0");
    if (Array.isArray(page)) {
      image.hidden = true;
      image.removeAttribute("src");
      image.classList.remove("is-loading");
      kicker.hidden = false;
      heading.hidden = false;
      copy.hidden = false;
      kicker.textContent = page[0];
      heading.textContent = page[1];
      copy.textContent = page[2];
    } else {
      article.classList.add("is-image-page");
      kicker.hidden = true;
      heading.hidden = true;
      const imageSource = page.imageUrl || page.dataUrl || page.imageData;
      if (!imageSource) {
        image.hidden = true;
        copy.hidden = false;
        copy.textContent = "This page picture isn't available right now.";
        return;
      }
      copy.hidden = true;
      image.classList.remove("loaded");
      image.classList.add("is-loading");
      image.onload = function () {
        image.classList.remove("is-loading");
        image.classList.add("loaded");
      };
      image.onerror = function () {
        image.classList.remove("is-loading");
        image.classList.remove("loaded");
        image.hidden = true;
        copy.hidden = false;
        copy.textContent = "This page picture couldn't be loaded.";
        showToast("A page picture couldn't be loaded. Check your connection and try again.");
      };
      image.src = imageSource;
      image.alt = activeBook.title + " · page " + (pageIndex + 1);
      image.hidden = false;
    }
  }

  function renderReaderPage() {
    if (!activeBook) return;
    const previousButton = document.getElementById("previousPage");
    const nextButton = document.getElementById("nextPage");
    const readerNextButton = document.getElementById("readerNext");
    const previousBusy = isTurningPage && turningDirection <= 0;
    const nextBusy = isTurningPage && turningDirection >= 0;
    previousButton.classList.toggle("is-loading", previousBusy);
    previousButton.setAttribute("aria-busy", String(previousBusy));
    nextButton.classList.toggle("is-loading", nextBusy);
    nextButton.setAttribute("aria-busy", String(nextBusy));
    readerNextButton.classList.toggle("is-loading", isTurningPage);
    readerNextButton.setAttribute("aria-busy", String(isTurningPage));
    if (pageFlipInstance) {
      activePage = pageFlipInstance.getCurrentPageIndex();
      if (!isTurningPage) centerFlipbook();
      const totalPages = Number(activeBook.pageCount) || activeBook.pages.length;
      const visiblePages = activePage === 0 || pageFlipPortrait ? 1 : 2;
      const pageEnd = Math.min(activePage + visiblePages, totalPages);
      const progress = Math.round(pageEnd / totalPages * 100);
      document.getElementById("pageCounter").textContent = (activePage + 1) +
        (pageEnd > activePage + 1 ? "–" + pageEnd : "") + " / " + totalPages;
      document.getElementById("readerProgress").style.width = progress + "%";
      document.querySelector(".reader-progress").setAttribute("aria-valuenow", String(progress));
      document.getElementById("previousPage").disabled = activePage <= 0 || isTurningPage;
      document.getElementById("nextPage").disabled = activePage >= totalPages - 1 || isTurningPage;
      document.getElementById("readerNext").disabled = isTurningPage;
      document.getElementById("readerNext").innerHTML = activePage >= totalPages - 1
        ? "Back to shelf <i class=\"ri-check-line\"></i>"
        : "Turn pages <i class=\"ri-arrow-right-line\"></i>";
      return;
    }
    const leftPage = activeBook.pages[activePage];
    const rightPage = activeBook.pages[activePage + 1];
    const totalPages = Number(activeBook.pageCount) || activeBook.pages.length;
    const spread = document.getElementById("bookSpread");
    const leftArticle = document.getElementById("leftPage");
    const rightArticle = document.getElementById("rightPage");
    spread.classList.toggle("single-page", !rightPage);
    renderPageContent(leftPage, activePage, leftArticle, "left");
    renderPageContent(rightPage, activePage + 1, rightArticle, "right");

    const pageEnd = Math.min(activePage + 2, totalPages);
    const progress = Math.round(pageEnd / totalPages * 100);
    document.getElementById("pageCounter").textContent = (activePage + 1) +
      (pageEnd > activePage + 1 ? "–" + pageEnd : "") + " / " + totalPages;
    document.getElementById("readerProgress").style.width = progress + "%";
    document.querySelector(".reader-progress").setAttribute("aria-valuenow", String(progress));
    document.getElementById("previousPage").disabled = activePage === 0 || isTurningPage;
    document.getElementById("nextPage").disabled = pageEnd >= totalPages || isTurningPage;
    document.getElementById("readerNext").disabled = isTurningPage;
    document.getElementById("readerNext").innerHTML = pageEnd >= totalPages
      ? "Back to shelf <i class=\"ri-check-line\"></i>"
      : "Turn pages <i class=\"ri-arrow-right-line\"></i>";
  }

  function syncFocusButton() {
    const focus = document.getElementById("bookDialog").classList.contains("focus-mode");
    const button = document.getElementById("focusBook");
    button.innerHTML = focus ? '<i class="ri-fullscreen-exit-line"></i>' : '<i class="ri-fullscreen-line"></i>';
    button.setAttribute("aria-label", focus ? "Exit focus mode" : "Open focus mode");
    button.title = focus ? "Exit focus mode" : "Open focus mode";
  }

  function getBookFullscreenElement() {
    return document.fullscreenElement || document.webkitFullscreenElement || null;
  }

  async function enterBookFullscreen() {
    const root = document.documentElement;
    const request = root.requestFullscreen || root.webkitRequestFullscreen;
    if (!request) return false;
    await request.call(root);
    return true;
  }

  async function exitBookFullscreen() {
    if (getBookFullscreenElement() !== document.documentElement) return false;
    const exit = document.exitFullscreen || document.webkitExitFullscreen;
    if (!exit) return false;
    await exit.call(document);
    return true;
  }

  async function toggleBookFocus() {
    const button = document.getElementById("focusBook");
    button.disabled = true;
    button.classList.add("is-loading");
    button.setAttribute("aria-busy", "true");
    const focus = !dialog.classList.contains("focus-mode");
    try {
      dialog.classList.toggle("focus-mode", focus);
      syncFocusButton();
      if (focus) {
        try {
          if (!await enterBookFullscreen()) {
            showToast("Focus mode is on. Full screen isn't available in this browser.");
          }
        } catch (error) {
          showToast("Focus mode is on, but your browser couldn't open full screen.");
        }
        return;
      }
      try {
        await exitBookFullscreen();
      } catch (error) {
        showToast("Focus mode is off, but full screen couldn't close. Press Esc to leave it.");
      }
    } finally {
      button.disabled = false;
      button.classList.remove("is-loading");
      button.removeAttribute("aria-busy");
    }
  }

  function refreshReaderAfterFullscreenChange() {
    if (dialog.classList.contains("focus-mode") && !getBookFullscreenElement()) {
      dialog.classList.remove("focus-mode");
    }
    syncFocusButton();
    if (!dialog.open || !activeBook || !window.St || typeof window.St.PageFlip !== "function") return;
    if (pageFlipInstance) activePage = pageFlipInstance.getCurrentPageIndex();
    window.requestAnimationFrame(function () {
      if (!dialog.open || !activeBook) return;
      initializePageFlip();
      renderReaderPage();
    });
  }

  function renderReactions() {
    const counts = activeBook && activeBook.reactions && activeBook.reactions.counts || {};
    document.querySelectorAll("#reactionBar button").forEach(function (button) {
      button.querySelector("span").textContent = String(counts[button.dataset.emoji] || 0);
      button.classList.toggle("active", Boolean(activeBook.myReactions && activeBook.myReactions[button.dataset.emoji]));
    });
  }

  async function toggleReaction(emoji, button) {
    if (!activeBook) return;
    button.disabled = true;
    button.classList.add("is-loading");
    button.setAttribute("aria-busy", "true");
    try {
      if (activeBook.serverBook && apiReady) {
        const result = await apiRequest("reactBook", {
          bookId: activeBook.bookId || activeBook.id,
          emoji: emoji,
          sessionToken: account ? account.sessionToken : "",
          visitorId: getVisitorId(),
          shareToken: new URLSearchParams(location.search).get("token") || ""
        });
        activeBook.reactions = result.reactions;
        activeBook.myReactions = activeBook.myReactions || {};
        activeBook.myReactions[emoji] = !result.toggledOff;
      } else {
        const key = "lagalag-reactions:" + activeBook.id;
        const current = JSON.parse(localStorage.getItem(key) || "{}");
        current[emoji] = current[emoji] ? 0 : 1;
        localStorage.setItem(key, JSON.stringify(current));
        activeBook.reactions = { counts: current };
        activeBook.myReactions = activeBook.myReactions || {};
        activeBook.myReactions[emoji] = Boolean(current[emoji]);
      }
      renderReactions();
      syncFeedReactions(activeBook);
      if (apiReady && account) loadNotifications();
    } catch (error) {
      console.error("Could not save the reaction.", error);
    } finally {
      button.disabled = false;
      button.classList.remove("is-loading");
      button.removeAttribute("aria-busy");
    }
  }

  function getVisitorId() {
    let id = localStorage.getItem(VISITOR_KEY);
    if (!id) {
      id = crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2);
      localStorage.setItem(VISITOR_KEY, id);
    }
    return id;
  }

  function playPageTurn() {
    if (!settings.sound) return;
    if (customPageTurnAudio) {
      const customSound = customPageTurnAudio.cloneNode();
      customSound.volume = .75;
      const playback = customSound.play();
      if (playback && typeof playback.catch === "function") {
        playback.catch(function (error) {
          console.warn("The custom page-turn sound could not be played.", error);
          customPageTurnAudio = null;
          playBuiltInPageTurn();
        });
      }
      return;
    }
    playBuiltInPageTurn();
  }

  function playBuiltInPageTurn() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    try {
      audioContext = audioContext || new Audio();
      if (audioContext.state === "suspended") audioContext.resume();
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      const now = audioContext.currentTime;
      oscillator.type = "triangle";
      oscillator.frequency.setValueAtTime(540, now);
      oscillator.frequency.exponentialRampToValueAtTime(260, now + 0.11);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.055, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      oscillator.start(now);
      oscillator.stop(now + 0.15);
    } catch (error) {
      console.warn("The page-turn sound could not be played.", error);
    }
  }

  async function loadCustomPageTurnSound() {
    if (!photoStorageAvailable) return;
    const data = await readPhotoData(CUSTOM_PAGE_TURN_SOUND_ID);
    if (!data) return;
    customPageTurnAudio = new Audio(data);
    customPageTurnAudio.preload = "auto";
    document.getElementById("pageFlipSoundStatus").textContent = "Your custom MP3 is ready on this device.";
    document.getElementById("removePageFlipSound").hidden = false;
  }

  function readFileAsDataUrl(file, mimeType) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function () {
        if (typeof reader.result !== "string") reject(new Error("The MP3 file couldn't be read."));
        else resolve(reader.result);
      };
      reader.onerror = function () { reject(reader.error || new Error("The MP3 file couldn't be read.")); };
      reader.readAsDataURL(new Blob([file], { type: mimeType }));
    });
  }

  function validatePageTurnAudio(data) {
    return new Promise(function (resolve, reject) {
      const audio = new Audio();
      const timeout = window.setTimeout(function () {
        finish(new Error("The MP3 file took too long to decode."));
      }, 10000);
      function finish(error) {
        window.clearTimeout(timeout);
        audio.onloadedmetadata = null;
        audio.onerror = null;
        audio.removeAttribute("src");
        audio.load();
        if (error) reject(error);
        else resolve();
      }
      audio.onloadedmetadata = function () {
        if (!Number.isFinite(audio.duration) || audio.duration <= 0) {
          finish(new Error("Choose a playable MP3 file."));
          return;
        }
        finish();
      };
      audio.onerror = function () { finish(new Error("Choose a playable MP3 file.")); };
      audio.src = data;
    });
  }

  async function saveCustomPageTurnSound(file) {
    const label = document.getElementById("pageFlipSoundUploadLabel");
    const status = document.getElementById("pageFlipSoundStatus");
    if (!file) return;
    if (file.size > MAX_PAGE_TURN_SOUND_BYTES) {
      showToast("Choose an MP3 smaller than 5 MB.");
      return;
    }
    if (file.type !== "audio/mpeg" && !/\.mp3$/i.test(file.name)) {
      showToast("Choose an MP3 audio file.");
      return;
    }
    label.classList.add("is-loading");
    label.setAttribute("aria-busy", "true");
    try {
      await galleryReady;
      if (!photoStorageAvailable) throw new Error("Custom sounds need browser storage, which isn't available.");
      const data = await readFileAsDataUrl(file, "audio/mpeg");
      await validatePageTurnAudio(data);
      await storePhotoRecords([{ id: CUSTOM_PAGE_TURN_SOUND_ID, data: data }]);
      customPageTurnAudio = new Audio(data);
      customPageTurnAudio.preload = "auto";
      status.textContent = file.name + " is ready on this device.";
      document.getElementById("removePageFlipSound").hidden = false;
      showToast("Custom page-turn MP3 saved on this device.");
    } catch (error) {
      console.error("Could not save the custom page-turn sound.", error);
      showToast(error.message || "The custom page-turn sound couldn't be saved.");
    } finally {
      label.classList.remove("is-loading");
      label.removeAttribute("aria-busy");
    }
  }

  async function ensureBookPages(book, start, end) {
    if (!book.serverBook) return;
    let needsPages = false;
    for (let pageIndex = start; pageIndex < end; pageIndex += 1) {
      if (!book.pages[pageIndex]) {
        needsPages = true;
        break;
      }
    }
    if (!needsPages) return;

    const scope = getApiCacheScope();
    const pageLimit = end - start;
    const cacheId = getBookCacheId(book.bookId || book.id, start, pageLimit, scope);
    const cached = await readApiCache(cacheId);
    function mergePages(result) {
      (result.pages || []).forEach(function (page, index) {
        const pageIndex = Number(page.pageNumber) > 0 ? Number(page.pageNumber) - 1 : start + index;
        if (pageIndex >= start && pageIndex < end) book.pages[pageIndex] = page;
      });
    }
    if (cached && Array.isArray(cached.pages)) mergePages(cached);
    const hasCachedPages = Array.from({ length: pageLimit }, function (_, index) {
      return Boolean(book.pages[start + index]);
    }).every(Boolean);
    if (!apiReady) {
      if (hasCachedPages) return;
      throw new Error("Those pages aren't available offline yet.");
    }
    let result;
    try {
      result = await apiRequest("getBook", {
        bookId: book.bookId || book.id,
        sessionToken: account ? account.sessionToken : "",
        shareToken: book.shareToken || "",
        pageOffset: start,
        pageLimit: pageLimit
      });
      if (scope !== getApiCacheScope()) throw new Error("Your account changed while the book was loading.");
      if (scope !== "guest" || String(result.book && result.book.privacy || "").toUpperCase() === "PUBLIC") {
        await writeApiCache(cacheId, result);
      }
      mergePages(result);
    } catch (error) {
      if (hasCachedPages && scope === getApiCacheScope()) {
        console.warn("Could not refresh saved book pages; showing the cached pages.", error);
        return;
      }
      throw error;
    }
    for (let pageIndex = start; pageIndex < end; pageIndex += 1) {
      if (!book.pages[pageIndex]) throw new Error("Those pages aren't available yet. Please try again.");
    }
  }

  async function ensureFlipPageImagesLoaded(book, start, end) {
    const imageLoads = [];
    for (let pageIndex = start; pageIndex < end; pageIndex += 1) {
      const page = book.pages[pageIndex];
      if (!page || Array.isArray(page)) continue;
      const image = document.getElementById("flipPage" + pageIndex + "PageImage");
      if (!image || image.hidden || image.complete) continue;
      image.loading = "eager";
      if (image.complete) continue;
      imageLoads.push(new Promise(function (resolve, reject) {
        let settled = false;
        let timeout = 0;
        function cleanup() {
          window.clearTimeout(timeout);
          image.removeEventListener("load", finish);
          image.removeEventListener("error", finish);
          const cancelIndex = pendingFlipImageLoadCancels.indexOf(cancel);
          if (cancelIndex >= 0) pendingFlipImageLoadCancels.splice(cancelIndex, 1);
        }
        function finish() {
          if (settled) return;
          settled = true;
          cleanup();
          resolve();
        }
        function fail() {
          if (settled) return;
          settled = true;
          cleanup();
          reject(new Error("Page " + (pageIndex + 1) + " is still loading. Please try again."));
        }
        function cancel() { finish(); }
        timeout = window.setTimeout(fail, 15000);
        image.addEventListener("load", finish, { once: true });
        image.addEventListener("error", finish, { once: true });
        pendingFlipImageLoadCancels.push(cancel);
      }));
    }
    await Promise.all(imageLoads);
  }

  async function turnPage(direction) {
    if (!activeBook || isTurningPage) return;
    const totalPages = Number(activeBook.pageCount) || activeBook.pages.length;
    if (pageFlipInstance) {
      const book = activeBook;
      const flip = pageFlipInstance;
      const current = flip.getCurrentPageIndex();
      if ((direction > 0 && current >= totalPages - 1) || (direction < 0 && current <= 0)) return;
      const pageStep = pageFlipPortrait ? 1 : 2;
      const requestedDestination = direction > 0 && current === 0 ? 1 : current + direction * pageStep;
      const destination = Math.max(0, Math.min(totalPages - 1, requestedDestination));
      const visiblePageCount = pageFlipPortrait ? 1 : 2;
      const activityId = beginNetworkActivity("Preparing the next page…");
      isTurningPage = true;
      turningDirection = direction;
      renderReaderPage();
      try {
        await ensureFlipPageImagesLoaded(book, Math.max(0, destination), Math.min(totalPages, destination + visiblePageCount));
        if (activeBook !== book || pageFlipInstance !== flip || !dialog.open) return;
        if (direction > 0) flip.flipNext();
        else flip.flipPrev();
      } catch (error) {
        isTurningPage = false;
        turningDirection = 0;
        renderReaderPage();
        showToast(error.message || "That page couldn't turn. Please try again.");
      } finally {
        endNetworkActivity(activityId);
      }
      return;
    }
    const destination = activePage + direction * 2;
    if (destination < 0 || destination >= totalPages) return;
    isTurningPage = true;
    turningDirection = direction;
    renderReaderPage();
    try {
      await ensureBookPages(activeBook, destination, Math.min(destination + 2, totalPages));
    } catch (error) {
      showToast(error.message || "Those pages couldn't be loaded. Please try again.");
      isTurningPage = false;
      turningDirection = 0;
      renderReaderPage();
      return;
    }
    triggerAndroidHaptic(16);
    isTurningPage = false;
    turningDirection = 0;
    const spread = document.getElementById("bookSpread");
    const page = document.getElementById(direction > 0 ? "rightPage" : "leftPage");
    isTurningPage = true;
    turningDirection = direction;
    spread.classList.add(direction > 0 ? "turning-next" : "turning-previous");
    page.classList.add("page-turning");
    renderReaderPage();
    playPageTurn();
    window.setTimeout(function () {
      activePage = destination;
      page.classList.remove("page-turning");
      spread.classList.remove("turning-next", "turning-previous");
      isTurningPage = false;
      turningDirection = 0;
      renderReaderPage();
    }, settings.reducedMotion ? 0 : 760);
  }

  function shareBook() {
    return shareBookLink(activeBook, document.getElementById("shareBook"));
  }

  async function shareBookLink(book, button) {
    if (!book || button.disabled) return;
    const url = new URL(location.href);
    url.hash = "";
    url.searchParams.delete("token");
    url.searchParams.set("book", book.id);
    url.searchParams.set("focus", "1");
    if (book.shareToken) url.searchParams.set("token", book.shareToken);
    button.disabled = true;
    button.classList.add("is-loading");
    button.setAttribute("aria-busy", "true");
    try {
      const nativeShare = callAndroidBridge("AndroidIntent", "shareText", [
        book.title + " · Lagalag ni Karl",
        "A little book from Lagalag ni Karl",
        url.toString()
      ]);
      if (nativeShare.available) {
        return;
      } else if (navigator.share) {
        await navigator.share({ title: book.title + " · Lagalag ni Karl", text: "A little book from Lagalag ni Karl", url: url.toString() });
      } else {
        await copyTextToClipboard(url.toString());
        showToast("Book link copied.");
      }
    } catch (error) {
      if (error && error.name === "AbortError") return;
      console.error("Could not share the book link.", error);
      document.getElementById("shareLinkInput").value = url.toString();
      document.getElementById("shareLinkDialog").showModal();
      showToast("Sharing didn't open. You can copy the link here instead.");
    } finally {
      button.disabled = false;
      button.classList.remove("is-loading");
      button.setAttribute("aria-busy", "false");
    }
  }

  function getSelectedItem() {
    return items.find(function (item) { return item.id === selectedItemId; }) || null;
  }

  function getGroupItems(item) {
    return item && item.groupId
      ? items.filter(function (candidate) { return candidate.groupId === item.groupId; })
      : item ? [item] : [];
  }

  function getItemsBounds(groupItems) {
    return groupItems.reduce(function (bounds, item) {
      const current = getItemBounds(item);
      if (!bounds) return { x: current.x, y: current.y, width: current.width, height: current.height };
      const right = Math.max(bounds.x + bounds.width, current.x + current.width);
      const bottom = Math.max(bounds.y + bounds.height, current.y + current.height);
      bounds.x = Math.min(bounds.x, current.x);
      bounds.y = Math.min(bounds.y, current.y);
      bounds.width = right - bounds.x;
      bounds.height = bottom - bounds.y;
      return bounds;
    }, null);
  }

  function duplicateCanvasItem(item) {
    const sourceItems = getGroupItems(item);
    const deltaX = .025;
    const deltaY = .025;
    const nextGroupId = item.groupId ? makeItemId() : "";
    const copies = sourceItems.map(function (source) {
      const copy = Object.assign({}, source, {
        id: makeItemId(),
        x: source.x + deltaX,
        y: source.y + deltaY,
        image: source.image,
        locked: false
      });
      if (nextGroupId) {
        copy.groupId = nextGroupId;
        if (Number.isFinite(copy.groupX)) copy.groupX += deltaX;
        if (Number.isFinite(copy.groupY)) copy.groupY += deltaY;
      }
      return copy;
    });
    const insertionIndex = Math.max.apply(null, sourceItems.map(function (source) { return items.indexOf(source); })) + 1;
    items.splice.apply(items, [insertionIndex, 0].concat(copies));
    selectedItemId = copies[0].id;
    syncSelectionControls();
    drawCanvas(true);
    pulseCanvas();
    saveDraft();
  }

  function createEditorHistorySnapshot() {
    return {
      backgroundColor: backgroundColor,
      backgroundImageData: backgroundImageData,
      backgroundAssetId: backgroundAssetId,
      backgroundAdjustments: Object.assign({}, backgroundAdjustments),
      showGrid: document.getElementById("showGrid").checked,
      snapToGrid: document.getElementById("snapToGrid").checked,
      title: document.getElementById("bookTitle").value,
      category: document.getElementById("bookCategory").value,
      privacy: document.getElementById("publishPrivacy").value,
      markerCount: markerCount,
      items: items.map(function (item) {
        const copy = Object.assign({}, item);
        delete copy.image;
        if (item.adjustments) copy.adjustments = Object.assign({}, item.adjustments);
        return copy;
      })
    };
  }

  function editorHistorySnapshotsEqual(left, right) {
    const scalarKeys = ["backgroundColor", "backgroundImageData", "backgroundAssetId", "showGrid",
      "snapToGrid", "title", "category", "privacy", "markerCount"];
    if (scalarKeys.some(function (key) { return left[key] !== right[key]; })) return false;
    const leftAdjustments = left.backgroundAdjustments || {};
    const rightAdjustments = right.backgroundAdjustments || {};
    if (["brightness", "contrast", "saturation", "blur"].some(function (key) {
      return leftAdjustments[key] !== rightAdjustments[key];
    })) return false;
    if (left.items.length !== right.items.length) return false;
    return left.items.every(function (leftItem, index) {
      const rightItem = right.items[index];
      const leftKeys = Object.keys(leftItem);
      const rightKeys = Object.keys(rightItem);
      if (leftKeys.length !== rightKeys.length) return false;
      return leftKeys.every(function (key) {
        if (!Object.prototype.hasOwnProperty.call(rightItem, key)) return false;
        if (key === "adjustments") {
          const a = leftItem.adjustments || {};
          const b = rightItem.adjustments || {};
          return ["brightness", "contrast", "saturation", "blur"].every(function (adjustment) {
            return a[adjustment] === b[adjustment];
          });
        }
        return leftItem[key] === rightItem[key];
      });
    });
  }

  function updateEditorHistoryButtons() {
    document.getElementById("undoEditor").disabled = undoHistory.length === 0;
    document.getElementById("redoEditor").disabled = redoHistory.length === 0;
  }

  function recordEditorHistory() {
    if (restoringHistory) return;
    const current = createEditorHistorySnapshot();
    if (!historySnapshot) {
      historySnapshot = current;
      updateEditorHistoryButtons();
      return;
    }
    if (editorHistorySnapshotsEqual(historySnapshot, current)) return;
    undoHistory.push(historySnapshot);
    if (undoHistory.length > MAX_HISTORY_ENTRIES) undoHistory.shift();
    historySnapshot = current;
    redoHistory = [];
    updateEditorHistoryButtons();
  }

  function scheduleEditorHistory() {
    if (restoringHistory) return;
    window.clearTimeout(historyTimer);
    historyTimer = window.setTimeout(recordEditorHistory, 300);
  }

  function flushEditorHistory() {
    window.clearTimeout(historyTimer);
    recordEditorHistory();
  }

  function resetEditorHistory() {
    window.clearTimeout(historyTimer);
    undoHistory = [];
    redoHistory = [];
    historySnapshot = createEditorHistorySnapshot();
    updateEditorHistoryButtons();
  }

  function applyEditorHistorySnapshot(snapshot) {
    const previousSelection = selectedItemId;
    restoringHistory = true;
    backgroundColor = snapshot.backgroundColor;
    backgroundImageData = snapshot.backgroundImageData;
    backgroundAssetId = snapshot.backgroundAssetId;
    backgroundAdjustments = Object.assign({}, snapshot.backgroundAdjustments);
    backgroundImage = null;
    if (backgroundImageData) {
      backgroundImage = new Image();
      backgroundImage.onload = function () { drawCanvas(true); };
      backgroundImage.onerror = function () { showToast("The restored background couldn't be opened."); };
      backgroundImage.src = backgroundImageData;
    }
    document.getElementById("showGrid").checked = snapshot.showGrid;
    document.getElementById("snapToGrid").checked = snapshot.snapToGrid;
    document.getElementById("bookTitle").value = snapshot.title;
    document.getElementById("bookCategory").value = snapshot.category;
    document.getElementById("publishPrivacy").value = snapshot.privacy;
    markerCount = snapshot.markerCount;
    items.splice.apply(items, [0, items.length].concat(snapshot.items.map(function (savedItem) {
      const item = Object.assign({}, savedItem);
      if (item.type === "image" && item.imageData) {
        item.image = new Image();
        item.image.onload = function () { drawCanvas(true); };
        item.image.onerror = function () { showToast("A restored picture couldn't be opened."); };
        item.image.src = item.imageData;
      }
      return item;
    })));
    selectedItemId = snapshot.items.some(function (item) { return item.id === previousSelection; })
      ? previousSelection
      : snapshot.items.length ? snapshot.items[0].id : null;
    syncSelectionControls();
    syncBackgroundTools();
    drawCanvas(true);
    restoringHistory = false;
    historySnapshot = createEditorHistorySnapshot();
    updateEditorHistoryButtons();
    saveDraft();
  }

  function undoEditorChange() {
    flushEditorHistory();
    if (!undoHistory.length) return;
    redoHistory.push(createEditorHistorySnapshot());
    applyEditorHistorySnapshot(undoHistory.pop());
  }

  function redoEditorChange() {
    flushEditorHistory();
    if (!redoHistory.length) return;
    undoHistory.push(createEditorHistorySnapshot());
    applyEditorHistorySnapshot(redoHistory.pop());
  }

  function nudgeSelectedItem(deltaX, deltaY) {
    const selected = getSelectedItem();
    if (!selected || selected.locked) return;
    const groupItems = getGroupItems(selected);
    const bounds = getItemsBounds(groupItems);
    const nextX = bounds.x + deltaX;
    const nextY = bounds.y + deltaY;
    groupItems.forEach(function (item) {
      item.x += (nextX - bounds.x) / A4_WIDTH;
      item.y += (nextY - bounds.y) / A4_HEIGHT;
    });
    if (selected.groupType === "filmstrip" && Number.isFinite(selected.groupX) && Number.isFinite(selected.groupY)) {
      groupItems.forEach(function (item) {
        item.groupX += deltaX / A4_WIDTH;
        item.groupY += deltaY / A4_HEIGHT;
      });
    }
    drawCanvas(true);
    saveDraft();
  }

  function handleEditorShortcut(event) {
    if (event.isComposing || document.getElementById("view-create").hidden) return;
    const target = event.target;
    if (target && (target.isContentEditable ||
        typeof target.closest === "function" && target.closest("input,textarea,select,[contenteditable=true],dialog[open]"))) return;
    const key = event.key.toLowerCase();
    const modifier = event.ctrlKey || event.metaKey;
    if (modifier && key === "z") {
      event.preventDefault();
      if (event.shiftKey) redoEditorChange();
      else undoEditorChange();
      return;
    }
    if (modifier && key === "y") {
      event.preventDefault();
      redoEditorChange();
      return;
    }
    if (modifier && key === "d") {
      const selected = getSelectedItem();
      if (!selected) return;
      event.preventDefault();
      duplicateCanvasItem(selected);
      return;
    }
    if (key === "delete" || key === "backspace") {
      const selected = getSelectedItem();
      if (!selected || selected.locked) return;
      event.preventDefault();
      removeCanvasItem(selected.id);
      return;
    }
    const nudges = {
      arrowleft: [-1, 0],
      arrowright: [1, 0],
      arrowup: [0, -1],
      arrowdown: [0, 1]
    };
    if (nudges[key] && getSelectedItem()) {
      event.preventDefault();
      const multiplier = event.shiftKey ? 10 : 1;
      nudgeSelectedItem(nudges[key][0] * multiplier, nudges[key][1] * multiplier);
    }
  }

  async function persistDraftRevision(revision) {
    try {
      await galleryReady;
      if (!photoStorageAvailable) throw new Error("Picture storage isn't available.");
      const mediaRecords = [];
      let nextBackgroundAssetId = backgroundAssetId;
      if (backgroundImageData) {
        nextBackgroundAssetId = nextBackgroundAssetId || "background:page";
        mediaRecords.push({ id: nextBackgroundAssetId, data: backgroundImageData });
      }
      const savedItems = items.map(function (item) {
        const savedItem = {
          id: item.id,
          type: item.type,
          text: item.text,
          color: item.color,
          font: item.font,
          align: item.align,
          size: item.size,
          x: item.x,
          y: item.y,
          width: item.width,
          height: item.height,
          initialWidth: item.initialWidth,
          initialHeight: item.initialHeight,
          filter: item.filter,
          adjustments: item.adjustments,
          markerNumber: item.markerNumber,
          frameStyle: item.frameStyle || "",
          groupId: item.groupId || "",
          groupType: item.groupType || "",
          groupIndex: Number.isFinite(item.groupIndex) ? item.groupIndex : null,
          groupCount: Number.isFinite(item.groupCount) ? item.groupCount : null,
          groupOrientation: item.groupOrientation || "",
          groupX: Number.isFinite(item.groupX) ? item.groupX : null,
          groupY: Number.isFinite(item.groupY) ? item.groupY : null,
          groupWidth: Number.isFinite(item.groupWidth) ? item.groupWidth : null,
          groupHeight: Number.isFinite(item.groupHeight) ? item.groupHeight : null,
          caption: item.caption || "",
          galleryId: item.galleryId || "",
          assetId: item.assetId || "",
          isPlaceholder: item.isPlaceholder === true,
          locked: item.locked === true,
          visible: item.visible !== false,
          fullPage: item.fullPage === true
        };
        if (item.type === "image" && !item.galleryId && item.imageData) {
          savedItem.assetId = item.assetId || "item:" + item.id;
          mediaRecords.push({ id: savedItem.assetId, data: item.imageData });
        }
        return savedItem;
      });
      await storePhotoRecords(mediaRecords);
      if (revision !== draftSaveRevision) return false;
      const draft = {
        backgroundColor: backgroundColor,
        backgroundAssetId: nextBackgroundAssetId,
        backgroundAdjustments: backgroundAdjustments,
        showGrid: document.getElementById("showGrid").checked,
        snapToGrid: document.getElementById("snapToGrid").checked,
        title: document.getElementById("bookTitle").value,
        category: document.getElementById("bookCategory").value,
        privacy: document.getElementById("publishPrivacy").value,
        items: savedItems
      };
      backgroundAssetId = nextBackgroundAssetId;
      localStorage.setItem(EDITOR_STORAGE_KEY, JSON.stringify(draft));
      return true;
    } catch (error) {
      console.error("Could not save this page on the device.", error);
      showToast("This page couldn't be saved on this device. Check its storage settings and try again.");
      return false;
    }
  }

  function saveDraftImmediately() {
    if (editingBatchPageId) return Promise.resolve(false);
    window.clearTimeout(draftSaveTimer);
    const revision = ++draftSaveRevision;
    return persistDraftRevision(revision);
  }

  function saveDraft() {
    if (editingBatchPageId) return;
    scheduleEditorHistory();
    window.clearTimeout(draftSaveTimer);
    const revision = ++draftSaveRevision;
    draftSaveTimer = window.setTimeout(function () { persistDraftRevision(revision); }, 250);
  }

  async function restoreDraft() {
    try {
      await galleryReady;
      const saved = JSON.parse(localStorage.getItem(EDITOR_STORAGE_KEY) || "null");
      if (!saved || typeof saved !== "object") return;
      let needsCompactSave = false;
      if (/^#[0-9a-f]{6}$/i.test(saved.backgroundColor || "")) backgroundColor = saved.backgroundColor;
      const savedBackgroundAdjustments = saved.backgroundAdjustments || {};
      backgroundAdjustments = {
        brightness: Number.isFinite(savedBackgroundAdjustments.brightness) ? Math.max(0, Math.min(200, savedBackgroundAdjustments.brightness)) : 100,
        contrast: Number.isFinite(savedBackgroundAdjustments.contrast) ? Math.max(0, Math.min(200, savedBackgroundAdjustments.contrast)) : 100,
        saturation: Number.isFinite(savedBackgroundAdjustments.saturation) ? Math.max(0, Math.min(200, savedBackgroundAdjustments.saturation)) : 100,
        blur: Number.isFinite(savedBackgroundAdjustments.blur) ? Math.max(0, Math.min(12, savedBackgroundAdjustments.blur)) : 0
      };
      if (typeof saved.backgroundImageData === "string" && saved.backgroundImageData.startsWith("data:image/")) {
        backgroundImageData = saved.backgroundImageData;
        backgroundAssetId = "background:page";
        await storePhotoRecords([{ id: backgroundAssetId, data: backgroundImageData }]);
        needsCompactSave = true;
      } else if (typeof saved.backgroundAssetId === "string" && saved.backgroundAssetId) {
        backgroundAssetId = saved.backgroundAssetId;
        backgroundImageData = await readPhotoData(backgroundAssetId);
      }
      if (backgroundImageData) {
        backgroundImage = new Image();
        backgroundImage.onload = function () { drawCanvas(true); };
        backgroundImage.onerror = function () { showToast("Your saved background couldn't be opened."); };
        backgroundImage.src = backgroundImageData;
      }
      document.getElementById("showGrid").checked = saved.showGrid === true;
      document.getElementById("snapToGrid").checked = saved.snapToGrid === true;
      document.getElementById("bookTitle").value = typeof saved.title === "string" ? saved.title : "";
      document.getElementById("bookCategory").value = saved.category || "Travel";
      document.getElementById("publishPrivacy").value = ["PUBLIC", "FRIENDS", "ONLY_ME"].indexOf(saved.privacy) >= 0 ? saved.privacy : "PUBLIC";
      document.querySelectorAll(".swatch").forEach(function (swatch) {
        swatch.classList.toggle("selected", swatch.dataset.background === backgroundColor);
      });
      syncBackgroundTools();
      for (const item of (Array.isArray(saved.items) ? saved.items : [])) {
        if (!item || !["text", "image", "marker"].includes(item.type)) continue;
        if (![item.x, item.y].every(Number.isFinite)) continue;
        if (item.type === "image") {
          if (item.galleryId) {
            const galleryPhoto = galleryItems.find(function (photo) { return photo.id === item.galleryId; });
            if (galleryPhoto) item.imageData = galleryPhoto.data;
          } else if (typeof item.assetId === "string" && item.assetId) {
            item.imageData = await readPhotoData(item.assetId);
          } else if (typeof item.imageData === "string") {
            const matchingPhoto = galleryItems.find(function (photo) { return photo.data === item.imageData; });
            if (matchingPhoto) {
              item.galleryId = matchingPhoto.id;
            } else {
              item.assetId = "item:" + item.id;
              await storePhotoRecords([{ id: item.assetId, data: item.imageData }]);
            }
            needsCompactSave = true;
          }
          if (typeof item.imageData !== "string" || !item.imageData.startsWith("data:image/")) continue;
          item.image = new Image();
          item.image.onload = function () { drawCanvas(true); };
          item.image.onerror = function () { showToast("A saved picture couldn't be opened."); };
          item.image.src = item.imageData;
        }
        if (item.type === "text" && !["sans", "serif", "lora", "hand"].includes(item.font)) item.font = "sans";
        if (item.type === "image") {
          const adjustments = item.adjustments || {};
          item.adjustments = {
            brightness: Number.isFinite(adjustments.brightness) ? Math.max(0, Math.min(200, adjustments.brightness)) : 100,
            contrast: Number.isFinite(adjustments.contrast) ? Math.max(0, Math.min(200, adjustments.contrast)) : 100,
            saturation: Number.isFinite(adjustments.saturation) ? Math.max(0, Math.min(200, adjustments.saturation)) : 100,
            blur: Number.isFinite(adjustments.blur) ? Math.max(0, Math.min(12, adjustments.blur)) : 0
          };
        }
        if (item.visible === undefined) item.visible = true;
        items.push(item);
        if (item.type === "marker") markerCount = Math.max(markerCount, Number(item.markerNumber) || 0);
      }
      if (needsCompactSave) saveDraft();
    } catch (error) {
      console.error("Could not restore the saved page.", error);
      showToast("Your saved page couldn't be opened.");
    }
  }

  function snapPosition(value) {
    return document.getElementById("snapToGrid").checked ? Math.round(value / 0.05) * 0.05 : value;
  }

  function fontStack(font) {
    return {
      serif: '"Playfair Display", serif',
      lora: '"Lora", serif',
      hand: '"Caveat", cursive'
    }[font] || '"DM Sans", sans-serif';
  }

  function canvasFont(item) {
    return "700 " + item.size + "px " + fontStack(item.font);
  }

  function getTextLines(item) {
    ctx.save();
    ctx.font = canvasFont(item);
    const maxWidth = item.width ? item.width * A4_WIDTH : A4_WIDTH * .76;
    const result = [];
    String(item.text || "").split("\n").forEach(function (paragraph) {
      const words = paragraph.split(/\s+/).filter(Boolean);
      if (!words.length) {
        result.push("");
        return;
      }
      let line = "";
      words.forEach(function (word) {
        const candidate = line ? line + " " + word : word;
        if (line && ctx.measureText(candidate).width > maxWidth) {
          result.push(line);
          line = word;
        } else {
          line = candidate;
        }
      });
      result.push(line);
    });
    ctx.restore();
    return result;
  }

  function imageFilterValue(filter, adjustments) {
    const preset = {
      warm: "sepia(0.28) saturate(1.12)",
      mono: "grayscale(1)",
      soft: "brightness(1.05) saturate(0.82)",
      grainy: "contrast(1.12) saturate(.88)",
      vintage: "sepia(.38) contrast(1.08) saturate(.82)",
      cool: "hue-rotate(12deg) saturate(.9)"
    }[filter] || "";
    const values = adjustments || {};
    return [
      preset,
      "brightness(" + (Number.isFinite(values.brightness) ? values.brightness : 100) + "%)",
      "contrast(" + (Number.isFinite(values.contrast) ? values.contrast : 100) + "%)",
      "saturate(" + (Number.isFinite(values.saturation) ? values.saturation : 100) + "%)",
      "blur(" + (Number.isFinite(values.blur) ? values.blur : 0) + "px)"
    ].filter(Boolean).join(" ");
  }

  function syncBackgroundTools() {
    const tools = document.getElementById("backgroundTools");
    const hasBackground = Boolean(backgroundImage && backgroundImageData);
    tools.hidden = !hasBackground;
    if (!hasBackground) return;
    [["brightness", "%"], ["contrast", "%"], ["saturation", "%"], ["blur", " px"]].forEach(function (entry) {
      const name = entry[0];
      document.getElementById("background" + name.charAt(0).toUpperCase() + name.slice(1)).value = backgroundAdjustments[name];
      document.getElementById("background" + name.charAt(0).toUpperCase() + name.slice(1) + "Value").textContent =
        backgroundAdjustments[name] + entry[1];
    });
  }

  function updateBackgroundAdjustment(name, value) {
    backgroundAdjustments[name] = Number(value);
    syncBackgroundTools();
    drawCanvas(true);
    saveDraft();
  }

  function getItemBounds(item) {
    const x = item.x * A4_WIDTH;
    const y = item.y * A4_HEIGHT;
    if (item.type === "marker") {
      return { x: x, y: y, width: item.size || 58, height: item.size || 58 };
    }
    if (item.type === "image" && item.image) {
      const width = item.width * A4_WIDTH;
      const height = item.fullPage ? A4_HEIGHT : item.height
        ? item.height * A4_HEIGHT
        : width * item.image.naturalHeight / Math.max(1, item.image.naturalWidth);
      return { x: x, y: y, width: width, height: height };
    }
    const lines = getTextLines(item);
    ctx.save();
    ctx.font = canvasFont(item);
    const width = item.width
      ? item.width * A4_WIDTH
      : Math.min(A4_WIDTH * .76, Math.max(80, ...lines.map(function (line) { return ctx.measureText(line).width; })));
    ctx.restore();
    return { x: x, y: y, width: width, height: lines.length * item.size * 1.28 };
  }

  function drawImageCover(image, x, y, width, height) {
    if (!image || !image.naturalWidth || !image.naturalHeight) return;
    const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
    const drawWidth = image.naturalWidth * scale;
    const drawHeight = image.naturalHeight * scale;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, width, height);
    ctx.clip();
    ctx.drawImage(image, x + (width - drawWidth) / 2, y + (height - drawHeight) / 2, drawWidth, drawHeight);
    ctx.restore();
  }

  function drawMarker(item, x, y) {
    const size = item.size || 58;
    ctx.save();
    ctx.fillStyle = item.color || "#718b70";
    ctx.beginPath();
    ctx.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.font = "700 " + Math.round(size * .48) + 'px "DM Sans", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(item.markerNumber || "•"), x + size / 2, y + size / 2 + 1);
    ctx.restore();
  }

  function getGrainPattern() {
    if (grainPattern) return grainPattern;
    const tile = document.createElement("canvas");
    tile.width = 96;
    tile.height = 96;
    const tileContext = tile.getContext("2d");
    const pixels = tileContext.createImageData(tile.width, tile.height);
    for (let index = 0; index < pixels.data.length; index += 4) {
      const shade = Math.floor(Math.random() * 256);
      pixels.data[index] = shade;
      pixels.data[index + 1] = shade;
      pixels.data[index + 2] = shade;
      pixels.data[index + 3] = 52;
    }
    tileContext.putImageData(pixels, 0, 0);
    grainPattern = ctx.createPattern(tile, "repeat");
    return grainPattern;
  }

  function drawFilmstripRail(item) {
    const x = item.groupX * A4_WIDTH;
    const y = item.groupY * A4_HEIGHT;
    const width = item.groupWidth * A4_WIDTH;
    const height = item.groupHeight * A4_HEIGHT;
    const holeSize = Math.max(10, Math.round(Math.min(width, height) * .055));
    ctx.fillStyle = "#2f3530";
    ctx.fillRect(x, y, width, height);
    ctx.fillStyle = "#e9e7da";
    if (item.groupOrientation === "horizontal") {
      const step = Math.max(42, holeSize * 2.5);
      for (let holeX = x + step / 2; holeX < x + width - step / 2; holeX += step) {
        ctx.fillRect(holeX - holeSize / 2, y + height * .035, holeSize, holeSize * .65);
        ctx.fillRect(holeX - holeSize / 2, y + height - holeSize * .7, holeSize, holeSize * .65);
      }
    } else {
      const step = Math.max(42, holeSize * 2.5);
      for (let holeY = y + step / 2; holeY < y + height - step / 2; holeY += step) {
        ctx.fillRect(x + width * .035, holeY - holeSize / 2, holeSize * .65, holeSize);
        ctx.fillRect(x + width - holeSize * .7, holeY - holeSize / 2, holeSize * .65, holeSize);
      }
    }
  }

  function drawCanvas(showSelection) {
    ctx.clearRect(0, 0, A4_WIDTH, A4_HEIGHT);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = backgroundColor;
    ctx.fillRect(0, 0, A4_WIDTH, A4_HEIGHT);
    if (backgroundImage && backgroundImage.complete && backgroundImage.naturalWidth > 0) {
      ctx.save();
      ctx.filter = imageFilterValue("none", backgroundAdjustments);
      drawImageCover(backgroundImage, 0, 0, A4_WIDTH, A4_HEIGHT);
      ctx.restore();
    }
    if (showSelection && document.getElementById("showGrid").checked) {
      ctx.save();
      ctx.strokeStyle = "rgba(102, 119, 145, .10)";
      ctx.lineWidth = 2;
      for (let x = 0; x <= A4_WIDTH; x += Math.round(A4_WIDTH * 0.05)) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, A4_HEIGHT); ctx.stroke();
      }
      for (let y = 0; y <= A4_HEIGHT; y += Math.round(A4_HEIGHT * 0.05)) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(A4_WIDTH, y); ctx.stroke();
      }
      ctx.restore();
    }
    const drawnFilmstrips = [];
    items.forEach(function (item) {
      if (item.type !== "image" || item.frameStyle !== "filmstrip-frame" || !item.groupId ||
          drawnFilmstrips.indexOf(item.groupId) >= 0) return;
      const groupItems = items.filter(function (candidate) { return candidate.groupId === item.groupId; });
      if (groupItems.some(function (candidate) { return candidate.visible !== false; })) drawFilmstripRail(item);
      drawnFilmstrips.push(item.groupId);
    });
    items.forEach(function (item) {
      if (item.visible === false) return;
      const x = item.x * A4_WIDTH;
      const y = item.y * A4_HEIGHT;
      if (item.type === "marker") {
        drawMarker(item, x, y);
      } else if (item.type === "text") {
        if (showSelection && activeInlineTextId === item.id) return;
        ctx.save();
        ctx.fillStyle = item.color;
        ctx.font = canvasFont(item);
        ctx.textBaseline = "top";
        const lines = getTextLines(item);
        const textWidth = item.width ? item.width * A4_WIDTH : A4_WIDTH * .76;
        ctx.textAlign = item.align || "left";
        const textX = item.align === "center" ? x + textWidth / 2 : item.align === "right" ? x + textWidth : x;
        lines.forEach(function (line, index) { ctx.fillText(line, textX, y + index * item.size * 1.28, textWidth); });
        ctx.restore();
      } else if (item.image && item.image.complete && item.image.naturalWidth > 0) {
        const bounds = getItemBounds(item);
        let photoBounds = bounds;
        if (item.frameStyle === "polaroid") {
          const margin = Math.max(12, Math.round(bounds.width * .025));
          const captionHeight = Math.max(48, Math.round(bounds.height * .17));
          ctx.save();
          ctx.shadowColor = "rgba(45,53,45,.18)";
          ctx.shadowBlur = 15;
          ctx.shadowOffsetY = 7;
          ctx.fillStyle = "#fffdf9";
          ctx.fillRect(x, y, bounds.width, bounds.height);
          ctx.restore();
          photoBounds = {
            x: x + margin,
            y: y + margin,
            width: Math.max(1, bounds.width - margin * 2),
            height: Math.max(1, bounds.height - margin * 2 - captionHeight)
          };
          ctx.save();
          ctx.filter = imageFilterValue(item.filter, item.adjustments);
          drawImageCover(item.image, photoBounds.x, photoBounds.y, photoBounds.width, photoBounds.height);
          ctx.restore();
          ctx.save();
          if (item.caption) {
            ctx.save();
            ctx.fillStyle = "#566253";
            ctx.font = "600 " + Math.max(18, Math.round(captionHeight * .3)) + 'px "Caveat", cursive';
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(item.caption, x + bounds.width / 2, y + bounds.height - captionHeight / 2, bounds.width - margin * 2);
            ctx.restore();
          }
        } else if (item.frameStyle === "filmstrip-frame") {
          ctx.save();
          ctx.filter = imageFilterValue(item.filter, item.adjustments);
          drawImageCover(item.image, x, y, bounds.width, bounds.height);
          ctx.restore();
        } else if (item.frameStyle === "filmstrip") {
          ctx.fillStyle = "#2f3530";
          ctx.fillRect(x, y, bounds.width, bounds.height);
          const holeSize = Math.max(8, Math.round(bounds.width * .025));
          const holeCount = Math.max(2, Math.floor(bounds.width / (holeSize * 2.4)));
          for (let index = 0; index < holeCount; index += 1) {
            const holeX = x + (index + .5) * bounds.width / holeCount;
            ctx.fillStyle = "#eceadf";
            ctx.fillRect(holeX - holeSize / 2, y + 9, holeSize, holeSize * .65);
            ctx.fillRect(holeX - holeSize / 2, y + bounds.height - holeSize - 9, holeSize, holeSize * .65);
          }
          photoBounds = {
            x: x + holeSize * .75,
            y: y + holeSize * 2.2,
            width: Math.max(1, bounds.width - holeSize * 1.5),
            height: Math.max(1, bounds.height - holeSize * 4.4)
          };
          ctx.save();
          ctx.filter = imageFilterValue(item.filter, item.adjustments);
          drawImageCover(item.image, photoBounds.x, photoBounds.y, photoBounds.width, photoBounds.height);
          ctx.restore();
        } else {
          ctx.save();
          ctx.filter = imageFilterValue(item.filter, item.adjustments);
          if (item.height || item.fullPage) {
            drawImageCover(item.image, x, y, bounds.width, bounds.height);
          } else {
            ctx.drawImage(item.image, x, y, bounds.width, bounds.height);
          }
          ctx.restore();
        }
        if (item.filter === "grainy") {
          ctx.save();
          ctx.beginPath();
          ctx.rect(photoBounds.x, photoBounds.y, photoBounds.width, photoBounds.height);
          ctx.clip();
          ctx.globalCompositeOperation = "soft-light";
          ctx.globalAlpha = .2;
          ctx.fillStyle = getGrainPattern();
          ctx.fillRect(photoBounds.x, photoBounds.y, photoBounds.width, photoBounds.height);
          ctx.restore();
        }
      }
    });
    syncSelectionToolbarPosition();
    syncInlineTextEditor();
  }

  function pulseCanvas() {
    const workspace = canvas.parentElement;
    workspace.classList.remove("page-pop");
    void workspace.offsetWidth;
    workspace.classList.add("page-pop");
    window.setTimeout(function () { workspace.classList.remove("page-pop"); }, 280);
  }

  function syncSelectionControls() {
    const selected = getSelectedItem();
    const label = document.getElementById("selectedLabel");
    const removeButton = document.getElementById("deleteSelected");
    const selectedLocked = Boolean(selected && selected.locked);
    removeButton.disabled = !selected || selectedLocked;
    const imageTools = document.getElementById("imageTools");
    const hasSelectedImage = Boolean(selected && selected.type === "image");
    imageTools.hidden = !hasSelectedImage;
    document.querySelector('[data-selection-action="replace"]').hidden = !hasSelectedImage;
    document.querySelector('[data-selection-action="edit-photo"]').hidden = !hasSelectedImage;
    document.getElementById("openPhotoTools").hidden = !hasSelectedImage;
    document.querySelector('[data-selection-action="replace"]').disabled = selectedLocked;
    document.querySelector('[data-selection-action="edit-photo"]').disabled = selectedLocked;
    document.getElementById("openPhotoTools").disabled = selectedLocked;
    imageTools.querySelectorAll("input, select, button").forEach(function (control) {
      control.disabled = selectedLocked;
    });
    renderLayers();
    syncSelectionToolbarPosition();
    if (activeInlineTextId && (!selected || selected.id !== activeInlineTextId)) finishInlineTextEdit();
    if (!selected) {
      label.textContent = "Choose something on the page to move or edit it.";
      document.getElementById("pageText").value = "";
      return;
    }
    if (selected.type === "text") {
      label.textContent = "Text selected. Change it above or move it on the page.";
      document.getElementById("pageText").value = selected.text;
      document.getElementById("textColor").value = selected.color;
      document.getElementById("textSize").value = String(selected.size);
      document.getElementById("textFont").value = selected.font || "sans";
      if (selected.isPlaceholder && document.activeElement === document.getElementById("pageText")) {
        document.getElementById("pageText").select();
      }
    } else if (selected.type === "image") {
      label.textContent = selected.groupType === "filmstrip"
        ? "Filmstrip photo selected. Replace this frame; the strip moves together."
        : selected.groupType === "polaroid"
          ? "Polaroid selected. Replace this photo; the grouped layout moves together."
          : "Picture selected. Replace it, resize it, or move it on the page.";
      document.getElementById("imageSize").value = String(Math.round(selected.width * 100));
      document.getElementById("imageFilter").value = selected.filter || "none";
      const adjustments = selected.adjustments || {};
      [["photoBrightness", "brightness", 100, "%"], ["photoContrast", "contrast", 100, "%"],
        ["photoSaturation", "saturation", 100, "%"], ["photoBlur", "blur", 0, " px"]]
        .forEach(function (control) {
          const value = Number.isFinite(adjustments[control[1]]) ? adjustments[control[1]] : control[2];
          document.getElementById(control[0]).value = String(value);
          document.getElementById(control[0] + "Value").textContent = String(value) + control[3];
        });
    } else {
      label.textContent = "Marker selected. Move it anywhere on the page.";
    }
  }

  function syncSelectionToolbarPosition() {
    const toolbar = document.getElementById("selectionToolbar");
    if (!toolbar) return;
    const selected = getSelectedItem();
    syncSelectionBounds(selected && selected.visible !== false ? selected : null);
    if (!selected) {
      toolbar.hidden = true;
      return;
    }
    toolbar.hidden = false;
    const workspace = canvas.parentElement;
    const workspaceRect = workspace.getBoundingClientRect();
    const canvasRect = canvas.getBoundingClientRect();
    const bounds = getItemBounds(selected);
    const scaleX = canvasRect.width / A4_WIDTH;
    const scaleY = canvasRect.height / A4_HEIGHT;
    const centerX = canvasRect.left - workspaceRect.left - workspace.clientLeft + workspace.scrollLeft + (bounds.x + bounds.width / 2) * scaleX;
    let top = canvasRect.top - workspaceRect.top - workspace.clientTop + workspace.scrollTop + bounds.y * scaleY - toolbar.offsetHeight - 14;
    const halfWidth = toolbar.offsetWidth / 2;
    const minimum = workspace.scrollLeft + halfWidth + 8;
    const maximum = workspace.scrollLeft + workspace.clientWidth - halfWidth - 8;
    const left = Math.max(minimum, Math.min(maximum, centerX));
    if (bounds.width >= A4_WIDTH * .9 && bounds.height >= A4_HEIGHT * .9) {
      top = canvasRect.top - workspaceRect.top - workspace.clientTop + workspace.scrollTop + 8;
    } else if (top < workspace.scrollTop + 6) {
      top = canvasRect.top - workspaceRect.top - workspace.clientTop + workspace.scrollTop + (bounds.y + bounds.height) * scaleY + 10;
    }
    toolbar.style.left = left + "px";
    toolbar.style.top = top + "px";
    const lockButton = toolbar.querySelector('[data-selection-action="lock"]');
    lockButton.innerHTML = selected.locked
      ? '<i class="ri-lock-line"></i>'
      : '<i class="ri-lock-unlock-line"></i>';
    lockButton.setAttribute("aria-label", selected.locked ? "Unlock selected item" : "Lock selected item");
    lockButton.title = selected.locked ? "Unlock" : "Lock";
  }

  function syncSelectionBounds(item) {
    const selection = document.getElementById("selectionBounds");
    if (!selection) return;
    if (!item || item.visible === false) {
      selection.hidden = true;
      return;
    }
    const workspace = canvas.parentElement;
    const workspaceRect = workspace.getBoundingClientRect();
    const canvasRect = canvas.getBoundingClientRect();
    const bounds = getItemBounds(item);
    const scaleX = canvasRect.width / A4_WIDTH;
    const scaleY = canvasRect.height / A4_HEIGHT;
    selection.hidden = false;
    selection.classList.toggle("is-locked", Boolean(item.locked));
    selection.classList.toggle("is-marker", item.type === "marker");
    selection.style.left = (canvasRect.left - workspaceRect.left - workspace.clientLeft + workspace.scrollLeft + (bounds.x - 8) * scaleX) + "px";
    selection.style.top = (canvasRect.top - workspaceRect.top - workspace.clientTop + workspace.scrollTop + (bounds.y - 8) * scaleY) + "px";
    selection.style.width = (bounds.width + 16) * scaleX + "px";
    selection.style.height = (bounds.height + 16) * scaleY + "px";
  }

  function syncInlineTextEditor() {
    const editor = document.getElementById("canvasTextEditor");
    const moveButton = document.getElementById("canvasTextMove");
    const item = items.find(function (candidate) { return candidate.id === activeInlineTextId; });
    if (!item || item.type !== "text" || item.id !== selectedItemId) {
      editor.hidden = true;
      moveButton.hidden = true;
      return;
    }
    const workspace = canvas.parentElement;
    const workspaceRect = workspace.getBoundingClientRect();
    const canvasRect = canvas.getBoundingClientRect();
    const bounds = getItemBounds(item);
    const scaleX = canvasRect.width / A4_WIDTH;
    const scaleY = canvasRect.height / A4_HEIGHT;
    editor.hidden = false;
    editor.style.left = (canvasRect.left - workspaceRect.left - workspace.clientLeft + workspace.scrollLeft + bounds.x * scaleX) + "px";
    editor.style.top = (canvasRect.top - workspaceRect.top - workspace.clientTop + workspace.scrollTop + bounds.y * scaleY) + "px";
    editor.style.width = Math.max(48, bounds.width * scaleX) + "px";
    editor.style.height = Math.max(item.size * 1.28 * scaleY, bounds.height * scaleY) + "px";
    editor.style.font = "700 " + (item.size * scaleY) + "px " + fontStack(item.font);
    editor.style.lineHeight = (item.size * 1.28 * scaleY) + "px";
    editor.style.textAlign = item.align || "left";
    editor.style.color = item.color;
    moveButton.hidden = Boolean(item.locked);
    moveButton.style.left = (canvasRect.left - workspaceRect.left - workspace.clientLeft + workspace.scrollLeft + bounds.x * scaleX - 30) + "px";
    moveButton.style.top = (canvasRect.top - workspaceRect.top - workspace.clientTop + workspace.scrollTop + bounds.y * scaleY) + "px";
  }

  function startInlineTextEdit(item) {
    if (!item || item.type !== "text" || item.visible === false) return;
    activeInlineTextId = item.id;
    selectedItemId = item.id;
    const editor = document.getElementById("canvasTextEditor");
    editor.value = item.text || "";
    syncSelectionControls();
    drawCanvas(true);
    editor.focus();
    if (item.isPlaceholder) editor.select();
    else editor.setSelectionRange(editor.value.length, editor.value.length);
  }

  function finishInlineTextEdit() {
    if (!activeInlineTextId) return;
    activeInlineTextId = null;
    inlineMoveState = null;
    document.getElementById("canvasTextEditor").hidden = true;
    document.getElementById("canvasTextMove").hidden = true;
    saveDraft();
  }

  function addTextItem() {
    const input = document.getElementById("pageText");
    const text = input.value.trim();
    if (!text) {
      showToast("Write a little text before adding it to your page.");
      input.focus();
      return;
    }
    const item = { id: makeItemId(), type: "text", text: text, color: document.getElementById("textColor").value, font: document.getElementById("textFont").value, size: Number(document.getElementById("textSize").value), width: .78, x: .12, y: .16 + items.length * .055 };
    items.push(item);
    selectedItemId = item.id;
    syncSelectionControls();
    drawCanvas(true);
    pulseCanvas();
    saveDraft();
  }

  function importEditorPicture(file, mode, targetItem, dropPosition) {
    if (!file) return;
    if (targetItem && targetItem.locked) {
      showToast("Unlock this picture frame before replacing its photo.");
      return;
    }
    if (!file.type.startsWith("image/")) {
      showToast("Choose an image file to add to your page.");
      return;
    }
    if (isAddingPage || publishState) {
      showToast("Finish the current page action before changing pictures.");
      return;
    }
    isAddingPage = true;
    const uploadLabel = mode === "background" ? document.getElementById("backgroundUploadLabel") : null;
    if (uploadLabel) {
      uploadLabel.classList.add("is-loading");
      uploadLabel.setAttribute("aria-busy", "true");
    }
    updateBatchControls();
    const sourceUrl = URL.createObjectURL(file);
    const sourceImage = new Image();
    const finish = function () {
      isAddingPage = false;
      if (uploadLabel) {
        uploadLabel.classList.remove("is-loading");
        uploadLabel.removeAttribute("aria-busy");
      }
      updateBatchControls();
    };
    sourceImage.onload = function () {
      try {
        const scale = Math.min(1, 1800 / Math.max(sourceImage.naturalWidth, sourceImage.naturalHeight));
        const photoCanvas = document.createElement("canvas");
        photoCanvas.width = Math.max(1, Math.round(sourceImage.naturalWidth * scale));
        photoCanvas.height = Math.max(1, Math.round(sourceImage.naturalHeight * scale));
        const photoContext = photoCanvas.getContext("2d");
        photoContext.imageSmoothingEnabled = true;
        photoContext.imageSmoothingQuality = "high";
        photoContext.drawImage(sourceImage, 0, 0, photoCanvas.width, photoCanvas.height);
        const imageData = photoCanvas.toDataURL("image/webp", 0.9);
        const image = new Image();
        image.onload = async function () {
          try {
          if (mode === "background") {
            backgroundImage = image;
            backgroundImageData = imageData;
            backgroundAssetId = backgroundAssetId || "background:page";
            backgroundAdjustments = { brightness: 100, contrast: 100, saturation: 100, blur: 0 };
            syncBackgroundTools();
          } else {
            const selected = targetItem || getSelectedItem();
            if (targetItem) selectedItemId = targetItem.id;
            let galleryId = "";
            if (mode === "image" && selected && selected.type === "image") {
              galleryId = await addPreparedPhotoToGallery(imageData, file.name || "Photo");
              selected.image = image;
              selected.imageData = imageData;
              selected.galleryId = galleryId;
              selected.assetId = "item:" + selected.id;
              selected.filter = "none";
              selected.adjustments = { brightness: 100, contrast: 100, saturation: 100, blur: 0 };
            } else {
              const isFullPage = mode === "full";
              galleryId = await addPreparedPhotoToGallery(imageData, file.name || "Photo");
              const item = {
                id: makeItemId(),
                type: "image",
                image: image,
                imageData: imageData,
                galleryId: galleryId,
                width: isFullPage ? 1 : .72,
                initialWidth: isFullPage ? 1 : .72,
                height: isFullPage ? 1 : null,
                initialHeight: isFullPage ? 1 : null,
                fullPage: isFullPage,
                filter: "none",
                adjustments: { brightness: 100, contrast: 100, saturation: 100, blur: 0 },
                x: isFullPage ? 0 : dropPosition ? dropPosition.x - .36 : .14,
                y: isFullPage ? 0 : dropPosition ? dropPosition.y - .2 : .16 + items.length * .025
              };
              if (dropPosition) {
                const itemBounds = getItemBounds(item);
                item.x = dropPosition.x - itemBounds.width / A4_WIDTH / 2;
                item.y = dropPosition.y - itemBounds.height / A4_HEIGHT / 2;
              }
              if (isFullPage) items.unshift(item);
              else items.push(item);
              selectedItemId = item.id;
            }
          }
          syncSelectionControls();
          drawCanvas(true);
          if (mode !== "background") pulseCanvas();
          saveDraft();
          if (mode !== "background") {
            const selected = getSelectedItem();
            if (selected && selected.galleryId) showToast("Added to your page and gallery.");
          }
          finish();
          } catch (error) {
            console.error("Could not save the selected picture.", error);
            finish();
            showToast("That picture couldn't be saved on this device.");
          }
        };
        image.onerror = function () {
          finish();
          showToast("That picture couldn't be added. Try another one.");
        };
        image.src = imageData;
        URL.revokeObjectURL(sourceUrl);
      } catch (error) {
        console.error("Could not prepare the selected picture.", error);
        URL.revokeObjectURL(sourceUrl);
        finish();
        showToast("That picture couldn't be prepared. Try another one.");
      }
    };
    sourceImage.onerror = function () {
      URL.revokeObjectURL(sourceUrl);
      finish();
      showToast("That picture couldn't be opened. Try another one.");
    };
    sourceImage.src = sourceUrl;
  }

  function canvasItemAt(x, y) {
    for (let index = items.length - 1; index >= 0; index -= 1) {
      const item = items[index];
      if (item.visible === false) continue;
      const bounds = getItemBounds(item);
      if (x >= bounds.x - 12 && x <= bounds.x + bounds.width + 12 &&
          y >= bounds.y - 12 && y <= bounds.y + bounds.height + 12) return item;
    }
    return null;
  }

  function resizeHandleAt(item, x, y) {
    if (!item) return "";
    const bounds = getItemBounds(item);
    const left = bounds.x - 8;
    const top = bounds.y - 8;
    const right = left + bounds.width + 16;
    const bottom = top + bounds.height + 16;
    const handles = {
      nw: [left, top],
      n: [left + bounds.width / 2 + 8, top],
      ne: [right, top],
      w: [left, top + bounds.height / 2 + 8],
      e: [right, top + bounds.height / 2 + 8],
      sw: [left, bottom],
      s: [left + bounds.width / 2 + 8, bottom],
      se: [right, bottom]
    };
    if (item.type === "marker") {
      delete handles.n;
      delete handles.w;
      delete handles.e;
      delete handles.s;
    }
    const radius = 30;
    return Object.keys(handles).find(function (name) {
      const point = handles[name];
      return Math.hypot(x - point[0], y - point[1]) <= radius;
    }) || "";
  }

  function resizeCursorForHandle(handle) {
    return {
      n: "ns-resize",
      s: "ns-resize",
      e: "ew-resize",
      w: "ew-resize",
      nw: "nwse-resize",
      se: "nwse-resize",
      ne: "nesw-resize",
      sw: "nesw-resize"
    }[handle] || "";
  }

  function resizeSelectedItem(state, x, y) {
    const item = state.item;
    const horizontalSign = state.handle.indexOf("w") >= 0 ? -1 : 1;
    const verticalSign = state.handle.indexOf("n") >= 0 ? -1 : 1;
    const hasHorizontalHandle = state.handle.indexOf("e") >= 0 || state.handle.indexOf("w") >= 0;
    const hasVerticalHandle = state.handle.indexOf("n") >= 0 || state.handle.indexOf("s") >= 0;
    const deltaWidth = (x - state.startX) * horizontalSign;
    const deltaHeight = (y - state.startY) * verticalSign;
    const shouldSnap = document.getElementById("snapToGrid").checked;

    function clampDimension(value, minimum, maximum) {
      return Math.max(minimum, Math.min(maximum, value));
    }

    function snapDimension(anchor, sign, size, axisLength) {
      const edge = sign < 0 ? anchor - size : anchor + size;
      const snappedEdge = snapPosition(edge / axisLength) * axisLength;
      return sign < 0 ? anchor - snappedEdge : snappedEdge - anchor;
    }

    if (item.type === "text") {
      let nextWidth = state.width;
      let nextSize = state.size;
      if (hasHorizontalHandle) {
        const anchorX = state.x + (horizontalSign < 0 ? state.width : 0);
        nextWidth = clampDimension(state.width + deltaWidth, 80, A4_WIDTH * 3);
        if (shouldSnap) nextWidth = clampDimension(snapDimension(anchorX, horizontalSign, nextWidth, A4_WIDTH), 80, A4_WIDTH * 3);
        item.width = nextWidth / A4_WIDTH;
      }
      if (hasVerticalHandle) {
        nextSize = clampDimension(state.size + deltaHeight, 20, 480);
        if (shouldSnap) {
          const lineCount = Math.max(1, getTextLines(item).length);
          const nextHeight = lineCount * nextSize * 1.28;
          const anchorY = state.y + (verticalSign < 0 ? state.height : 0);
          const snappedHeight = snapDimension(anchorY, verticalSign, nextHeight, A4_HEIGHT);
          nextSize = clampDimension(snappedHeight / (lineCount * 1.28), 20, 480);
        }
        item.size = nextSize;
      }
      const bounds = getItemBounds(item);
      item.x = (state.x + (hasHorizontalHandle && horizontalSign < 0 ? state.width - bounds.width : 0)) / A4_WIDTH;
      item.y = (state.y + (hasVerticalHandle && verticalSign < 0 ? state.height - bounds.height : 0)) / A4_HEIGHT;
      return;
    }

    const aspect = state.height / Math.max(1, state.width);
    if (item.type === "marker") {
      const widthDelta = Math.abs(deltaWidth) >= Math.abs(deltaHeight / Math.max(.01, aspect))
        ? deltaWidth
        : deltaHeight / Math.max(.01, aspect);
      let nextSize = clampDimension(state.width + widthDelta, 38, 280);
      if (shouldSnap) {
        const useHorizontalEdge = hasHorizontalHandle &&
          (!hasVerticalHandle || Math.abs(deltaWidth) >= Math.abs(deltaHeight / Math.max(.01, aspect)));
        const anchor = useHorizontalEdge
          ? state.x + (horizontalSign < 0 ? state.width : 0)
          : state.y + (verticalSign < 0 ? state.height : 0);
        nextSize = snapDimension(anchor, useHorizontalEdge ? horizontalSign : verticalSign, nextSize,
          useHorizontalEdge ? A4_WIDTH : A4_HEIGHT);
        nextSize = clampDimension(nextSize, 38, 280);
      }
      item.size = nextSize;
      item.x = (state.x + (horizontalSign < 0 ? state.width - item.size : 0)) / A4_WIDTH;
      item.y = (state.y + (verticalSign < 0 ? state.height - item.size : 0)) / A4_HEIGHT;
      return;
    }

    let nextWidth = state.width;
    let nextHeight = state.height;
    if (hasHorizontalHandle && hasVerticalHandle) {
      const useHorizontalEdge = Math.abs(deltaWidth) >= Math.abs(deltaHeight / Math.max(.01, aspect));
      const widthDelta = useHorizontalEdge
        ? deltaWidth
        : deltaHeight / Math.max(.01, aspect);
      const maxWidth = Math.min(A4_WIDTH * 3, A4_HEIGHT * 3 / Math.max(.01, aspect));
      nextWidth = clampDimension(state.width + widthDelta, 48, maxWidth);
      nextHeight = nextWidth * aspect;
      if (shouldSnap) {
        if (useHorizontalEdge) {
          const anchorX = state.x + (horizontalSign < 0 ? state.width : 0);
          nextWidth = clampDimension(snapDimension(anchorX, horizontalSign, nextWidth, A4_WIDTH), 48, maxWidth);
          nextHeight = nextWidth * aspect;
        } else {
          const anchorY = state.y + (verticalSign < 0 ? state.height : 0);
          nextHeight = clampDimension(snapDimension(anchorY, verticalSign, nextHeight, A4_HEIGHT), 48, A4_HEIGHT * 3);
          nextWidth = nextHeight / Math.max(.01, aspect);
        }
      }
    } else if (hasHorizontalHandle) {
      nextWidth = clampDimension(state.width + deltaWidth, 48, A4_WIDTH * 3);
      if (shouldSnap) {
        const anchorX = state.x + (horizontalSign < 0 ? state.width : 0);
        nextWidth = clampDimension(snapDimension(anchorX, horizontalSign, nextWidth, A4_WIDTH), 48, A4_WIDTH * 3);
      }
    } else if (hasVerticalHandle) {
      nextHeight = clampDimension(state.height + deltaHeight, 48, A4_HEIGHT * 3);
      if (shouldSnap) {
        const anchorY = state.y + (verticalSign < 0 ? state.height : 0);
        nextHeight = clampDimension(snapDimension(anchorY, verticalSign, nextHeight, A4_HEIGHT), 48, A4_HEIGHT * 3);
      }
    }
    item.width = nextWidth / A4_WIDTH;
    item.height = nextHeight / A4_HEIGHT;
    item.fullPage = false;
    item.x = (state.x + (hasHorizontalHandle && horizontalSign < 0 ? state.width - nextWidth : 0)) / A4_WIDTH;
    item.y = (state.y + (hasVerticalHandle && verticalSign < 0 ? state.height - nextHeight : 0)) / A4_HEIGHT;
  }

  async function canvasToBlob() {
    drawCanvas(false);
    try {
      let blob = await new Promise(function (resolve, reject) {
        canvas.toBlob(function (result) {
          if (result) resolve(result);
          else reject(new Error("This page couldn't be prepared. Please try again."));
        }, "image/png");
      });
      if (blob.size > MAX_PAGE_BYTES) {
        blob = await new Promise(function (resolve, reject) {
          canvas.toBlob(function (result) {
            if (result) resolve(result);
            else reject(new Error("This page couldn't be prepared. Please try again."));
          }, "image/jpeg", 0.9);
        });
      }
      if (blob.size > 10 * 1024 * 1024) {
        throw new Error("This page is too large to add. Try using fewer or smaller pictures.");
      }
      drawCanvas(true);
      return blob;
    } catch (error) {
      drawCanvas(true);
      throw error;
    }
  }

  async function readQuickPhotoExifDate(file) {
    const buffer = await file.slice(0, 262144).arrayBuffer();
    const view = new DataView(buffer);
    if (view.byteLength < 12 || view.getUint16(0) !== 0xffd8) return null;
    let offset = 2;
    while (offset + 4 <= view.byteLength) {
      if (view.getUint8(offset) !== 0xff) break;
      const marker = view.getUint8(offset + 1);
      offset += 2;
      if (marker === 0xda || marker === 0xd9) break;
      const segmentLength = view.getUint16(offset);
      const segmentStart = offset + 2;
      const segmentEnd = offset + segmentLength;
      if (segmentLength < 2 || segmentEnd > view.byteLength) break;
      if (marker === 0xe1 && segmentLength >= 14 &&
          view.getUint8(segmentStart) === 0x45 && view.getUint8(segmentStart + 1) === 0x78 &&
          view.getUint8(segmentStart + 2) === 0x69 && view.getUint8(segmentStart + 3) === 0x66 &&
          view.getUint8(segmentStart + 4) === 0 && view.getUint8(segmentStart + 5) === 0) {
        const tiffStart = segmentStart + 6;
        const littleEndian = view.getUint8(tiffStart) === 0x49 && view.getUint8(tiffStart + 1) === 0x49;
        if (!littleEndian && !(view.getUint8(tiffStart) === 0x4d && view.getUint8(tiffStart + 1) === 0x4d)) return null;
        const readShort = function (position) {
          return position + 2 <= segmentEnd ? view.getUint16(position, littleEndian) : 0;
        };
        const readLong = function (position) {
          return position + 4 <= segmentEnd ? view.getUint32(position, littleEndian) : 0;
        };
        const findTag = function (directoryOffset, wantedTag) {
          const directory = tiffStart + directoryOffset;
          if (directory < tiffStart || directory + 2 > segmentEnd) return null;
          const count = readShort(directory);
          for (let index = 0; index < count; index += 1) {
            const entry = directory + 2 + index * 12;
            if (entry + 12 > segmentEnd) break;
            if (readShort(entry) === wantedTag) return entry;
          }
          return null;
        };
        const ifd0 = readLong(tiffStart + 4);
        const exifPointer = findTag(ifd0, 0x8769);
        const exifIfd = exifPointer ? readLong(exifPointer + 8) : 0;
        const dateEntry = exifIfd
          ? findTag(exifIfd, 0x9003) || findTag(exifIfd, 0x9004)
          : null;
        if (dateEntry && readShort(dateEntry + 2) === 2) {
          const length = Math.min(readLong(dateEntry + 4), 64);
          const valueOffset = length <= 4 ? dateEntry + 8 : tiffStart + readLong(dateEntry + 8);
          if (length >= 19 && valueOffset >= tiffStart && valueOffset + length <= segmentEnd) {
            let value = "";
            for (let index = 0; index < length; index += 1) {
              const character = view.getUint8(valueOffset + index);
              if (!character) break;
              value += String.fromCharCode(character);
            }
            const parts = value.match(/^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})$/);
            if (parts) {
              const date = new Date(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]),
                Number(parts[4]), Number(parts[5]), Number(parts[6]));
              if (Number.isFinite(date.getTime())) return date;
            }
          }
        }
        return null;
      }
      offset = segmentEnd;
    }
    return null;
  }

  function loadQuickPhotoImage(file) {
    const url = URL.createObjectURL(file);
    return new Promise(function (resolve, reject) {
      const image = new Image();
      image.onload = function () { resolve({ image: image, url: url }); };
      image.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error(file.name + " couldn't be opened as an image."));
      };
      image.src = url;
    });
  }

  async function inspectQuickPhoto(file, index, total, activityId) {
    updateNetworkActivity(activityId, "Reading photo " + (index + 1) + " of " + total + ": " + file.name);
    const exifDate = await readQuickPhotoExifDate(file);
    const loaded = await loadQuickPhotoImage(file);
    const width = loaded.image.naturalWidth;
    const height = loaded.image.naturalHeight;
    URL.revokeObjectURL(loaded.url);
    if (!width || !height) throw new Error(file.name + " has no readable image dimensions.");
    const modifiedDate = Number(file.lastModified) > 0 ? new Date(file.lastModified) : null;
    return {
      file: file,
      width: width,
      height: height,
      date: exifDate || modifiedDate,
      sortTime: exifDate ? exifDate.getTime() : modifiedDate ? modifiedDate.getTime() : null,
      originalIndex: index
    };
  }

  function planQuickPhotoPages(photos) {
    const pages = [];
    let pendingLandscape = null;
    photos.forEach(function (photo) {
      if (photo.width > photo.height) {
        if (pendingLandscape) {
          pages.push({ kind: "landscape-pair", photos: [pendingLandscape, photo], date: pendingLandscape.date });
          pendingLandscape = null;
        } else {
          pendingLandscape = photo;
        }
        return;
      }
      if (pendingLandscape) {
        pages.push({ kind: "landscape-single", photos: [pendingLandscape], date: pendingLandscape.date });
        pendingLandscape = null;
      }
      pages.push({ kind: "portrait", photos: [photo], date: photo.date });
    });
    if (pendingLandscape) pages.push({ kind: "landscape-single", photos: [pendingLandscape], date: pendingLandscape.date });
    return pages;
  }

  function insertQuickBookTemplates(photoPages, capacity) {
    const count = Math.min(3, Math.floor(photoPages.length / 3), capacity - photoPages.length);
    const templatesAfter = new Set();
    for (let index = 1; index <= count; index += 1) {
      templatesAfter.add(Math.floor(photoPages.length * index / (count + 1)));
    }
    const result = [];
    photoPages.forEach(function (page, index) {
      result.push(page);
      if (templatesAfter.has(index + 1)) {
        result.push({ kind: "template", date: page.date, variant: result.filter(function (entry) { return entry.kind === "template"; }).length });
      }
    });
    return result;
  }

  function drawQuickPhotoCover(context, image, x, y, width, height) {
    const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
    const sourceWidth = width / scale;
    const sourceHeight = height / scale;
    const sourceX = (image.naturalWidth - sourceWidth) / 2;
    const sourceY = (image.naturalHeight - sourceHeight) / 2;
    context.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, x, y, width, height);
  }

  function exportQuickPage(canvasElement) {
    function toBlob(quality) {
      return new Promise(function (resolve, reject) {
        canvasElement.toBlob(function (blob) {
          if (blob) resolve(blob);
          else reject(new Error("A generated photo page couldn't be compressed."));
        }, "image/jpeg", quality);
      });
    }
    return toBlob(.86).then(function (blob) {
      if (blob.size <= MAX_PAGE_BYTES) return blob;
      return toBlob(.72);
    }).then(function (blob) {
      if (blob.size > 10 * 1024 * 1024) throw new Error("One generated page is too large to upload. Choose smaller photos.");
      return blob;
    });
  }

  const QUICK_QUOTES_API_URL = "https://dummyjson.com/quotes?limit=0&select=quote";
  const QUICK_QUOTE_THEME_KEYWORDS = {
    travel: ["travel", "journey", "road", "world", "place", "explore", "trip", "home"],
    adventure: ["adventure", "brave", "unknown", "climb", "risk", "path", "summit"],
    city: ["city", "street", "town", "urban", "building", "crowd"],
    culture: ["story", "stories", "tradition", "language", "art", "culture", "history"],
    ocean: ["ocean", "sea", "tide", "water", "wave", "coast", "beach"],
    food: ["meal", "table", "recipe", "kitchen", "food", "taste", "cook"],
    family: ["family", "home", "love", "together", "child", "mother", "father"],
    nature: ["nature", "earth", "green", "forest", "tree", "garden", "river", "mountain"],
    everyday: ["day", "daily", "moment", "ordinary", "simple", "morning", "small"],
    celebration: ["joy", "celebrate", "party", "dance", "happy", "success"],
    wellness: ["rest", "calm", "peace", "health", "mind", "body", "gentle", "breathe"],
    general: ["life", "page", "beginning", "choice", "wonder", "curiosity", "time"]
  };
  const QUICK_QUOTE_FALLBACKS = {
    travel: ["Every road opens a little more of the world.", "Go far enough to find a new way home.", "Some journeys are measured in moments."],
    adventure: ["Curiosity is the first step into the unknown.", "Be brave enough to take the winding path.", "Every summit begins with a single step."],
    city: ["Every street keeps a story of its own.", "Find wonder in the places people pass by.", "A city is a thousand lives crossing paths."],
    culture: ["Stories are bridges between different worlds.", "Tradition gives yesterday a place in today.", "Every language carries a way of seeing."],
    ocean: ["The tide leaves room for a new beginning.", "Listen closely; the sea is always changing.", "Even the deepest water catches the light."],
    food: ["A shared meal can make a place feel like home.", "Good things grow around a table.", "Every recipe holds a little memory."],
    family: ["Home is made from the moments we share.", "Love grows in the everyday things we do.", "Together is a place worth returning to."],
    nature: ["Quiet places have their own kind of wisdom.", "Every green thing begins with a little light.", "The earth keeps renewing its invitations."],
    everyday: ["Small moments can hold a whole day.", "Notice what is already making life bright.", "Ordinary days are full of beginnings."],
    celebration: ["Joy grows when we make room for it.", "Some moments deserve to be lived twice.", "Let good news find its way into the day."],
    wellness: ["Rest is part of the journey, not a detour.", "Make space for calm to find you.", "A gentle pace still moves you forward."],
    general: ["Keep room in your day for wonder.", "Every new page begins with a choice.", "Let curiosity lead you somewhere good."]
  };
  let quickQuoteApiCache = null;
  let recentQuickBookQuotes = [];

  async function loadQuickQuoteLibrary() {
    if (quickQuoteApiCache) return quickQuoteApiCache;
    const controller = new AbortController();
    const timeout = window.setTimeout(function () { controller.abort(); }, 5000);
    try {
      const response = await fetch(QUICK_QUOTES_API_URL, { signal: controller.signal });
      if (!response.ok) throw new Error("The free quotes API returned HTTP " + response.status + ".");
      const result = await response.json();
      if (!result || !Array.isArray(result.quotes)) throw new Error("The free quotes API returned an invalid response.");
      const quotes = result.quotes.map(function (item) {
        return item && typeof item.quote === "string" ? item.quote.trim() : "";
      }).filter(function (quote) { return quote.length >= 20 && quote.length <= 180; });
      if (!quotes.length) throw new Error("The free quotes API returned no usable quotes.");
      quickQuoteApiCache = quotes;
      return quickQuoteApiCache;
    } finally {
      window.clearTimeout(timeout);
    }
  }

  async function getQuickBookQuotes(category, count) {
    const theme = String(category || "general").toLowerCase();
    const keywords = QUICK_QUOTE_THEME_KEYWORDS[theme] || QUICK_QUOTE_THEME_KEYWORDS.general;
    let apiQuotes = [];
    try {
      apiQuotes = await loadQuickQuoteLibrary();
    } catch (error) {
      console.warn("The free quotes API is unavailable; using original themed quotes instead.", error);
    }
    const themedApiQuotes = apiQuotes.filter(function (quote) {
      const words = quote.toLowerCase().match(/[a-z]+/g) || [];
      return keywords.some(function (keyword) { return words.indexOf(keyword) >= 0; });
    });
    const fallbackQuotes = QUICK_QUOTE_FALLBACKS[theme] || QUICK_QUOTE_FALLBACKS.general;
    const choices = themedApiQuotes.concat(fallbackQuotes).filter(function (quote, index, list) {
      return list.indexOf(quote) === index;
    });
    let available = choices.filter(function (quote) { return recentQuickBookQuotes.indexOf(quote) < 0; });
    if (available.length < count) available = choices;
    for (let index = available.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(Math.random() * (index + 1));
      const quote = available[index];
      available[index] = available[swapIndex];
      available[swapIndex] = quote;
    }
    const selected = available.slice(0, count);
    if (selected.length !== count) throw new Error("There aren't enough themed quotes to design these pages.");
    recentQuickBookQuotes = recentQuickBookQuotes.concat(selected).slice(-12);
    return selected;
  }

  async function renderQuickBookPage(plan, title, pageIndex, quoteText) {
    const pageCanvas = document.createElement("canvas");
    pageCanvas.width = A4_WIDTH;
    pageCanvas.height = A4_HEIGHT;
    const context = pageCanvas.getContext("2d");
    if (!context) throw new Error("A generated book page couldn't be prepared.");
    const palette = getBookThemePalette(document.getElementById("bookCategory").value);
    if (plan.kind === "portrait") {
      const loaded = await loadQuickPhotoImage(plan.photos[0].file);
      try {
        drawQuickPhotoCover(context, loaded.image, 0, 0, A4_WIDTH, A4_HEIGHT);
      } finally {
        URL.revokeObjectURL(loaded.url);
      }
    } else if (plan.kind === "landscape-pair") {
      const first = await loadQuickPhotoImage(plan.photos[0].file);
      try {
        drawQuickPhotoCover(context, first.image, 0, 0, A4_WIDTH, A4_HEIGHT / 2 - 7);
      } finally {
        URL.revokeObjectURL(first.url);
      }
      context.fillStyle = "#fffdf8";
      context.fillRect(0, A4_HEIGHT / 2 - 7, A4_WIDTH, 14);
      const second = await loadQuickPhotoImage(plan.photos[1].file);
      try {
        drawQuickPhotoCover(context, second.image, 0, A4_HEIGHT / 2 + 7, A4_WIDTH, A4_HEIGHT / 2 - 7);
      } finally {
        URL.revokeObjectURL(second.url);
      }
    } else if (plan.kind === "landscape-single") {
      context.fillStyle = "#f4f1e8";
      context.fillRect(0, 0, A4_WIDTH, A4_HEIGHT);
      context.fillStyle = palette.dark;
      context.fillRect(0, 0, A4_WIDTH, 24);
      context.textAlign = "center";
      context.fillStyle = palette.dark;
      context.font = '700 32px "DM Sans", sans-serif';
      context.fillText("A MOMENT TO REMEMBER", A4_WIDTH / 2, 270);
      context.fillStyle = "#667267";
      context.font = '500 22px "DM Sans", sans-serif';
      context.fillText(plan.date ? plan.date.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" }) : "PHOTO JOURNAL", A4_WIDTH / 2, 320);
      context.shadowColor = "rgba(25,36,28,.2)";
      context.shadowBlur = 28;
      context.shadowOffsetY = 12;
      const loaded = await loadQuickPhotoImage(plan.photos[0].file);
      try {
        drawQuickPhotoCover(context, loaded.image, 90, 500, A4_WIDTH - 180, 640);
      } finally {
        URL.revokeObjectURL(loaded.url);
      }
      context.shadowColor = "transparent";
      context.fillStyle = palette.dark;
      context.fillRect(90, 1190, A4_WIDTH - 180, 5);
      context.fillStyle = "#3e4b40";
      context.font = 'italic 500 34px "Playfair Display", Georgia, serif';
      context.fillText(title, A4_WIDTH / 2, 1310, A4_WIDTH - 180);
    } else if (plan.kind === "template") {
      if (!quoteText) throw new Error("A themed quote couldn't be selected for this page.");
      context.fillStyle = "#f5f4ec";
      context.fillRect(0, 0, A4_WIDTH, A4_HEIGHT);
      context.textAlign = "center";
      context.fillStyle = palette.dark;
      let fontSize = 78;
      let quoteLines = null;
      while (fontSize >= 42 && !quoteLines) {
        context.font = '400 ' + fontSize + 'px "Playfair Display", Georgia, serif';
        quoteLines = wrapCoverText(context, quoteText, A4_WIDTH - 220, 7);
        if (!quoteLines) fontSize -= 4;
      }
      if (!quoteLines) throw new Error("The selected quote is too long to fit on the page.");
      const lineHeight = fontSize * 1.35;
      const firstBaseline = (A4_HEIGHT - (quoteLines.length - 1) * lineHeight) / 2 + fontSize * .35;
      quoteLines.forEach(function (line, index) {
        context.fillText(line, A4_WIDTH / 2, firstBaseline + index * lineHeight, A4_WIDTH - 220);
      });
    } else {
      throw new Error("This generated book page has an unsupported layout.");
    }
    return exportQuickPage(pageCanvas);
  }

  async function generateQuickPhotoBook(fileList) {
    if (isQuickGenerating || publishState || isPublishing || editingBatchPageId) return;
    const files = Array.from(fileList || []).filter(function (file) { return file.type.indexOf("image/") === 0; });
    if (!files.length) return;
    if (files.length > 44) {
      showToast("Choose up to 44 photos so the book can include its designed pages.");
      return;
    }
    if (batch.length && !await showConfirmation(
      "Include your saved pages?",
      "Your " + batch.length + " existing page" + (batch.length === 1 ? " will stay" : "s will stay") + " before the imported photos.",
      "Add photos"
    )) return;

    isQuickGenerating = true;
    updateBatchControls();
    const activityId = beginNetworkActivity("Importing photos into book pages…");
    try {
      const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
      const photos = [];
      for (let index = 0; index < files.length; index += 1) {
        photos.push(await inspectQuickPhoto(files[index], index, files.length, activityId));
      }
      photos.sort(function (left, right) {
        if (left.sortTime !== null && right.sortTime !== null && left.sortTime !== right.sortTime) return left.sortTime - right.sortTime;
        if (left.sortTime !== null && right.sortTime === null) return -1;
        if (left.sortTime === null && right.sortTime !== null) return 1;
        return collator.compare(left.file.name, right.file.name) || left.originalIndex - right.originalIndex;
      });
      const photoPages = planQuickPhotoPages(photos);
      const capacity = MAX_CONTENT_PAGES - batch.length;
      if (!photoPages.length || photoPages.length > capacity) {
        throw new Error("These photos and your saved pages exceed the book's " + MAX_CONTENT_PAGES + "-page content limit.");
      }
      const pagePlans = insertQuickBookTemplates(photoPages, capacity);
      if (photoPages.length >= 3 && pagePlans.length === photoPages.length) {
        throw new Error("Leave room for at least one designed page by choosing fewer photos or removing saved pages.");
      }
      const titleInput = document.getElementById("bookTitle");
      if (!titleInput.value.trim()) {
        titleInput.value = "Photo book - " + new Intl.DateTimeFormat(undefined, { year: "numeric", month: "short", day: "numeric" }).format(new Date());
        saveDraft();
      }
      const quotePageCount = pagePlans.filter(function (plan) { return plan.kind === "template"; }).length;
      let templateQuotes = [];
      if (quotePageCount) {
        updateNetworkActivity(activityId, "Finding quotes for your book theme…");
        templateQuotes = await getQuickBookQuotes(document.getElementById("bookCategory").value, quotePageCount);
      }
      let nextQuoteIndex = 0;
      const generated = [];
      for (let index = 0; index < pagePlans.length; index += 1) {
        updateNetworkActivity(activityId, "Designing page " + (index + 1) + " of " + pagePlans.length + "…");
        const plan = pagePlans[index];
        const quoteText = plan.kind === "template" ? templateQuotes[nextQuoteIndex++] : "";
        generated.push(await renderQuickBookPage(plan, titleInput.value.trim(), index, quoteText));
      }
      if (batch.length + generated.length > MAX_CONTENT_PAGES) {
        throw new Error("The generated pages exceed the book's content limit. Choose fewer photos.");
      }
      const newEntries = generated.map(function (blob, index) {
        return {
          id: makeBatchPageId(),
          name: "Page " + (batch.length + index + 1),
          blob: blob,
          previewUrl: URL.createObjectURL(blob),
          snapshot: null
        };
      });
      const nextBatch = batch.concat(newEntries);
      isBatchMutating = true;
      updateBatchControls();
      try {
        await persistBatchState(nextBatch, newEntries, []);
      } catch (error) {
        newEntries.forEach(function (entry) { URL.revokeObjectURL(entry.previewUrl); });
        throw error;
      } finally {
        isBatchMutating = false;
      }
      batch.splice.apply(batch, [0, batch.length].concat(nextBatch));
      batch.forEach(function (entry, index) { entry.name = "Page " + (index + 1); });
      renderBatchStrip();
      updateBatchControls();
      showToast("Photo pages imported. Select a thumbnail to edit or rearrange them before publishing.");
    } catch (error) {
      console.error("Could not import the selected photos as book pages.", error);
      showToast(error.message || "The photos couldn't be imported as book pages.");
    } finally {
      isQuickGenerating = false;
      endNetworkActivity(activityId);
      updateBatchControls();
    }
  }

  async function addCurrentPageToBatch() {
    if (isAddingPage) {
      showToast("Your page is getting ready. Just a moment.");
      return;
    }
    if (publishState) {
      showToast("Finish publishing this book before changing its pages.");
      return;
    }
    if (!editingBatchPageId && batch.length >= MAX_CONTENT_PAGES) {
      showToast("A book can have up to 50 pages, including its front and back covers.");
      return;
    }
    isAddingPage = true;
    const button = document.getElementById("addToBatch");
    const topButton = document.getElementById("editorAddPage");
    button.classList.add("is-loading");
    topButton.classList.add("is-loading");
    topButton.setAttribute("aria-busy", "true");
    updateBatchControls();
    try {
      finishInlineTextEdit();
      flushEditorHistory();
      const snapshot = createEditorHistorySnapshot();
      const blob = await canvasToBlob();
      if (editingBatchPageId) {
        const entry = batch.find(function (page) { return page.id === editingBatchPageId; });
        if (!entry) throw new Error("This book page is no longer available.");
        const previewUrl = URL.createObjectURL(blob);
        const updatedEntry = Object.assign({}, entry, { blob: blob, previewUrl: previewUrl, snapshot: snapshot });
        try {
          await persistBatchState(batch, [updatedEntry], []);
        } catch (error) {
          URL.revokeObjectURL(previewUrl);
          throw error;
        }
        URL.revokeObjectURL(entry.previewUrl);
        Object.assign(entry, updatedEntry);
        const previousSnapshot = preBatchEditSnapshot;
        const previousPane = preBatchEditPane;
        editingBatchPageId = "";
        preBatchEditSnapshot = null;
        preBatchEditPane = "";
        renderBatchStrip();
        if (previousSnapshot) applyEditorHistorySnapshot(previousSnapshot);
        if (previousPane) openEditorToolsPane(previousPane);
        updateBatchControls();
        showToast("Page changes saved.");
      } else {
        await appendBatch(blob, "Page " + (batch.length + 1), snapshot);
        await clearCurrentPage(false, true);
        resetEditorHistory();
        showToast("Page added to the book. Start your next page on the canvas.");
      }
    } catch (error) {
      console.error("Could not add the A4 page to the batch.", error);
      showToast(error.message || "Could not add this page to the batch.");
    } finally {
      isAddingPage = false;
      button.classList.remove("is-loading");
      topButton.classList.remove("is-loading");
      topButton.removeAttribute("aria-busy");
      updateBatchControls();
    }
  }

  async function clearCurrentPage(requireConfirmation, duringAddPage) {
    if (publishState || (isAddingPage && !duringAddPage)) {
      showToast("Finish the current page action before clearing it.");
      return false;
    }
    if (requireConfirmation && (items.length || backgroundImageData) &&
        !await showConfirmation("Clear this page?", "This removes the pictures and words from the page. Pages already added to your book will stay there.", "Clear page")) {
      return false;
    }
    finishInlineTextEdit();
    items.splice(0, items.length);
    backgroundImage = null;
    backgroundImageData = "";
    backgroundAssetId = "";
    backgroundAdjustments = { brightness: 100, contrast: 100, saturation: 100, blur: 0 };
    syncBackgroundTools();
    markerCount = 0;
    selectedItemId = null;
    document.getElementById("pageText").value = "";
    document.querySelectorAll(".template-choice").forEach(function (button) { button.classList.remove("selected"); });
    syncSelectionControls();
    drawCanvas(true);
    saveDraft();
    return true;
  }

  async function removeCanvasItem(itemId) {
    const item = items.find(function (candidate) { return candidate.id === itemId; });
    if (!item || !await showConfirmation("Remove this item?", "This will remove it from the current page.", "Remove item")) return false;
    finishInlineTextEdit();
    const index = items.indexOf(item);
    if (index >= 0) items.splice(index, 1);
    if (selectedItemId === item.id) selectedItemId = null;
    syncSelectionControls();
    drawCanvas(true);
    saveDraft();
    return index >= 0;
  }

  function serializePublishState(state) {
    return {
      id: BOOK_UPLOAD_STATE_ID,
      uploadId: state.uploadId,
      ownerId: state.ownerId,
      ownerUsername: state.ownerUsername,
      title: state.title,
      creator: state.creator,
      subtitle: state.subtitle,
      publishedAt: state.publishedAt,
      category: state.category,
      privacy: state.privacy,
      stage: state.stage,
      bookId: state.bookId,
      shareUrlSuffix: state.shareUrlSuffix,
      nextPage: state.nextPage,
      archiveRecordId: state.archiveRecordId,
      pages: state.pages.map(function (page) {
        return { name: page.name, recordId: page.recordId };
      })
    };
  }

  function persistPublishState(state, records, removedIds) {
    return storePhotoRecords((records || []).concat([serializePublishState(state)]), removedIds);
  }

  function pendingPublishCleanupIds(state) {
    return [BOOK_UPLOAD_STATE_ID, state.archiveRecordId].concat(state.pages
      .filter(function (page) {
        return page.recordId.indexOf(BOOK_UPLOAD_COVER_PREFIX) === 0 ||
          page.recordId.indexOf(BOOK_UPLOAD_SPACER_PREFIX) === 0;
      })
      .map(function (page) { return page.recordId; }));
  }

  async function restorePendingPublish() {
    try {
      const saved = await readPhotoRecord(BOOK_UPLOAD_STATE_ID);
      if (!saved) return;
      if (typeof saved.uploadId !== "string" || !/^[A-Za-z0-9_-]{12,100}$/.test(saved.uploadId) ||
          !Array.isArray(saved.pages) || saved.pages.length < 3 || saved.pages.length > MAX_BOOK_PAGES ||
          !["preparing", "archive", "pages", "complete"].includes(saved.stage)) {
        throw new Error("The saved upload details are invalid.");
      }
      const pages = [];
      const missingRecords = [];
      const publishedAt = new Date(saved.publishedAt);
      if (!Number.isFinite(publishedAt.getTime())) throw new Error("The saved cover date is invalid.");
      for (const descriptor of saved.pages) {
        if (!descriptor || typeof descriptor.recordId !== "string" || !descriptor.recordId) {
          throw new Error("A saved upload file is missing its storage reference.");
        }
        let record = await readPhotoRecord(descriptor.recordId);
        if (!record || !(record.blob instanceof Blob)) {
          const isFrontCover = descriptor.recordId.indexOf(BOOK_UPLOAD_COVER_PREFIX) === 0 &&
            descriptor.recordId.slice(-6) === ":front";
          const isBackCover = descriptor.recordId.indexOf(BOOK_UPLOAD_COVER_PREFIX) === 0 &&
            descriptor.recordId.slice(-5) === ":back";
          const isBackCoverSpacer = descriptor.recordId.indexOf(BOOK_UPLOAD_SPACER_PREFIX) === 0;
          if (!isFrontCover && !isBackCover && !isBackCoverSpacer) {
            throw new Error((descriptor.name || "A book page") + " couldn't be restored from this device.");
          }
          if (isBackCoverSpacer) {
            record = { blob: await createBackCoverSpacer() };
          } else {
            const makeCover = isFrontCover ? createBookFrontCover : createBookBackCover;
            record = {
              blob: await makeCover(
                String(saved.title || ""),
                String(saved.creator || ""),
                publishedAt,
                String(saved.subtitle || ""),
                String(saved.category || "General")
              )
            };
          }
          missingRecords.push({ id: descriptor.recordId, blob: record.blob });
        }
        pages.push({ name: String(descriptor.name || "Book page"), recordId: descriptor.recordId, blob: record.blob });
      }
      const nextPage = Number(saved.nextPage);
      if (!Number.isInteger(nextPage) || nextPage < 0 || nextPage > pages.length) {
        throw new Error("The saved upload progress is invalid.");
      }
      const archiveRecord = saved.archiveRecordId ? await readPhotoRecord(saved.archiveRecordId) : null;
      publishState = {
        uploadId: saved.uploadId,
        ownerId: String(saved.ownerId || ""),
        ownerUsername: String(saved.ownerUsername || ""),
        title: String(saved.title || ""),
        creator: String(saved.creator || ""),
        subtitle: String(saved.subtitle || ""),
        publishedAt: publishedAt.toISOString(),
        category: String(saved.category || "Travel"),
        privacy: String(saved.privacy || "PUBLIC"),
        stage: saved.stage,
        bookId: String(saved.bookId || ""),
        shareUrlSuffix: String(saved.shareUrlSuffix || ""),
        nextPage: nextPage,
        archiveRecordId: String(saved.archiveRecordId || ""),
        archiveBlob: archiveRecord && archiveRecord.blob instanceof Blob ? archiveRecord.blob : null,
        pages: pages
      };
      if (missingRecords.length) await persistPublishState(publishState, missingRecords);
      publishProgressMessage = "Upload saved · checking whether it can continue…";
      publishProgressIndeterminate = false;
      updateBatchControls();
    } catch (error) {
      console.error("Could not restore the pending book upload.", error);
      showToast(error.message || "The pending book upload couldn't be restored. Its saved files were kept.");
    }
  }

  async function restoreBatch() {
    let manifestFound = false;
    try {
      const manifest = await readPhotoRecord(BOOK_BATCH_MANIFEST_ID);
      if (manifest) {
        manifestFound = true;
        if (!Array.isArray(manifest.pageIds)) throw new Error("The saved book page list is invalid.");
        const missingPages = [];
        for (const id of manifest.pageIds.slice(0, MAX_CONTENT_PAGES)) {
          if (typeof id !== "string" || !id) {
            missingPages.push(id);
            continue;
          }
          const record = await readPhotoRecord(BOOK_BATCH_RECORD_PREFIX + id);
          if (!record || !(record.blob instanceof Blob)) {
            missingPages.push(id);
            continue;
          }
          const entry = {
            id: id,
            name: "Page " + (batch.length + 1),
            blob: record.blob,
            previewUrl: URL.createObjectURL(record.blob),
            snapshot: record.snapshot && typeof record.snapshot === "object" ? record.snapshot : null
          };
          batch.push(entry);
        }
        if (missingPages.length || manifest.pageIds.length > MAX_CONTENT_PAGES) {
          console.error("Some saved book pages could not be restored.", missingPages);
          showToast("Some saved book pages couldn't be restored. The available pages are still here.");
        }
      }
    } catch (error) {
      console.error("Could not restore saved book pages.", error);
      showToast(error.message || "Saved book pages couldn't be restored.");
    }
    try {
      renderBatchStrip();
      updateBatchControls();
      await restorePendingPublish();
    } catch (error) {
      console.error("Could not restore the pending book upload.", error);
      showToast(error.message || "The pending book upload couldn't be restored. Its saved files were kept.");
    } finally {
      batchRestoreComplete = true;
      maybeResumePendingPublish();
    }
    return manifestFound;
  }

  function makeBatchPageId() {
    let id;
    do {
      id = String(Date.now()) + "-" + Math.random().toString(36).slice(2, 9);
    } while (batch.some(function (entry) { return entry.id === id; }));
    return id;
  }

  async function appendBatch(blob, name, snapshot) {
    return insertBatchPage("", blob, name, snapshot);
  }

  async function insertBatchPage(afterId, blob, name, snapshot) {
    if (batch.length >= MAX_CONTENT_PAGES) throw new Error("A book can have up to 50 pages, including its front and back covers.");
    const previewUrl = URL.createObjectURL(blob);
    const entry = { id: makeBatchPageId(), name: name, blob: blob, previewUrl: previewUrl, snapshot: snapshot || null };
    const nextBatch = batch.slice();
    const referenceIndex = afterId ? nextBatch.findIndex(function (page) { return page.id === afterId; }) : -1;
    const insertIndex = referenceIndex >= 0 ? referenceIndex + 1 : nextBatch.length;
    entry.name = "Page " + (insertIndex + 1);
    nextBatch.splice(insertIndex, 0, entry);
    isBatchMutating = true;
    updateBatchControls();
    try {
      await persistBatchState(nextBatch, [entry], []);
    } catch (error) {
      URL.revokeObjectURL(previewUrl);
      throw error;
    } finally {
      isBatchMutating = false;
      updateBatchControls();
    }
    batch.splice.apply(batch, [0, batch.length].concat(nextBatch));
    batch.forEach(function (page, index) { page.name = "Page " + (index + 1); });
    renderBatchStrip();
    updateBatchControls();
    return entry;
  }

  function updatePageSelectionControls() {
    const availableIds = new Set(batch.map(function (entry) { return entry.id; }));
    Array.from(selectedBatchPageIds).forEach(function (id) {
      if (!availableIds.has(id)) selectedBatchPageIds.delete(id);
    });
    const selectedCount = selectedBatchPageIds.size;
    const allSelected = batch.length > 0 && selectedCount === batch.length;
    const locked = Boolean(publishState || isPublishing || isAddingPage || isBatchMutating || isQuickGenerating || editingBatchPageId);
    const toggle = document.getElementById("togglePageSelection");
    const selectAll = document.getElementById("selectAllPages");
    const deleteSelected = document.getElementById("deleteSelectedPages");
    toggle.setAttribute("aria-pressed", String(pageSelectionMode));
    toggle.setAttribute("aria-label", pageSelectionMode ? "Exit page selection" : "Select pages");
    toggle.title = pageSelectionMode ? "Exit page selection" : "Select pages";
    toggle.innerHTML = pageSelectionMode
      ? '<i class="ri-close-line" aria-hidden="true"></i><span>Done</span>'
      : '<i class="ri-checkbox-multiple-line" aria-hidden="true"></i><span>Select pages</span>';
    toggle.disabled = !batch.length || locked;
    document.getElementById("pageSelectionToolbar").hidden = !pageSelectionMode;
    document.getElementById("selectedPagesCount").textContent = selectedCount + " selected";
    selectAll.innerHTML = allSelected
      ? '<i class="ri-checkbox-multiple-line" aria-hidden="true"></i> Deselect all'
      : '<i class="ri-checkbox-multiple-line" aria-hidden="true"></i> Select all';
    selectAll.disabled = !batch.length || locked;
    deleteSelected.disabled = selectedCount === 0 || locked;
    document.getElementById("createLayout").classList.toggle("page-selection-mode", pageSelectionMode);
    document.querySelectorAll("#batchStrip .batch-thumb").forEach(function (thumb) {
      const id = thumb.dataset.batchId;
      const selected = selectedBatchPageIds.has(id);
      const index = batch.findIndex(function (entry) { return entry.id === id; });
      const label = "Page " + (index + 1);
      const card = thumb.closest(".batch-page-card");
      if (card) card.classList.toggle("is-selected", pageSelectionMode && selected);
      thumb.setAttribute("aria-label", pageSelectionMode
        ? (selected ? "Deselect " : "Select ") + label
        : "Open " + label + " in the editor");
      thumb.title = pageSelectionMode
        ? (selected ? "Deselect " : "Select ") + label
        : "Open " + label + " in the editor";
      thumb.setAttribute("aria-pressed", String(pageSelectionMode && selected));
      const selectionIcon = thumb.querySelector(".batch-thumb-selection i");
      if (selectionIcon) selectionIcon.className = selected ? "ri-checkbox-circle-fill" : "ri-checkbox-blank-circle-line";
    });
  }

  function setPageSelectionMode(enabled) {
    const locked = Boolean(publishState || isPublishing || isAddingPage || isBatchMutating || isQuickGenerating || editingBatchPageId);
    if (enabled && (!batch.length || locked)) return;
    pageSelectionMode = Boolean(enabled);
    selectedBatchPageIds.clear();
    renderBatchStrip();
    updateBatchControls();
  }

  function toggleBatchPageSelection(id) {
    if (!pageSelectionMode || !batch.some(function (entry) { return entry.id === id; })) return;
    if (selectedBatchPageIds.has(id)) selectedBatchPageIds.delete(id);
    else selectedBatchPageIds.add(id);
    updatePageSelectionControls();
  }

  function toggleSelectAllBatchPages() {
    if (!pageSelectionMode) return;
    const allSelected = batch.length > 0 && batch.every(function (entry) {
      return selectedBatchPageIds.has(entry.id);
    });
    selectedBatchPageIds.clear();
    if (!allSelected) batch.forEach(function (entry) { selectedBatchPageIds.add(entry.id); });
    updatePageSelectionControls();
  }

  async function deleteSelectedBatchPages() {
    if (!pageSelectionMode) return;
    const ids = batch.filter(function (entry) { return selectedBatchPageIds.has(entry.id); })
      .map(function (entry) { return entry.id; });
    if (!ids.length) return;
    const message = ids.length === batch.length
      ? "This will permanently delete all " + ids.length + " pages from this book. The front and back covers are not affected."
      : "This will permanently delete " + ids.length + " selected " + (ids.length === 1 ? "page" : "pages") + " from this book.";
    if (!await showConfirmation("Delete selected pages?", message, "Delete pages")) return;
    await removeBatchPages(ids);
  }

  function updateBatchControls() {
    const count = batch.length;
    const pageToggle = document.getElementById("togglePages");
    const pageToggleCount = document.getElementById("pageToggleCount");
    const pagesExpanded = !document.getElementById("createLayout").classList.contains("pages-collapsed");
    pageToggleCount.textContent = String(count);
    pageToggle.setAttribute("aria-expanded", String(pagesExpanded));
    pageToggle.setAttribute("aria-label", (pagesExpanded ? "Hide " : "Show ") + count + (count === 1 ? " page thumbnail" : " page thumbnails"));
    pageToggle.title = pagesExpanded ? "Hide page thumbnails" : "Show page thumbnails";
    pageToggle.querySelector("i").className = "ri-arrow-" + (pagesExpanded ? "down" : "up") + "-s-line";
    const backCoverSpacerPages = count % 2;
    document.getElementById("batchCount").textContent = count
      ? "Front cover + " + count + (count === 1 ? " page" : " pages") +
        (backCoverSpacerPages ? " + blank page" : "") +
        " + back cover · " + (count + 2 + backCoverSpacerPages) + " of " + MAX_BOOK_PAGES
      : "No pages yet · the front and back covers are added automatically";
    const publishButton = document.getElementById("publishBook");
    publishButton.disabled = count === 0 || isPublishing || isAddingPage || isBatchMutating || Boolean(editingBatchPageId);
    publishButton.classList.toggle("is-loading", isPublishing);
    publishButton.setAttribute("aria-busy", String(isPublishing));
    publishButton.innerHTML = isPublishing
      ? "Saving your book…"
      : publishState
      ? '<i class="ri-upload-cloud-line"></i> Continue publishing'
      : '<i class="ri-book-upload-line"></i> Publish book';
    const locked = Boolean(publishState || isPublishing || isAddingPage || isBatchMutating || isQuickGenerating);
    const editingPage = Boolean(editingBatchPageId);
    document.getElementById("quickBookButton").disabled = locked || isQuickGenerating || editingPage;
    document.getElementById("quickBookInput").disabled = locked || isQuickGenerating || editingPage;
    document.getElementById("quickBookButton").setAttribute("aria-busy", String(isQuickGenerating));
    const addLabel = editingPage ? '<i class="ri-save-line"></i> Save page changes' : '<i class="ri-file-add-line"></i> Add new page';
    document.getElementById("addToBatch").innerHTML = addLabel;
    document.getElementById("addToBatch").disabled = (!editingPage && count >= MAX_CONTENT_PAGES) || locked;
    document.getElementById("editorAddPage").innerHTML = editingPage
      ? '<i class="ri-save-line"></i><span>Save page changes</span>'
      : '<i class="ri-file-add-line"></i><span>Add new page</span>';
    document.getElementById("editorAddPage").title = editingPage ? "Save changes to this book page" : "Add this page to the book and start a new one";
    document.getElementById("editorAddPage").disabled = locked || (!editingPage && count >= MAX_CONTENT_PAGES);
    document.getElementById("editorAddPage").setAttribute("aria-busy", String(isAddingPage));
    document.getElementById("cancelBatchPageEdit").hidden = !editingPage;
    document.getElementById("cancelBatchPageEdit").disabled = locked;
    document.getElementById("pdfInput").disabled = count >= MAX_CONTENT_PAGES || locked || editingPage;
    document.querySelectorAll("#batchStrip .batch-thumb").forEach(function (thumb) {
      thumb.disabled = locked;
    });
    document.querySelectorAll("#batchStrip .batch-thumb-actions").forEach(function (button) {
      button.disabled = locked;
    });
    const selected = getSelectedItem();
    const selectedLocked = Boolean(selected && selected.locked);
    ["addText", "backgroundInput", "galleryUploadInput", "replaceImageInput", "removeBackground", "pageText", "textColor", "textSize", "textFont", "imageSize", "imageFilter", "photoBrightness", "photoContrast", "photoSaturation", "photoBlur", "resetImageSize", "deleteSelected", "clearPage", "showGrid", "snapToGrid", "bookTitle", "bookCategory", "publishPrivacy"].forEach(function (id) {
      const control = document.getElementById(id);
      if (control) {
        const selectedControl = ["replaceImageInput", "pageText", "textColor", "textSize", "textFont", "imageSize", "imageFilter", "photoBrightness", "photoContrast", "photoSaturation", "photoBlur", "resetImageSize", "deleteSelected"].includes(id);
        control.disabled = locked || (selectedControl && selectedLocked) || (id === "deleteSelected" && !selected);
      }
    });
    document.getElementById("openPhotoTools").disabled = locked || selectedLocked;
    document.querySelectorAll('[data-selection-action="replace"], [data-selection-action="edit-photo"]').forEach(function (button) {
      button.disabled = locked || selectedLocked;
    });
    document.querySelectorAll(".template-choice").forEach(function (button) { button.disabled = locked; });
    document.querySelectorAll("#selectionToolbar button").forEach(function (button) { button.disabled = locked; });
    updateBatchPageActions();
    updatePageSelectionControls();
    renderNetworkActivity();
  }

  function updateBatchPageActions() {
    const index = batch.findIndex(function (entry) { return entry.id === selectedBatchPageId; });
    const hasPage = index >= 0;
    const locked = Boolean(publishState || isPublishing || isAddingPage || isBatchMutating || editingBatchPageId);
    document.getElementById("copyBatchPage").disabled = !hasPage || locked;
    document.getElementById("pasteBatchPage").disabled = !hasPage || !copiedBatchPage || batch.length >= MAX_CONTENT_PAGES || locked;
    document.getElementById("duplicateBatchPage").disabled = !hasPage || batch.length >= MAX_CONTENT_PAGES || locked;
    document.getElementById("moveBatchPageEarlier").disabled = !hasPage || index === 0 || locked;
    document.getElementById("moveBatchPageLater").disabled = !hasPage || index === batch.length - 1 || locked;
    document.getElementById("deleteBatchPage").disabled = !hasPage || locked;
    document.getElementById("batchPageActionsTitle").textContent = hasPage ? "Page " + (index + 1) : "Page options";
  }

  function renderBatchStrip() {
    const strip = document.getElementById("batchStrip");
    strip.replaceChildren();
    if (!batch.length) {
      const empty = document.createElement("p");
      empty.className = "batch-empty";
      empty.textContent = "Your new pages will appear here.";
      strip.appendChild(empty);
      return;
    }
    batch.forEach(function (entry, index) {
      entry.name = "Page " + (index + 1);
      renderBatchThumb(entry, index);
    });
  }

  async function moveBatchPage(id, targetIndex) {
    if (publishState || isPublishing || isAddingPage || isBatchMutating || editingBatchPageId) return;
    const fromIndex = batch.findIndex(function (entry) { return entry.id === id; });
    if (fromIndex < 0) return;
    const boundedIndex = Math.max(0, Math.min(batch.length - 1, targetIndex));
    if (fromIndex === boundedIndex) return;
    const nextBatch = batch.slice();
    const movedPage = nextBatch.splice(fromIndex, 1)[0];
    nextBatch.splice(boundedIndex, 0, movedPage);
    isBatchMutating = true;
    updateBatchControls();
    try {
      await persistBatchState(nextBatch, [], []);
      batch.splice.apply(batch, [0, batch.length].concat(nextBatch));
      renderBatchStrip();
    } catch (error) {
      console.error("Could not reorder the saved book pages.", error);
      showToast(error.message || "The pages couldn't be rearranged.");
    } finally {
      isBatchMutating = false;
      updateBatchControls();
    }
  }

  async function removeBatchPages(ids) {
    if (publishState || isPublishing || isAddingPage || isBatchMutating) {
      showToast("Finish publishing this book before changing its pages.");
      return false;
    }
    if (editingBatchPageId) {
      showToast("Save or cancel the page edit before changing pages.");
      return false;
    }
    const idsToRemove = new Set(ids);
    const removedEntries = batch.filter(function (entry) { return idsToRemove.has(entry.id); });
    if (!removedEntries.length) return false;
    const removedIds = removedEntries.map(function (entry) { return entry.id; });
    const nextBatch = batch.filter(function (entry) { return !idsToRemove.has(entry.id); });
    isBatchMutating = true;
    updateBatchControls();
    try {
      await persistBatchState(nextBatch, [], removedIds);
    } catch (error) {
      console.error("Could not remove the saved book page.", error);
      showToast(error.message || "The selected pages couldn't be removed from the book.");
      return false;
    } finally {
      isBatchMutating = false;
      updateBatchControls();
    }
    removedEntries.forEach(function (entry) {
      URL.revokeObjectURL(entry.previewUrl);
      selectedBatchPageIds.delete(entry.id);
    });
    batch.splice.apply(batch, [0, batch.length].concat(nextBatch));
    if (idsToRemove.has(selectedBatchPageId)) selectedBatchPageId = "";
    renderBatchStrip();
    if (batch.length) updateBatchControls();
    else setPageSelectionMode(false);
    return true;
  }

  function removeBatchPage(id) {
    return removeBatchPages([id]);
  }

  function waitForEditorImages() {
    const images = [backgroundImage].concat(items.map(function (item) { return item.image || null; }))
      .filter(function (image) { return Boolean(image); });
    return Promise.all(images.map(function (image) {
      return new Promise(function (resolve, reject) {
        function cleanup() {
          window.clearTimeout(timeout);
          image.removeEventListener("load", onLoad);
          image.removeEventListener("error", onError);
        }
        function onLoad() {
          cleanup();
          resolve();
        }
        function onError() {
          cleanup();
          reject(new Error("A picture on this page couldn't be opened."));
        }
        if (image.complete) {
          if (image.naturalWidth > 0) resolve();
          else reject(new Error("A picture on this page couldn't be opened."));
          return;
        }
        const timeout = window.setTimeout(function () {
          cleanup();
          reject(new Error("A picture on this page took too long to open."));
        }, 15000);
        image.addEventListener("load", onLoad);
        image.addEventListener("error", onError);
      });
    }));
  }

  async function persistEditingBatchPage(id) {
    const entry = batch.find(function (page) { return page.id === id; });
    if (!entry) throw new Error("This book page is no longer available.");
    await waitForEditorImages();
    const snapshot = createEditorHistorySnapshot();
    const blob = await canvasToBlob();
    const previewUrl = URL.createObjectURL(blob);
    const updatedEntry = Object.assign({}, entry, { blob: blob, previewUrl: previewUrl, snapshot: snapshot });
    try {
      await persistBatchState(batch, [updatedEntry], []);
    } catch (error) {
      URL.revokeObjectURL(previewUrl);
      throw error;
    }
    URL.revokeObjectURL(entry.previewUrl);
    Object.assign(entry, updatedEntry);
    return entry;
  }

  async function openBatchPageForEditing(id) {
    let entry = batch.find(function (page) { return page.id === id; });
    if (!entry || publishState || isAddingPage || editingBatchPageId === id) return;
    const previousEditingId = editingBatchPageId;
    finishInlineTextEdit();
    flushEditorHistory();
    if (!previousEditingId) {
      preBatchEditSnapshot = createEditorHistorySnapshot();
      const activePane = document.querySelector("[data-editor-pane].is-active");
      preBatchEditPane = activePane ? activePane.dataset.editorPane : "";
    }
    isAddingPage = true;
    updateBatchControls();
    window.clearTimeout(draftSaveTimer);
    draftSaveRevision += 1;
    try {
      if (previousEditingId) await persistEditingBatchPage(previousEditingId);
      else if (!await saveDraftImmediately()) throw new Error("The current page couldn't be saved before switching.");
      entry = batch.find(function (page) { return page.id === id; });
      if (!entry) throw new Error("This book page is no longer available.");
      editingBatchPageId = entry.id;
      renderBatchStrip();
      updateBatchControls();
      switchView("create");
      closeEditorToolsPanel();
      if (entry.snapshot) {
        applyEditorHistorySnapshot(entry.snapshot);
      } else {
        const imageData = await blobToDataUrl(entry.blob);
        const pageSnapshot = Object.assign({}, preBatchEditSnapshot, {
          backgroundColor: "#fffdf8",
          backgroundImageData: imageData,
          backgroundAssetId: "",
          backgroundAdjustments: { brightness: 100, contrast: 100, saturation: 100, blur: 0 },
          showGrid: false,
          snapToGrid: false,
          markerCount: 0,
          items: []
        });
        applyEditorHistorySnapshot(pageSnapshot);
      }
      await waitForEditorImages();
      drawCanvas(true);
      resetEditorHistory();
    } catch (error) {
      console.error("Could not open this book page in the editor.", error);
      if (previousEditingId) {
        editingBatchPageId = previousEditingId;
        const previousEntry = batch.find(function (page) { return page.id === previousEditingId; });
        if (previousEntry && previousEntry.snapshot) applyEditorHistorySnapshot(previousEntry.snapshot);
      } else {
        editingBatchPageId = "";
        if (preBatchEditSnapshot) applyEditorHistorySnapshot(preBatchEditSnapshot);
        if (preBatchEditPane) openEditorToolsPane(preBatchEditPane);
        preBatchEditSnapshot = null;
        preBatchEditPane = "";
      }
      renderBatchStrip();
      showToast(error.message || "This page couldn't be opened in the editor.");
    } finally {
      isAddingPage = false;
      updateBatchControls();
    }
  }

  function cancelBatchPageEdit() {
    if (!editingBatchPageId || isAddingPage) return;
    const previousSnapshot = preBatchEditSnapshot;
    const previousPane = preBatchEditPane;
    editingBatchPageId = "";
    preBatchEditSnapshot = null;
    preBatchEditPane = "";
    if (previousSnapshot) applyEditorHistorySnapshot(previousSnapshot);
    if (previousPane) openEditorToolsPane(previousPane);
    updateBatchControls();
    showToast("Page editing cancelled.");
  }

  function renderBatchThumb(entry, pageIndex) {
    const strip = document.getElementById("batchStrip");
    const index = Number.isInteger(pageIndex) ? pageIndex : batch.indexOf(entry);
    const label = "Page " + (index + 1);
    const card = document.createElement("div");
    card.className = "batch-page-card" + (editingBatchPageId === entry.id ? " is-active" : "");
    const preview = document.createElement("button");
    preview.type = "button";
    preview.className = "batch-thumb";
    preview.dataset.batchId = entry.id;
    preview.title = "Open " + label + " in the editor";
    preview.setAttribute("aria-label", "Open " + label + " in the editor");
    if (editingBatchPageId === entry.id) preview.setAttribute("aria-current", "page");
    const image = document.createElement("img");
    image.src = entry.previewUrl;
    image.alt = label;
    const selectionMark = document.createElement("span");
    selectionMark.className = "batch-thumb-selection";
    selectionMark.setAttribute("aria-hidden", "true");
    selectionMark.innerHTML = '<i class="ri-checkbox-blank-circle-line"></i>';
    const number = document.createElement("span");
    number.className = "batch-thumb-number";
    number.setAttribute("aria-hidden", "true");
    number.textContent = label;
    preview.append(image, selectionMark, number);
    preview.addEventListener("click", function () {
      if (pageSelectionMode) {
        toggleBatchPageSelection(entry.id);
        return;
      }
      selectedBatchPageId = entry.id;
      openBatchPageForEditing(entry.id);
    });
    const activeBadge = document.createElement("span");
    activeBadge.className = "batch-thumb-active";
    activeBadge.textContent = "OPEN";
    activeBadge.hidden = editingBatchPageId !== entry.id;
    const actions = document.createElement("button");
    actions.type = "button";
    actions.className = "batch-thumb-actions";
    actions.title = "Options for " + label;
    actions.setAttribute("aria-label", "Options for " + label);
    actions.innerHTML = '<i class="ri-more-2-fill" aria-hidden="true"></i>';
    actions.addEventListener("click", function (event) {
      event.stopPropagation();
      selectedBatchPageId = entry.id;
      updateBatchPageActions();
      document.getElementById("batchPageActionsDialog").showModal();
    });
    card.append(preview, actions, activeBadge);
    strip.appendChild(card);
  }

  async function clearBatch(additionalRemovedIds) {
    await persistBatchState([], [], batch.map(function (entry) { return entry.id; }), additionalRemovedIds);
    batch.forEach(function (entry) { URL.revokeObjectURL(entry.previewUrl); });
    batch.splice(0, batch.length);
    selectedBatchPageId = "";
    selectedBatchPageIds.clear();
    copiedBatchPage = null;
    pageSelectionMode = false;
    document.getElementById("createLayout").classList.remove("page-selection-mode");
    document.getElementById("pageSelectionToolbar").hidden = true;
    renderBatchStrip();
    updateBatchControls();
  }

  function loadScript(src, test, currentPromise) {
    if (test()) return Promise.resolve();
    if (currentPromise) return currentPromise;
    return new Promise(function (resolve, reject) {
      const script = document.createElement("script");
      script.src = src;
      script.async = true;
      script.onload = function () { test() ? resolve() : reject(new Error("The required library did not load correctly.")); };
      script.onerror = function () { reject(new Error("Could not load a required service. Check your internet connection and try again.")); };
      document.head.appendChild(script);
    });
  }

  async function loadPdfJs() {
    if (window.pdfjsLib) return window.pdfjsLib;
    if (!pdfScriptPromise) {
      pdfScriptPromise = loadScript("https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js", function () { return Boolean(window.pdfjsLib); });
    }
    await pdfScriptPromise;
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
    return window.pdfjsLib;
  }

  async function convertPdf(file) {
    if (!file || file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      showToast("Choose a PDF to add its pages.");
      return;
    }
    if (isAddingPage) {
      showToast("Your pages are getting ready. Just a moment.");
      return;
    }
    if (publishState) {
      showToast("Finish publishing this book before changing its pages.");
      return;
    }
    const input = document.getElementById("pdfInput");
    const uploadLabel = document.querySelector('label[for="pdfInput"]');
    isAddingPage = true;
    uploadLabel.classList.add("is-loading");
    uploadLabel.setAttribute("aria-busy", "true");
    updateBatchControls();
    try {
      showToast("Getting your PDF pages ready…");
      const pdfjs = await loadPdfJs();
      const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
      if (pdf.numPages > MAX_CONTENT_PAGES - batch.length) {
        throw new Error("This book can have up to 50 pages, including its front and back covers. Choose a smaller PDF.");
      }
      for (let index = 1; index <= pdf.numPages; index += 1) {
        const page = await pdf.getPage(index);
        const originalViewport = page.getViewport({ scale: 1 });
        const scale = Math.min(A4_WIDTH / originalViewport.width, A4_HEIGHT / originalViewport.height);
        const viewport = page.getViewport({ scale: scale });
        const pageCanvas = document.createElement("canvas");
        pageCanvas.width = A4_WIDTH;
        pageCanvas.height = A4_HEIGHT;
        const pageContext = pageCanvas.getContext("2d");
        pageContext.fillStyle = "#ffffff";
        pageContext.fillRect(0, 0, A4_WIDTH, A4_HEIGHT);
        pageContext.save();
        pageContext.translate((A4_WIDTH - viewport.width) / 2, (A4_HEIGHT - viewport.height) / 2);
        await page.render({ canvasContext: pageContext, viewport: viewport }).promise;
        pageContext.restore();
        const blob = await new Promise(function (resolve, reject) {
          pageCanvas.toBlob(function (result) { result ? resolve(result) : reject(new Error("A page couldn't be prepared. Please try again.")); }, "image/png");
        });
        let pageBlob = blob;
        if (pageBlob.size > MAX_PAGE_BYTES) {
          pageBlob = await new Promise(function (resolve, reject) {
            pageCanvas.toBlob(function (result) {
              if (result) resolve(result);
              else reject(new Error("A page couldn't be prepared. Please try again."));
            }, "image/jpeg", 0.9);
          });
        }
        if (pageBlob.size > 10 * 1024 * 1024) throw new Error("A page is too large to add. Try a smaller PDF.");
        await appendBatch(pageBlob, "Page " + (batch.length + 1));
      }
      showToast(pdf.numPages + (pdf.numPages === 1 ? " page was" : " pages were") + " added to your book.");
    } catch (error) {
      console.error("Could not convert the selected PDF.", error);
      const message = error.message && error.message.indexOf("This book can have up to 50 pages.") === 0
        ? error.message
        : error.message && error.message.indexOf("A page is too large") === 0
          ? error.message
          : "That PDF couldn't be opened. Check the file and try another one.";
      showToast(message);
    } finally {
      input.value = "";
      isAddingPage = false;
      uploadLabel.classList.remove("is-loading");
      uploadLabel.removeAttribute("aria-busy");
      updateBatchControls();
    }
  }

  function renderBackendStatus(error) {
    const status = document.getElementById("updateStatus");
    if (apiReady) {
      status.textContent = "Books are ready to sync · " + backendVersion;
      document.getElementById("authIntro").textContent = "Sign in to keep your books, reactions, and notifications together.";
      return;
    }
    status.textContent = backendVersion
      ? "A book update is needed before sign-in is ready"
      : "Sign-in is taking a short break";
    if (error) console.warn("Lagalag backend is not ready.", error);
    document.getElementById("authIntro").textContent = "You can keep making pages. Sign-in will be ready after the next app update.";
  }

  async function loadVersionInfo(force) {
    const cacheId = getApiCacheId("version-info", "catalog", "shared");
    const cached = await readApiCache(cacheId);
    if (cached && typeof cached === "object") versionInfo = Object.assign(versionInfo, cached);
    const activityId = beginNetworkActivity("Checking for updates…");
    try {
      const response = await fetch("./download/version.json", { cache: force ? "no-store" : "default" });
      if (!response.ok) throw new Error("Version catalog returned HTTP " + response.status + ".");
      const data = await response.json();
      versionInfo = Object.assign(versionInfo, data);
      await writeApiCache(cacheId, data);
    } catch (error) {
      console.warn("Could not load the version catalog.", error);
      if (force) showToast("Couldn't load the latest version details. Showing the saved version.");
    } finally {
      endNetworkActivity(activityId);
    }
    document.getElementById("appVersion").textContent =
      (androidVersionInfo && androidVersionInfo.versionName) || versionInfo.versionName || "1.0.0";
    document.getElementById("websiteVersion").textContent = versionInfo.appVersion || "1.0.0";
    if (!apiReady) {
      document.getElementById("updateStatus").textContent =
        "App " + ((androidVersionInfo && androidVersionInfo.versionName) || versionInfo.versionName || "1.0.0") +
        " · Website " + (versionInfo.appVersion || "1.0.0");
    }
    return versionInfo;
  }

  async function openCatalog() {
    const modal = document.getElementById("updatesDialog");
    modal.showModal();
    const list = document.getElementById("catalogList");
    list.replaceChildren();
    const loading = document.createElement("p");
    loading.className = "empty-message";
    loading.textContent = "Loading release notes…";
    list.appendChild(loading);
    await loadVersionInfo(true);
    const versionLabel = document.getElementById("catalogVersion");
    versionLabel.textContent = "App v" + (versionInfo.versionName || "1.0.0") + " · Website v" + (versionInfo.appVersion || "1.0.0");
    list.replaceChildren();
    const notes = String(versionInfo.siteChangeLog || versionInfo.changeLog || "").split(/\r?\n|;\s*/).filter(Boolean);
    if (!notes.length) {
      const empty = document.createElement("p");
      empty.className = "empty-message";
      empty.textContent = "No release notes are published yet.";
      list.appendChild(empty);
      return;
    }
    notes.forEach(function (note) {
      const entry = document.createElement("article");
      entry.className = "catalog-entry";
      const title = document.createElement("strong");
      title.textContent = "Release note";
      const copy = document.createElement("p");
      copy.textContent = note.replace(/^[•*-]\s*/, "");
      entry.append(title, copy);
      list.appendChild(entry);
    });
  }

  function openAuth(mode) {
    setAuthMode(mode || "login");
    document.getElementById("authDialog").showModal();
  }

  function setAuthMode(mode) {
    const isRegister = mode === "register";
    const isUpgrade = mode === "upgrade";
    document.getElementById("loginForm").hidden = mode !== "login";
    document.getElementById("registerForm").hidden = !isRegister;
    document.getElementById("upgradeForm").hidden = !isUpgrade;
    document.querySelector(".auth-tabs").hidden = isUpgrade;
    document.querySelectorAll(".auth-tab").forEach(function (tab) {
      tab.classList.toggle("active", tab.dataset.authMode === mode);
    });
    document.getElementById("authTitle").textContent = isUpgrade ? "Update your password" : isRegister ? "Make a little account" : "Welcome back";
    document.getElementById("loginMessage").textContent = "";
    document.getElementById("registerMessage").textContent = "";
    document.getElementById("upgradeMessage").textContent = "";
  }

  function setFormMessage(elementId, message, success) {
    const element = document.getElementById(elementId);
    element.textContent = message || "";
    element.classList.toggle("success", Boolean(success));
  }

  async function submitAuth(mode, form) {
    const isRegister = mode === "register";
    const messageId = isRegister ? "registerMessage" : "loginMessage";
    if (!apiReady) {
      setFormMessage(messageId, "Sign-in isn't ready yet. Your password hasn't been sent.");
      return;
    }
    const submit = form.querySelector('[type="submit"]');
    submit.disabled = true;
    submit.classList.add("is-loading");
    submit.setAttribute("aria-busy", "true");
    setFormMessage(messageId, "");
    try {
      const username = document.getElementById(isRegister ? "registerUsername" : "loginUsername").value.trim();
      const password = document.getElementById(isRegister ? "registerPassword" : "loginPassword").value;
      const payload = { mode: mode, username: username, password: password };
      if (isRegister) {
        payload.fullName = document.getElementById("registerFullName").value.trim();
        payload.email = document.getElementById("registerEmail").value.trim();
        payload.birthday = document.getElementById("registerBirthday").value;
        if (password.length < 12) throw new Error("Use at least 12 characters for a new password.");
      }
      const result = await apiRequest("auth", payload);
      if (!result.sessionToken || !result.user || !result.user.userId) {
        throw new Error("Your account couldn't be opened. Please try again.");
      }
      account = { sessionToken: result.sessionToken, user: result.user };
      saveAccount();
      settings.displayName = result.user.displayName || result.user.username;
      settings.privacy = fromApiPrivacy(result.user.defaultPrivacy);
      settings.sound = result.user.soundEnabled !== false;
      persistSettings();
      renderProfile();
      if (result.passwordUpgradeRequired) {
        form.reset();
        setAuthMode("upgrade");
        setFormMessage("upgradeMessage", "Your account is signed in. Choose a stronger password to continue.");
        return;
      }
      document.getElementById("authDialog").close();
      form.reset();
      await loadShelf();
      await loadNotifications();
      await loadFriendsFeed();
      if (pendingAndroidPushToken && androidPushReady) registerAndroidPushToken(pendingAndroidPushToken);
      maybeResumePendingPublish();
      showToast("Welcome, " + (result.user.displayName || result.user.username) + ".");
    } catch (error) {
      setFormMessage(messageId, error.message || "Sign-in failed.");
    } finally {
      submit.disabled = false;
      submit.classList.remove("is-loading");
      submit.setAttribute("aria-busy", "false");
    }
  }

  async function submitPasswordUpgrade(form) {
    const submit = form.querySelector('[type="submit"]');
    submit.disabled = true;
    submit.classList.add("is-loading");
    submit.setAttribute("aria-busy", "true");
    setFormMessage("upgradeMessage", "");
    try {
      await apiRequest("changePassword", {
        sessionToken: account.sessionToken,
        newPassword: document.getElementById("upgradePassword").value
      });
      form.reset();
      document.getElementById("authDialog").close();
      await loadShelf();
      await loadNotifications();
      await loadFriendsFeed();
      if (pendingAndroidPushToken && androidPushReady) registerAndroidPushToken(pendingAndroidPushToken);
      maybeResumePendingPublish();
      showToast("Your password was updated.");
    } catch (error) {
      setFormMessage("upgradeMessage", error.message || "Could not update your password.");
    } finally {
      submit.disabled = false;
      submit.classList.remove("is-loading");
      submit.setAttribute("aria-busy", "false");
    }
  }

  function renderNotifications() {
    const list = document.getElementById("notificationList");
    const badge = document.getElementById("notificationBadge");
    list.setAttribute("aria-busy", String(notificationsLoading));
    const unread = notifications.filter(function (item) { return !item.isRead; }).length;
    badge.hidden = unread === 0;
    badge.textContent = String(Math.min(unread, 99));
    list.replaceChildren();
    if (notificationsError) {
      const errorMessage = document.createElement("p");
      errorMessage.className = "empty-message";
      errorMessage.textContent = notificationsError;
      list.appendChild(errorMessage);
    }
    if (!account) {
      const empty = document.createElement("p");
      empty.className = "empty-message";
      empty.textContent = "Log in to see book reactions and friend updates.";
      list.appendChild(empty);
      return;
    }
    if (!notifications.length && !notificationsError) {
      const empty = document.createElement("p");
      empty.className = "empty-message";
      empty.textContent = notificationsLoading
        ? "Checking for new updates…"
        : "You're all caught up. New reactions and friend updates will appear here.";
      list.appendChild(empty);
      return;
    }
    notifications.forEach(function (item) {
      const card = document.createElement("article");
      card.className = "notification-item" + (item.isRead ? "" : " unread");
      const title = document.createElement("strong");
      title.textContent = item.title || "Notification";
      const message = document.createElement("p");
      message.textContent = item.message || "";
      const time = document.createElement("small");
      const timestamp = Date.parse(item.createdAt || "");
      time.textContent = Number.isFinite(timestamp) ? new Date(timestamp).toLocaleString() : "";
      card.append(title, message, time);
      list.appendChild(card);
    });
  }

  async function loadNotifications(refresh) {
    const requestId = ++notificationsRequestId;
    if (!account || !apiReady) {
      const scope = getApiCacheScope();
      const cacheId = getApiCacheId("notifications", "all", scope);
      const cached = await readApiCache(cacheId);
      if (requestId !== notificationsRequestId || scope !== getApiCacheScope()) return;
      notifications = cached && Array.isArray(cached.notifications) ? cached.notifications : [];
      notificationsLoading = false;
      notificationsError = "";
      renderNotifications();
      return;
    }
    const scope = getApiCacheScope();
    const cacheId = getApiCacheId("notifications", "all", scope);
    const cached = await readApiCache(cacheId);
    if (requestId !== notificationsRequestId || scope !== getApiCacheScope()) return;
    if (cached && Array.isArray(cached.notifications)) {
      notifications = cached.notifications;
      notificationsError = "";
    }
    if (!apiReady || refresh === false) {
      notificationsLoading = false;
      renderNotifications();
      return;
    }
    notificationsError = "";
    notificationsLoading = true;
    renderNotifications();
    try {
      const result = await apiRequest("getNotifications", { sessionToken: account.sessionToken });
      if (requestId !== notificationsRequestId || scope !== getApiCacheScope()) return;
      if (!result || !Array.isArray(result.notifications)) {
        throw new Error("The account service returned invalid notifications.");
      }
      await writeApiCache(cacheId, result);
      notifications = Array.isArray(result.notifications) ? result.notifications : [];
    } catch (error) {
      if (requestId === notificationsRequestId && scope === getApiCacheScope()) {
        notificationsError = error.message || "Could not load notifications.";
        console.error("Could not load notifications.", error);
      }
    } finally {
      if (requestId === notificationsRequestId) {
        notificationsLoading = false;
        renderNotifications();
      }
    }
  }

  async function markNotificationsRead() {
    if (!account || !apiReady) return;
    const button = document.getElementById("markNotificationsRead");
    button.disabled = true;
    button.classList.add("is-loading");
    button.setAttribute("aria-busy", "true");
    const previousNotifications = notifications;
    const sessionToken = account.sessionToken;
    notificationsRequestId += 1;
    notificationsLoading = false;
    notificationsError = "";
    notifications = notifications.map(function (item) { return Object.assign({}, item, { isRead: true }); });
    renderNotifications();
    try {
      await apiRequest("markNotificationsRead", { sessionToken: sessionToken });
      if (account && account.sessionToken === sessionToken) {
        await writeApiCache(getApiCacheId("notifications", "all"), {
          notifications: notifications,
          unreadCount: 0
        });
      }
    } catch (error) {
      if (account && account.sessionToken === sessionToken) {
        notifications = previousNotifications;
        notificationsError = error.message || "Could not mark notifications as read.";
        renderNotifications();
        console.error("Could not mark notifications as read.", error);
      }
    } finally {
      button.disabled = false;
      button.classList.remove("is-loading");
      button.removeAttribute("aria-busy");
    }
  }

  function blobToDataUrl(blob) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result)); };
      reader.onerror = function () { reject(new Error("Could not read one of the batch images.")); };
      reader.readAsDataURL(blob);
    });
  }

  function blobToArchiveJpeg(blob) {
    return new Promise(function (resolve, reject) {
      const sourceUrl = URL.createObjectURL(blob);
      const image = new Image();
      image.onload = function () {
        const pageCanvas = document.createElement("canvas");
        pageCanvas.width = A4_WIDTH;
        pageCanvas.height = A4_HEIGHT;
        const pageContext = pageCanvas.getContext("2d");
        pageContext.fillStyle = "#fff";
        pageContext.fillRect(0, 0, A4_WIDTH, A4_HEIGHT);
        pageContext.imageSmoothingEnabled = true;
        pageContext.imageSmoothingQuality = "high";
        pageContext.drawImage(image, 0, 0, A4_WIDTH, A4_HEIGHT);
        URL.revokeObjectURL(sourceUrl);
        pageCanvas.toBlob(function (jpeg) {
          if (!jpeg) {
            reject(new Error("The book file couldn't be prepared. Please try again."));
            return;
          }
          blobToDataUrl(jpeg).then(resolve, reject);
        }, "image/jpeg", 0.9);
      };
      image.onerror = function () {
        URL.revokeObjectURL(sourceUrl);
        reject(new Error("The book file couldn't be prepared. Please try again."));
      };
      image.src = sourceUrl;
    });
  }

  function getBookCreatorName() {
    const typed = document.getElementById("bookAuthor") && document.getElementById("bookAuthor").value.trim();
    if (typed) return typed;
    const user = account && account.user;
    return user && (user.displayName || user.username) || settings.displayName.trim() || "Lagalag ni Karl";
  }

  async function ensureCoverFonts() {
    try {
      await Promise.all([
        '700 80px "Playfair Display"', 'italic 500 40px "Playfair Display"', '600 40px "Playfair Display"',
        '700 20px "DM Sans"', '500 20px "DM Sans"'
      ].map(function (font) { return document.fonts.load(font); }));
    } catch (error) { /* system serif/sans fallback is fine */ }
  }

  function getCoverSubtitle() {
    const field = document.getElementById("bookSubtitle");
    return field ? field.value.trim() : "";
  }

  function setLetterSpacing(context, value) {
    if ("letterSpacing" in context) context.letterSpacing = value;
  }

  function wrapCoverText(context, text, maxWidth, maxLines) {
    const lines = [];
    String(text).trim().split(/\s+/).forEach(function (word) {
      const candidate = lines.length ? lines[lines.length - 1] + " " + word : word;
      if (lines.length && context.measureText(candidate).width > maxWidth) lines.push(word);
      else if (lines.length) lines[lines.length - 1] = candidate;
      else lines.push(word);
    });
    return lines.length > maxLines ? null : lines;
  }

  function paintMountainLayer(context, baseY, points, fill) {
    context.beginPath();
    context.moveTo(0, A4_HEIGHT);
    context.lineTo(0, baseY + points[0][1]);
    points.forEach(function (point, index) {
      const previous = index ? points[index - 1] : [0, points[0][1]];
      context.quadraticCurveTo((previous[0] + point[0]) / 2, baseY + Math.min(previous[1], point[1]) - 36, point[0], baseY + point[1]);
    });
    context.lineTo(A4_WIDTH, baseY + points[points.length - 1][1]);
    context.lineTo(A4_WIDTH, A4_HEIGHT);
    context.closePath();
    context.fillStyle = fill;
    context.fill();
  }

  function paintPineRow(context, y, color, startX, step, size) {
    context.fillStyle = color;
    for (let x = startX; x < A4_WIDTH + 40; x += step) {
      const scale = size * (0.75 + ((x * 13) % 7) / 14);
      context.beginPath();
      context.moveTo(x, y - scale * 1.9);
      context.lineTo(x + scale * 0.62, y);
      context.lineTo(x - scale * 0.62, y);
      context.closePath();
      context.fill();
    }
  }

  function canvasToPngBlob(canvas, message) {
    return new Promise(function (resolve, reject) {
      try {
        canvas.toBlob(function (blob) {
          if (blob) resolve(blob);
          else reject(new Error(message));
        }, "image/png");
      } catch (error) { reject(error); }
    });
  }

  function getBookThemePalette(category) {
    const value = category || document.getElementById("bookCategory").value || "General";
    return BOOK_THEME_PALETTES[String(value).toLowerCase()] || BOOK_THEME_PALETTES.general;
  }

  function paintCoverDetails(context, palette) {
    context.save();
    context.globalAlpha = .1;
    context.strokeStyle = palette.accent;
    context.lineWidth = 3;
    [[132, 562, -1], [A4_WIDTH - 132, A4_HEIGHT - 562, 1]].forEach(function (corner) {
      for (let index = 0; index < 4; index += 1) {
        context.beginPath();
        context.arc(corner[0], corner[1], 72 + index * 27, corner[2] < 0 ? -.95 : Math.PI - .95, corner[2] < 0 ? .95 : Math.PI + .95);
        context.stroke();
      }
    });
    context.restore();
  }

  function paintThemeIcon(context, motif, cx, cy, size, color) {
    const r = size / 2;
    context.save();
    context.strokeStyle = color;
    context.fillStyle = color;
    context.lineWidth = Math.max(4, size * .055);
    context.lineCap = "round";
    context.lineJoin = "round";
    if (motif === "compass") {
      context.beginPath();
      context.arc(cx, cy, r * .68, 0, Math.PI * 2);
      context.stroke();
      context.beginPath();
      context.moveTo(cx, cy - r * .48);
      context.lineTo(cx + r * .2, cy + r * .08);
      context.lineTo(cx, cy + r * .32);
      context.lineTo(cx - r * .2, cy + r * .08);
      context.closePath();
      context.fill();
    } else if (motif === "plate") {
      context.beginPath();
      context.arc(cx, cy, r * .67, 0, Math.PI * 2);
      context.arc(cx, cy, r * .48, 0, Math.PI * 2);
      context.stroke();
      context.beginPath();
      context.moveTo(cx - r * .92, cy - r * .5);
      context.lineTo(cx - r * .92, cy + r * .5);
      context.moveTo(cx - r * 1.04, cy - r * .5);
      context.lineTo(cx - r * 1.04, cy - r * .12);
      context.moveTo(cx - r * .8, cy - r * .5);
      context.lineTo(cx - r * .8, cy - r * .12);
      context.moveTo(cx + r * .92, cy - r * .5);
      context.lineTo(cx + r * .92, cy + r * .5);
      context.stroke();
    } else if (motif === "home") {
      context.beginPath();
      context.moveTo(cx - r * .76, cy - r * .05);
      context.lineTo(cx, cy - r * .72);
      context.lineTo(cx + r * .76, cy - r * .05);
      context.lineTo(cx + r * .58, cy - r * .05);
      context.lineTo(cx + r * .58, cy + r * .62);
      context.lineTo(cx - r * .58, cy + r * .62);
      context.lineTo(cx - r * .58, cy - r * .05);
      context.stroke();
      context.beginPath();
      context.moveTo(cx, cy + r * .46);
      context.bezierCurveTo(cx - r * .78, cy - r * .04, cx - r * .36, cy - r * .42, cx, cy - r * .12);
      context.bezierCurveTo(cx + r * .36, cy - r * .42, cx + r * .78, cy - r * .04, cx, cy + r * .46);
      context.stroke();
    } else if (motif === "leaf") {
      context.beginPath();
      context.moveTo(cx - r * .65, cy + r * .55);
      context.bezierCurveTo(cx - r * .78, cy - r * .48, cx + r * .1, cy - r * .83, cx + r * .7, cy - r * .7);
      context.bezierCurveTo(cx + r * .78, cy + r * .15, cx + r * .32, cy + r * .73, cx - r * .65, cy + r * .55);
      context.moveTo(cx - r * .52, cy + r * .45);
      context.quadraticCurveTo(cx, cy - r * .04, cx + r * .57, cy - r * .54);
      context.stroke();
    } else if (motif === "sun") {
      context.beginPath();
      context.arc(cx, cy, r * .35, 0, Math.PI * 2);
      context.stroke();
      for (let ray = 0; ray < 8; ray += 1) {
        const angle = ray * Math.PI / 4;
        context.beginPath();
        context.moveTo(cx + Math.cos(angle) * r * .58, cy + Math.sin(angle) * r * .58);
        context.lineTo(cx + Math.cos(angle) * r * .83, cy + Math.sin(angle) * r * .83);
        context.stroke();
      }
    } else if (motif === "mountain") {
      context.beginPath();
      context.moveTo(cx - r * .86, cy + r * .58);
      context.lineTo(cx - r * .22, cy - r * .42);
      context.lineTo(cx + r * .08, cy + r * .05);
      context.lineTo(cx + r * .36, cy - r * .3);
      context.lineTo(cx + r * .86, cy + r * .58);
      context.closePath();
      context.stroke();
    } else if (motif === "city") {
      context.strokeRect(cx - r * .8, cy - r * .15, r * .42, r * .8);
      context.strokeRect(cx - r * .25, cy - r * .72, r * .5, r * 1.37);
      context.strokeRect(cx + r * .37, cy - r * .38, r * .43, r * 1.03);
      context.beginPath();
      [-.1, .2, .5].forEach(function (offset) {
        context.moveTo(cx + r * offset, cy - r * .48);
        context.lineTo(cx + r * offset, cy + r * .48);
      });
      context.stroke();
    } else if (motif === "culture") {
      context.beginPath();
      context.moveTo(cx - r * .8, cy + r * .58);
      context.lineTo(cx + r * .8, cy + r * .58);
      context.moveTo(cx - r * .67, cy - r * .18);
      context.lineTo(cx + r * .67, cy - r * .18);
      context.moveTo(cx - r * .8, cy - r * .18);
      context.lineTo(cx, cy - r * .7);
      context.lineTo(cx + r * .8, cy - r * .18);
      [-.52, -.18, .18, .52].forEach(function (offset) {
        context.moveTo(cx + r * offset, cy - r * .12);
        context.lineTo(cx + r * offset, cy + r * .52);
      });
      context.stroke();
    } else if (motif === "wave") {
      for (let row = -1; row <= 1; row += 1) {
        const y = cy + row * r * .4;
        context.beginPath();
        context.moveTo(cx - r * .83, y);
        context.bezierCurveTo(cx - r * .38, y - r * .34, cx - r * .08, y + r * .34, cx + r * .3, y);
        context.bezierCurveTo(cx + r * .55, y - r * .22, cx + r * .7, y - r * .2, cx + r * .83, y - r * .08);
        context.stroke();
      }
    } else if (motif === "star") {
      context.beginPath();
      for (let point = 0; point < 8; point += 1) {
        const angle = point * Math.PI / 4 - Math.PI / 2;
        const radius = point % 2 === 0 ? r * .82 : r * .22;
        const x = cx + Math.cos(angle) * radius;
        const y = cy + Math.sin(angle) * radius;
        if (point === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      }
      context.closePath();
      context.stroke();
    } else if (motif === "wellness") {
      context.beginPath();
      context.moveTo(cx, cy + r * .65);
      context.bezierCurveTo(cx - r * 1.05, cy - r * .08, cx - r * .38, cy - r * .75, cx, cy - r * .24);
      context.bezierCurveTo(cx + r * .38, cy - r * .75, cx + r * 1.05, cy - r * .08, cx, cy + r * .65);
      context.moveTo(cx - r * .58, cy + r * .08);
      context.lineTo(cx - r * .2, cy + r * .08);
      context.lineTo(cx, cy - r * .16);
      context.lineTo(cx + r * .18, cy + r * .28);
      context.lineTo(cx + r * .38, cy + r * .08);
      context.lineTo(cx + r * .58, cy + r * .08);
      context.stroke();
    } else {
      context.beginPath();
      context.moveTo(cx, cy - r * .68);
      context.bezierCurveTo(cx - r * .46, cy - r * .84, cx - r * .78, cy - r * .84, cx - r * .82, cy - r * .61);
      context.lineTo(cx - r * .82, cy + r * .58);
      context.bezierCurveTo(cx - r * .48, cy + r * .34, cx - r * .2, cy + r * .4, cx, cy + r * .58);
      context.bezierCurveTo(cx + r * .2, cy + r * .4, cx + r * .48, cy + r * .34, cx + r * .82, cy + r * .58);
      context.lineTo(cx + r * .82, cy - r * .61);
      context.bezierCurveTo(cx + r * .78, cy - r * .84, cx + r * .46, cy - r * .84, cx, cy - r * .68);
      context.moveTo(cx, cy - r * .68);
      context.lineTo(cx, cy + r * .58);
      context.stroke();
    }
    context.restore();
  }

  function paintFrontCover(context, title, creator, publishedAt, subtitle, category) {
    const W = A4_WIDTH, H = A4_HEIGHT, cx = W / 2;
    const palette = getBookThemePalette(category);
    context.fillStyle = palette.primary;
    context.fillRect(0, 0, W, H);
    paintCoverDetails(context, palette);
    context.strokeStyle = "rgba(255,255,255,.34)";
    context.lineWidth = 3;
    context.strokeRect(52, 52, W - 104, H - 104);
    context.textAlign = "center";
    context.textBaseline = "alphabetic";
    paintThemeIcon(context, palette.motif, cx, 194, 86, "rgba(255,253,248,.76)");
    context.fillStyle = "#fffdf8";
    context.font = '700 25px "DM Sans", sans-serif';
    setLetterSpacing(context, "7px");
    context.fillText("LAGALAG NI KARL", cx, 292);
    context.fillStyle = "rgba(255,253,248,.72)";
    context.font = '600 15px "DM Sans", sans-serif';
    setLetterSpacing(context, "5px");
    context.fillText("ARCHERSTUDIO", cx, 326);
    setLetterSpacing(context, "0px");

    const cleanTitle = String(title).trim() || "Untitled book";
    let size = 112, lines = null;
    while (size >= 58) {
      context.font = '700 ' + size + 'px "Playfair Display", Georgia, serif';
      lines = wrapCoverText(context, cleanTitle, 930, 3);
      if (lines) break;
      size -= 6;
    }
    if (!lines) lines = wrapCoverText(context, cleanTitle, 930, 5) || [cleanTitle];
    context.fillStyle = "#fffdf8";
    context.font = '700 ' + size + 'px "Playfair Display", Georgia, serif';
    const lineHeight = size * 1.13;
    const titleTop = 760 - (lines.length - 1) * lineHeight / 2;
    lines.forEach(function (line, index) { context.fillText(line, cx, titleTop + index * lineHeight, 960); });

    const categoryLabel = String(category || document.getElementById("bookCategory").value).toUpperCase();
    context.fillStyle = palette.light;
    drawRoundedRect(context, cx - 145, 1004, 290, 54, 27);
    context.fill();
    context.fillStyle = palette.dark;
    context.font = '700 19px "DM Sans", sans-serif';
    setLetterSpacing(context, "3px");
    context.fillText(categoryLabel, cx, 1039, 270);
    setLetterSpacing(context, "0px");
    if (subtitle) {
      context.fillStyle = "rgba(255,253,248,.86)";
      context.font = 'italic 500 34px "Playfair Display", Georgia, serif';
      context.fillText(subtitle, cx, 1150, 900);
    }

    context.fillStyle = "rgba(255,253,248,.72)";
    context.font = '600 16px "DM Sans", sans-serif';
    setLetterSpacing(context, "5px");
    context.fillText("WRITTEN BY", cx, 1420);
    setLetterSpacing(context, "0px");
    context.fillStyle = "#fffdf8";
    context.font = '600 44px "Playfair Display", Georgia, serif';
    context.fillText(creator, cx, 1482, 900);
    context.fillStyle = "rgba(255,253,248,.78)";
    context.font = '600 18px "DM Sans", sans-serif';
    context.fillText("PUBLISHED  ·  " + publishedAt.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" }), cx, 1570, 900);
  }

  function paintBackCover(context, title, creator, publishedAt, subtitle, category) {
    const W = A4_WIDTH, H = A4_HEIGHT, cx = W / 2;
    const palette = getBookThemePalette(category);
    context.fillStyle = palette.dark;
    context.fillRect(0, 0, W, H);
    paintCoverDetails(context, palette);
    context.strokeStyle = "rgba(255,255,255,.34)";
    context.lineWidth = 3;
    context.strokeRect(52, 52, W - 104, H - 104);
    context.textAlign = "center";
    context.textBaseline = "alphabetic";
    paintThemeIcon(context, palette.motif, cx, 224, 86, "rgba(255,253,248,.72)");
    context.fillStyle = "#fffdf8";
    context.font = '700 27px "DM Sans", sans-serif';
    setLetterSpacing(context, "6px");
    context.fillText("THE JOURNEY CONTINUES", cx, 430, 980);
    setLetterSpacing(context, "0px");

    context.fillStyle = palette.light;
    context.font = '700 74px "Playfair Display", Georgia, serif';
    const cleanTitle = String(title).trim() || "Untitled book";
    const lines = wrapCoverText(context, cleanTitle, 900, 3) || [cleanTitle];
    lines.forEach(function (line, index) { context.fillText(line, cx, 650 + index * 88, 940); });
    if (subtitle) {
      context.fillStyle = "rgba(255,253,248,.78)";
      context.font = 'italic 500 34px "Playfair Display", Georgia, serif';
      context.fillText(subtitle, cx, 980, 900);
    }
    context.strokeStyle = palette.accent;
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(cx - 120, 1100);
    context.lineTo(cx + 120, 1100);
    context.stroke();
    context.fillStyle = "#fffdf8";
    context.font = '600 40px "Playfair Display", Georgia, serif';
    context.fillText(creator, cx, 1210, 900);
    context.fillStyle = "rgba(255,253,248,.76)";
    context.font = '500 19px "DM Sans", sans-serif';
    context.fillText("Published " + publishedAt.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" }), cx, 1290, 900);
    context.fillStyle = "rgba(255,253,248,.72)";
    context.font = '600 18px "DM Sans", sans-serif';
    setLetterSpacing(context, "5px");
    context.fillText("LAGALAG NI KARL  ·  ARCHERSTUDIO", cx, 1570, 980);
    setLetterSpacing(context, "0px");
  }

  async function renderCover(kind, title, creator, publishedAt, subtitle, category) {
    await ensureCoverFonts();
    const canvasElement = document.createElement("canvas");
    canvasElement.width = A4_WIDTH;
    canvasElement.height = A4_HEIGHT;
    const context = canvasElement.getContext("2d");
    const label = kind === "front" ? "front" : "back";
    if (!context) throw new Error("The " + label + " cover couldn't be prepared. Please try again.");
    const paint = kind === "front" ? paintFrontCover : paintBackCover;
    paint(context, title, creator, publishedAt, subtitle === undefined ? getCoverSubtitle() : subtitle, category);
    return canvasToPngBlob(canvasElement, "The " + label + " cover couldn't be prepared. Please try again.");
  }

  function createBookFrontCover(title, creator, publishedAt, subtitle, category) {
    return renderCover("front", title, creator, publishedAt, subtitle, category);
  }

  function createBookBackCover(title, creator, publishedAt, subtitle, category) {
    return renderCover("back", title, creator, publishedAt, subtitle, category);
  }

  function createBackCoverSpacer() {
    const blankPage = document.createElement("canvas");
    blankPage.width = A4_WIDTH;
    blankPage.height = A4_HEIGHT;
    const context = blankPage.getContext("2d");
    if (!context) throw new Error("The blank page before the back cover couldn't be prepared.");
    context.fillStyle = "#fffdf8";
    context.fillRect(0, 0, A4_WIDTH, A4_HEIGHT);
    return canvasToPngBlob(blankPage, "The blank page before the back cover couldn't be prepared.");
  }

  async function createArchivePdf(pages, compressImages) {
    const JsPdf = window.jspdf && window.jspdf.jsPDF;
    if (!JsPdf) throw new Error("The book file couldn't be prepared. Refresh the page and try again.");
    const pdf = new JsPdf({ orientation: "portrait", unit: "mm", format: "a4", compress: true });
    for (let index = 0; index < pages.length; index += 1) {
      if (index > 0) pdf.addPage("a4", "portrait");
      const dataUrl = compressImages && pages[index].blob.type !== "image/jpeg"
        ? await blobToArchiveJpeg(pages[index].blob)
        : await blobToDataUrl(pages[index].blob);
      pdf.addImage(dataUrl, dataUrl.indexOf("data:image/jpeg") === 0 ? "JPEG" : "PNG", 0, 0, 210, 297);
    }
    return pdf.output("blob");
  }

  async function createPendingPublishState(title) {
    const uploadId = "UP_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 12);
    const creator = getBookCreatorName();
    const publishedAt = new Date();
    const subtitle = getCoverSubtitle();
    const category = document.getElementById("bookCategory").value;
    const frontRecordId = BOOK_UPLOAD_COVER_PREFIX + uploadId + ":front";
    const backRecordId = BOOK_UPLOAD_COVER_PREFIX + uploadId + ":back";
    const spacerRecordId = batch.length % 2 === 1
      ? BOOK_UPLOAD_SPACER_PREFIX + uploadId + ":before-back"
      : "";
    const pages = [{
      name: "Front cover",
      recordId: frontRecordId,
      blob: null
    }].concat(batch.map(function (entry) {
      return {
        name: entry.name,
        recordId: BOOK_BATCH_RECORD_PREFIX + entry.id,
        blob: entry.blob
      };
    }), spacerRecordId ? [{
      name: "Blank page",
      recordId: spacerRecordId,
      blob: null
    }] : [], [{
      name: "Back cover",
      recordId: backRecordId,
      blob: null
    }]);
    const userId = String(account.user.userId || "");
    if (!userId) throw new Error("Your account details couldn't be verified for this upload. Please sign in again.");
    const state = {
      uploadId: uploadId,
      ownerId: userId,
      ownerUsername: String(account.user.username || ""),
      title: title,
      creator: creator,
      subtitle: subtitle,
      publishedAt: publishedAt.toISOString(),
      category: category,
      privacy: toApiPrivacy(document.getElementById("publishPrivacy").value),
      stage: "preparing",
      bookId: "",
      shareUrlSuffix: "",
      nextPage: 0,
      archiveRecordId: BOOK_UPLOAD_ARCHIVE_PREFIX + uploadId,
      archiveBlob: null,
      pages: pages
    };
    await persistPublishState(state);
    publishState = state;
    updateBatchControls();

    const frontCover = await createBookFrontCover(title, creator, publishedAt, subtitle, category);
    const backCover = await createBookBackCover(title, creator, publishedAt, subtitle, category);
    pages[0].blob = frontCover;
    pages[pages.length - 1].blob = backCover;
    const records = [
      { id: frontRecordId, blob: frontCover },
      { id: backRecordId, blob: backCover }
    ];
    if (spacerRecordId) {
      const spacerPage = pages.find(function (page) { return page.recordId === spacerRecordId; });
      if (!spacerPage) throw new Error("The blank page before the back cover couldn't be placed.");
      spacerPage.blob = await createBackCoverSpacer();
      records.push({ id: spacerRecordId, blob: spacerPage.blob });
    }
    await persistPublishState(state, records);
    return state;
  }

  async function persistPendingPublishCovers() {
    const covers = publishState.pages.filter(function (page) {
      return page.recordId.indexOf(BOOK_UPLOAD_COVER_PREFIX) === 0;
    });
    if (covers.length !== 2) {
      throw new Error("The book covers couldn't be restored. Keep this page open and try again.");
    }
    const publishedAt = new Date(publishState.publishedAt);
    if (!Number.isFinite(publishedAt.getTime())) throw new Error("The saved cover date is invalid.");
    for (const page of covers) {
      if (page.blob instanceof Blob) continue;
      const isFrontCover = page.recordId.slice(-6) === ":front";
      const makeCover = isFrontCover ? createBookFrontCover : createBookBackCover;
      page.blob = await makeCover(
        publishState.title,
        publishState.creator,
        publishedAt,
        publishState.subtitle,
        publishState.category
      );
    }
    await persistPublishState(publishState, covers.map(function (page) {
      return { id: page.recordId, blob: page.blob };
    }));
  }

  async function persistPendingPublishSpacer() {
    const spacer = publishState.pages.find(function (page) {
      return page.recordId.indexOf(BOOK_UPLOAD_SPACER_PREFIX) === 0;
    });
    if (!spacer || spacer.blob instanceof Blob) return;
    spacer.blob = await createBackCoverSpacer();
    await persistPublishState(publishState, [{ id: spacer.recordId, blob: spacer.blob }]);
  }

  async function preparePublishArchive() {
    if (!publishState) throw new Error("The saved upload details couldn't be found.");
    await persistPendingPublishCovers();
    await persistPendingPublishSpacer();
    let archiveBlob = publishState.archiveBlob;
    let pdfDataUrl = archiveBlob ? await blobToDataUrl(archiveBlob) : "";
    if (!archiveBlob || pdfDataUrl.length > MAX_PDF_DATA_URL_BYTES) {
      setPublishProgress("Preparing the PDF archive…", true);
      archiveBlob = await createArchivePdf(publishState.pages, false);
      pdfDataUrl = await blobToDataUrl(archiveBlob);
      if (pdfDataUrl.length > MAX_PDF_DATA_URL_BYTES) {
        archiveBlob = await createArchivePdf(publishState.pages, true);
        pdfDataUrl = await blobToDataUrl(archiveBlob);
      }
      if (pdfDataUrl.length > MAX_PDF_DATA_URL_BYTES) {
        throw new Error("This book's archive is too large to send at once. Try making two smaller books.");
      }
      publishState.archiveBlob = archiveBlob;
      publishState.stage = "archive";
      await persistPublishState(publishState, [{ id: publishState.archiveRecordId, blob: archiveBlob }]);
    }
    return pdfDataUrl;
  }

  async function completePendingPublish() {
    if (!publishState || publishState.stage !== "complete") return;
    const completed = publishState;
    await clearBatch(pendingPublishCleanupIds(completed));
    publishState = null;
    isPublishing = false;
    publishProgressMessage = "";
    publishProgressIndeterminate = false;
    updateBatchControls();

    try {
      await loadShelf();
    } catch (error) {
      console.error("The book was published, but the bookshelf couldn't be refreshed.", error);
    }
    const shareUrl = new URL(location.href);
    shareUrl.hash = "";
    shareUrl.searchParams.set("book", completed.bookId);
    shareUrl.searchParams.set("focus", "1");
    if (completed.shareUrlSuffix) {
      const shareParams = new URLSearchParams(completed.shareUrlSuffix.replace(/^\?/, ""));
      if (shareParams.has("token")) shareUrl.searchParams.set("token", shareParams.get("token"));
    }
    let copied = false;
    if (isAndroidApp() || (navigator.clipboard && navigator.clipboard.writeText)) {
      try {
        await copyTextToClipboard(shareUrl.toString());
        copied = true;
      } catch (error) {
        console.error("The published book's sharing link couldn't be copied.", error);
      }
    }
    if (copied) showToast("Your book is ready. Its sharing link is copied.");
    else showToast("Your book is ready.");
    switchView("book");
  }

  function maybeResumePendingPublish() {
    if (!batchRestoreComplete || !backendCheckComplete || !publishState ||
        isPublishing || pendingPublishResumeStarted) return;
    if (!account) {
      setPublishProgress("Upload saved · sign in to continue.", false);
      return;
    }
    if (String(account.user.userId || "") !== publishState.ownerId) {
      setPublishProgress("Upload saved · sign in as @" + (publishState.ownerUsername || "the original account") + " to continue.", false);
      return;
    }
    if (!apiReady) {
      setPublishProgress("Upload saved · the account service is unavailable. Continue when it is back online.", false);
      return;
    }
    if (!publishState.bookId && !resumableUploadsReady) {
      setPublishProgress("Upload saved · update the publishing service to resume safely.", false);
      return;
    }
    pendingPublishResumeStarted = true;
    setPublishProgress(publishState.stage === "complete" ? "Book uploaded · clearing saved files…" : "Resuming your book upload…", false);
    window.setTimeout(function () {
      pendingPublishResumeStarted = false;
      if (publishState && !isPublishing) publishBook();
    }, 0);
  }

  async function publishBook() {
    if (editingBatchPageId) {
      showToast("Save or cancel the page edit before publishing.");
      return;
    }
    if (!batch.length && !publishState) return;
    if (isPublishing) return;
    if (!apiReady) {
      showToast(navigator.onLine
        ? "The publishing service isn't ready. Please try again later."
        : "You're offline. Reconnect to publish your book.");
      return;
    }
    if (!account) {
      openAuth("login");
      showToast("Log in before publishing a book.");
      return;
    }
    if (publishState && String(account.user.userId || "") !== publishState.ownerId) {
      showToast("Sign in as @" + (publishState.ownerUsername || "the original account") + " to continue this upload.");
      return;
    }
    if ((!publishState || !publishState.bookId) && !resumableUploadsReady) {
      showToast("Book uploads need a publishing-service update before they can be safely resumed. Please try again after the service is updated.");
      return;
    }
    const title = publishState ? publishState.title : document.getElementById("bookTitle").value.trim();
    if (!publishState && !title) {
      showToast("Give your book a title first.");
      document.getElementById("bookTitle").focus();
      return;
    }
    const button = document.getElementById("publishBook");
    button.disabled = true;
    button.classList.add("is-loading");
    button.setAttribute("aria-busy", "true");
    isPublishing = true;
    setPublishProgress(publishState ? "Resuming your book upload…" : "Preparing your book for upload…", !publishState);
    updateBatchControls();
    try {
      if (!publishState) {
        publishState = await createPendingPublishState(title);
        updateBatchControls();
      }
      if (publishState.stage === "complete") {
        await completePendingPublish();
        return;
      }
      if (!publishState.bookId) {
        const pdfDataUrl = await preparePublishArchive();
        setPublishProgress("Uploading file 1 of " + (publishState.pages.length + 1) + ": PDF archive…", false);
        const archive = await apiRequest("createBookBatch", {
          sessionToken: account.sessionToken,
          uploadId: publishState.uploadId,
          title: publishState.title,
          category: publishState.category,
          privacy: publishState.privacy,
          pdfDataUrl: pdfDataUrl,
          pages: []
        });
        if (!archive.bookId) throw new Error("Your book file couldn't be saved. Please try again.");
        publishState.bookId = archive.bookId;
        publishState.shareUrlSuffix = archive.shareUrlSuffix || "";
        publishState.stage = "pages";
        await persistPublishState(publishState, [], [publishState.archiveRecordId]);
        publishState.archiveBlob = null;
        updateBatchControls();
      }
      const pagesToPublish = publishState.pages;
      while (publishState.nextPage < pagesToPublish.length) {
        const start = publishState.nextPage;
        const end = Math.min(start + PAGE_CHUNK_SIZE, pagesToPublish.length);
        const pages = [];
        const lastIndex = end - 1;
        setPublishProgress(
          "Uploading file " + (start + 2) + " of " + (pagesToPublish.length + 1) + ": " +
            pagesToPublish[start].name + (lastIndex > start ? " +" + (lastIndex - start) + " more" : ""),
          false
        );
        for (let index = start; index < end; index += 1) {
          pages.push({
            pageNumber: index + 1,
            dataUrl: await blobToDataUrl(pagesToPublish[index].blob)
          });
        }
        await apiRequest("createBookBatch", {
          sessionToken: account.sessionToken,
          existingBookId: publishState.bookId,
          pages: pages
        });
        publishState.nextPage = end;
        await persistPublishState(publishState);
        updateBatchControls();
      }
      publishState.stage = "complete";
      publishState.nextPage = pagesToPublish.length;
      await persistPublishState(publishState);
      setPublishProgress("All " + (pagesToPublish.length + 1) + " files uploaded · clearing saved files…", false);
      await completePendingPublish();
    } catch (error) {
      console.error("Could not publish this book.", error);
      if (publishState) {
        const pages = publishState.pages.length;
        const completed = publishState.bookId ? 1 + publishState.nextPage : 0;
        const total = pages + 1;
        setPublishProgress(
          publishState.stage === "complete"
            ? "Book uploaded · local cleanup is waiting. Tap Continue to finish."
            : "Upload paused · " + completed + " of " + total + " files uploaded. Tap Continue to resume.",
          false
        );
      }
      showToast(error.message || "Your book couldn't be published. Please try again.");
    } finally {
      isPublishing = false;
      publishProgressIndeterminate = false;
      updateBatchControls();
      button.classList.remove("is-loading");
      button.setAttribute("aria-busy", "false");
      if (!publishState) {
        publishProgressMessage = "";
        renderNetworkActivity();
      }
    }
  }

  document.addEventListener("click", function (event) {
    const viewButton = event.target.closest("[data-view]");
    if (viewButton) {
      event.preventDefault();
      switchView(viewButton.dataset.view);
      return;
    }
    const bookTile = event.target.closest("[data-book-id]");
    if (bookTile && !bookTile.hasAttribute("aria-busy")) openBook(bookTile.dataset.bookId, false, "", bookTile);
  });

  document.getElementById("profileShortcut").addEventListener("click", function () { switchView("more"); });
  document.getElementById("bookFilter").addEventListener("change", function () {
    hasManuallyChosenShelfFilter = true;
    renderFilteredBooks();
  });
  document.querySelectorAll(".template-choice").forEach(function (button) {
    button.addEventListener("click", function () {
      runWithButtonLoading(button, function () { return applyTemplate(button.dataset.template); });
    });
  });
  document.getElementById("travelStampDate").value = localDateValue(new Date());
  document.getElementById("sidebarToggle").addEventListener("click", function () {
    setSidebarCollapsed(!document.body.classList.contains("sidebar-collapsed"), true);
  });
  document.getElementById("undoEditor").addEventListener("click", undoEditorChange);
  document.getElementById("redoEditor").addEventListener("click", redoEditorChange);
  document.addEventListener("keydown", handleEditorShortcut);
  document.getElementById("useCurrentLocation").addEventListener("click", useCurrentLocation);
  document.getElementById("createTravelStamp").addEventListener("click", function (event) {
    runWithButtonLoading(event.currentTarget, createTravelStamp);
  });
  document.getElementById("pageFlipSoundInput").addEventListener("change", function (event) {
    const file = event.target.files && event.target.files[0];
    event.target.value = "";
    saveCustomPageTurnSound(file);
  });
  document.getElementById("removePageFlipSound").addEventListener("click", async function (event) {
    const button = event.currentTarget;
    button.disabled = true;
    button.classList.add("is-loading");
    try {
      await deletePhotoData([CUSTOM_PAGE_TURN_SOUND_ID]);
      customPageTurnAudio = null;
      document.getElementById("pageFlipSoundStatus").textContent = "Using the built-in page-turn sound.";
      button.hidden = true;
      showToast("Custom page-turn sound removed.");
    } catch (error) {
      console.error("Could not remove the custom page-turn sound.", error);
      showToast("The custom page-turn sound couldn't be removed.");
    } finally {
      button.disabled = false;
      button.classList.remove("is-loading");
    }
  });
  document.querySelectorAll("[data-filmstrip-orientation]").forEach(function (button) {
    button.addEventListener("click", function () {
      filmstripOrientation = button.dataset.filmstripOrientation;
      document.querySelectorAll("[data-filmstrip-orientation]").forEach(function (choice) {
        const selected = choice === button;
        choice.classList.toggle("active", selected);
        choice.setAttribute("aria-pressed", String(selected));
      });
    });
  });
  document.getElementById("createPolaroidLayout").addEventListener("click", function (event) {
    runWithButtonLoading(event.currentTarget, function () { return applyTemplate("polaroid"); });
  });
  document.getElementById("createFilmstripLayout").addEventListener("click", function (event) {
    runWithButtonLoading(event.currentTarget, function () { return applyTemplate("filmstrip"); });
  });
  document.querySelectorAll(".swatch").forEach(function (button) {
    button.addEventListener("click", function () {
      backgroundColor = button.dataset.background;
      backgroundImage = null;
      backgroundImageData = "";
      backgroundAssetId = "";
      backgroundAdjustments = { brightness: 100, contrast: 100, saturation: 100, blur: 0 };
      syncBackgroundTools();
      document.querySelectorAll(".swatch").forEach(function (swatch) { swatch.classList.toggle("selected", swatch === button); });
      drawCanvas(true);
      saveDraft();
    });
  });
  document.getElementById("removeBackground").addEventListener("click", function () {
    backgroundImage = null;
    backgroundImageData = "";
    backgroundAssetId = "";
    backgroundAdjustments = { brightness: 100, contrast: 100, saturation: 100, blur: 0 };
    syncBackgroundTools();
    drawCanvas(true);
    saveDraft();
  });
  document.getElementById("showGrid").addEventListener("change", function () { drawCanvas(true); saveDraft(); });
  document.getElementById("snapToGrid").addEventListener("change", function () { saveDraft(); });
  [["Brightness", "brightness"], ["Contrast", "contrast"], ["Saturation", "saturation"], ["Blur", "blur"]].forEach(function (entry) {
    document.getElementById("background" + entry[0]).addEventListener("input", function (event) {
      updateBackgroundAdjustment(entry[1], event.target.value);
    });
  });
  document.getElementById("resetBackgroundEdits").addEventListener("click", function () {
    backgroundAdjustments = { brightness: 100, contrast: 100, saturation: 100, blur: 0 };
    syncBackgroundTools();
    drawCanvas(true);
    saveDraft();
  });
  document.getElementById("addText").addEventListener("click", addTextItem);
  document.getElementById("pageText").addEventListener("focus", function (event) {
    const item = getSelectedItem();
    if (item && item.type === "text" && item.isPlaceholder) event.target.select();
  });
  document.getElementById("pageText").addEventListener("input", function (event) {
    const item = getSelectedItem();
    if (item && item.type === "text") { item.text = event.target.value; item.isPlaceholder = false; drawCanvas(true); saveDraft(); }
  });
  document.getElementById("textFont").addEventListener("change", function (event) {
    const item = getSelectedItem();
    if (item && item.type === "text") {
      item.font = event.target.value;
      drawCanvas(true);
      saveDraft();
    }
  });
  document.getElementById("canvasTextEditor").addEventListener("input", function (event) {
    const item = items.find(function (candidate) { return candidate.id === activeInlineTextId; });
    if (!item || item.type !== "text") return;
    item.text = event.target.value;
    item.isPlaceholder = false;
    document.getElementById("pageText").value = item.text;
    drawCanvas(true);
    saveDraft();
  });
  document.getElementById("canvasTextEditor").addEventListener("blur", finishInlineTextEdit);
  document.getElementById("canvasTextEditor").addEventListener("keydown", function (event) {
    if (event.key === "Escape" || (event.key === "Enter" && (event.ctrlKey || event.metaKey))) {
      event.preventDefault();
      finishInlineTextEdit();
      event.target.blur();
    }
  });
  document.getElementById("canvasTextMove").addEventListener("pointerdown", function (event) {
    const item = items.find(function (candidate) { return candidate.id === activeInlineTextId; });
    if (!item || item.type !== "text" || item.locked) return;
    inlineMoveState = {
      item: item,
      pointerId: event.pointerId,
      clientX: event.clientX,
      clientY: event.clientY,
      x: item.x,
      y: item.y
    };
    window.dispatchEvent(new Event("editor:manual-interaction"));
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  });
  document.getElementById("canvasTextMove").addEventListener("pointermove", function (event) {
    if (!inlineMoveState || inlineMoveState.pointerId !== event.pointerId) return;
    const bounds = canvas.getBoundingClientRect();
    inlineMoveState.item.x = inlineMoveState.x + (event.clientX - inlineMoveState.clientX) / bounds.width;
    inlineMoveState.item.y = inlineMoveState.y + (event.clientY - inlineMoveState.clientY) / bounds.height;
    drawCanvas(true);
  });
  document.getElementById("canvasTextMove").addEventListener("pointerup", function (event) {
    if (inlineMoveState && inlineMoveState.pointerId === event.pointerId) saveDraft();
    inlineMoveState = null;
  });
  document.getElementById("canvasTextMove").addEventListener("pointercancel", function () {
    if (inlineMoveState) saveDraft();
    inlineMoveState = null;
  });
  document.getElementById("textColor").addEventListener("input", function (event) {
    const item = getSelectedItem();
    if (item && item.type === "text") { item.color = event.target.value; drawCanvas(true); saveDraft(); }
  });
  document.getElementById("textSize").addEventListener("change", function (event) {
    const item = getSelectedItem();
    if (item && item.type === "text") { item.size = Number(event.target.value); drawCanvas(true); saveDraft(); }
  });
  document.getElementById("imageSize").addEventListener("input", function (event) {
    const item = getSelectedItem();
    if (item && item.type === "image") {
      item.width = Number(event.target.value) / 100;
      if (item.height || item.fullPage) {
        const bounds = getItemBounds(item);
        const ratio = bounds.height / Math.max(1, bounds.width);
        item.height = item.width * A4_WIDTH * ratio / A4_HEIGHT;
        item.fullPage = false;
      }
      item.x = Math.min(item.x, Math.max(0, 1 - item.width));
      const height = item.height || item.width * A4_WIDTH * item.image.naturalHeight / item.image.naturalWidth / A4_HEIGHT;
      item.y = Math.min(item.y, Math.max(0, 1 - height));
      drawCanvas(true);
      saveDraft();
    }
  });
  document.getElementById("imageFilter").addEventListener("change", function (event) {
    const item = getSelectedItem();
    if (item && item.type === "image") {
      item.filter = event.target.value;
      drawCanvas(true);
      saveDraft();
    }
  });
  [["photoBrightness", "brightness"], ["photoContrast", "contrast"],
    ["photoSaturation", "saturation"], ["photoBlur", "blur"]].forEach(function (control) {
    const input = document.getElementById(control[0]);
    input.addEventListener("input", function (event) {
      const item = getSelectedItem();
      if (!item || item.type !== "image") return;
      if (!item.adjustments) item.adjustments = { brightness: 100, contrast: 100, saturation: 100, blur: 0 };
      item.adjustments[control[1]] = Number(event.target.value);
      const suffix = control[1] === "blur" ? " px" : "%";
      document.getElementById(control[0] + "Value").textContent = event.target.value + suffix;
      drawCanvas(true);
      saveDraft();
    });
  });
  document.getElementById("resetImageSize").addEventListener("click", function () {
    const item = getSelectedItem();
    if (!item || item.type !== "image") return;
    item.width = item.initialWidth || 0.72;
    item.height = item.initialHeight || null;
    item.fullPage = Boolean(item.initialHeight === 1);
    item.filter = "none";
    item.adjustments = { brightness: 100, contrast: 100, saturation: 100, blur: 0 };
    drawCanvas(true);
    syncSelectionControls();
    saveDraft();
  });
  document.getElementById("deleteSelected").addEventListener("click", async function () {
    const selected = getSelectedItem();
    if (selected) await removeCanvasItem(selected.id);
  });
  document.getElementById("clearPage").addEventListener("click", function () { clearCurrentPage(true); });
  document.getElementById("copyBatchPage").addEventListener("click", function () {
    const entry = batch.find(function (page) { return page.id === selectedBatchPageId; });
    if (!entry) return;
    copiedBatchPage = {
      blob: entry.blob,
      snapshot: entry.snapshot ? JSON.parse(JSON.stringify(entry.snapshot)) : null
    };
    updateBatchPageActions();
    showToast("Page copied. Choose a page and paste it after that page.");
  });
  document.getElementById("pasteBatchPage").addEventListener("click", async function () {
    if (!copiedBatchPage || !selectedBatchPageId) return;
    try {
      const entry = await insertBatchPage(selectedBatchPageId, copiedBatchPage.blob, "Copied page", copiedBatchPage.snapshot);
      selectedBatchPageId = entry.id;
      updateBatchPageActions();
      showToast("Copied page pasted into the book.");
    } catch (error) {
      console.error("Could not paste the copied book page.", error);
      showToast(error.message || "The copied page couldn't be pasted.");
    }
  });
  document.getElementById("duplicateBatchPage").addEventListener("click", async function () {
    const source = batch.find(function (page) { return page.id === selectedBatchPageId; });
    if (!source) return;
    try {
      const snapshot = source.snapshot ? JSON.parse(JSON.stringify(source.snapshot)) : null;
      const entry = await insertBatchPage(source.id, source.blob, "Copy of " + source.name, snapshot);
      selectedBatchPageId = entry.id;
      updateBatchPageActions();
      showToast("Page duplicated.");
    } catch (error) {
      console.error("Could not duplicate the saved book page.", error);
      showToast(error.message || "This page couldn't be duplicated.");
    }
  });
  document.getElementById("moveBatchPageEarlier").addEventListener("click", function () {
    const index = batch.findIndex(function (page) { return page.id === selectedBatchPageId; });
    if (index > 0) moveBatchPage(selectedBatchPageId, index - 1);
  });
  document.getElementById("moveBatchPageLater").addEventListener("click", function () {
    const index = batch.findIndex(function (page) { return page.id === selectedBatchPageId; });
    if (index >= 0 && index < batch.length - 1) moveBatchPage(selectedBatchPageId, index + 1);
  });
  document.getElementById("togglePageSelection").addEventListener("click", function () {
    setPageSelectionMode(!pageSelectionMode);
  });
  document.getElementById("selectAllPages").addEventListener("click", toggleSelectAllBatchPages);
  document.getElementById("deleteSelectedPages").addEventListener("click", deleteSelectedBatchPages);
  document.getElementById("deleteBatchPage").addEventListener("click", function () {
    const id = selectedBatchPageId;
    selectedBatchPageId = "";
    document.getElementById("batchPageActionsDialog").close();
    if (id) removeBatchPage(id);
  });
  document.getElementById("cancelBatchPageEdit").addEventListener("click", cancelBatchPageEdit);
  document.getElementById("backgroundInput").addEventListener("change", function (event) {
    const file = event.target.files && event.target.files[0];
    event.target.value = "";
    importEditorPicture(file, "background");
  });
  document.getElementById("replaceImageInput").addEventListener("change", function (event) {
    const file = event.target.files && event.target.files[0];
    event.target.value = "";
    importEditorPicture(file, "image");
  });
  document.getElementById("galleryUploadInput").addEventListener("change", async function (event) {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    for (const file of files) {
      await addPhotoToGallery(file);
    }
  });
  document.getElementById("photoGallery").addEventListener("click", async function (event) {
    const removeButton = event.target.closest("[data-gallery-remove]");
    if (removeButton) {
      const index = galleryItems.findIndex(function (photo) { return photo.id === removeButton.dataset.galleryRemove; });
      if (index < 0) return;
      const removed = galleryItems.splice(index, 1)[0];
      const unlinkedItems = [];
      items.forEach(function (item) {
        if (item.type === "image" && item.galleryId === removed.id) {
          item.imageData = removed.data;
          item.galleryId = "";
          unlinkedItems.push(item);
        }
      });
      if (!(await saveGallery())) {
        galleryItems.splice(index, 0, removed);
        unlinkedItems.forEach(function (item) { item.galleryId = removed.id; });
        return;
      }
      await deletePhotoData(["gallery:" + removed.id]);
      saveDraft();
      renderGallery();
      return;
    }
    const addButton = event.target.closest("[data-gallery-add]");
    if (addButton) {
      const photo = galleryItems.find(function (entry) { return entry.id === addButton.dataset.galleryAdd; });
      addGalleryPhotoToPage(photo);
    }
  });
  document.getElementById("photoGallery").addEventListener("dragstart", function (event) {
    const card = event.target.closest(".gallery-item");
    if (!card || !event.dataTransfer) return;
    event.dataTransfer.setData("application/x-lagalag-photo", card.dataset.galleryId);
    event.dataTransfer.effectAllowed = "copy";
  });
  canvas.addEventListener("dragover", function (event) {
    if (!event.dataTransfer) return;
    const types = Array.from(event.dataTransfer.types);
    if (types.includes("application/x-lagalag-photo") || types.includes("Files")) {
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
    }
  });
  canvas.addEventListener("drop", function (event) {
    const photoId = event.dataTransfer && event.dataTransfer.getData("application/x-lagalag-photo");
    const files = event.dataTransfer ? Array.from(event.dataTransfer.files || []).filter(function (file) {
      return file.type.indexOf("image/") === 0;
    }) : [];
    if (!photoId && !files.length) return;
    event.preventDefault();
    const bounds = canvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width));
    const y = Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height));
    const target = canvasItemAt(x * A4_WIDTH, y * A4_HEIGHT);
    const photo = galleryItems.find(function (entry) { return entry.id === photoId; });
    if (photo) {
      if (target && target.type === "image") replaceCanvasImageItem(target, photo.data, photo.id);
      else addGalleryPhotoToPage(photo, x, y);
      return;
    }
    if (files.length > 1) showToast("Drop one picture at a time so each frame gets the right photo.");
    importEditorPicture(files[0], "image", target && target.type === "image" ? target : null, { x: x, y: y });
  });
  document.querySelectorAll("[data-editor-pane]").forEach(function (button) {
    button.addEventListener("click", function () {
      const selected = getSelectedItem();
      if (button.dataset.editorPane === "photo" && (!selected || selected.type !== "image")) return;
      openEditorToolsPane(button.dataset.editorPane);
    });
  });
  function setPageThumbnailsExpanded(expanded, persist) {
    const layout = document.getElementById("createLayout");
    layout.classList.toggle("pages-collapsed", !expanded);
    settings.showPageThumbnails = expanded;
    if (persist) persistSettings();
    const count = batch.length;
    const button = document.getElementById("togglePages");
    document.getElementById("pageToggleCount").textContent = String(count);
    button.setAttribute("aria-expanded", String(expanded));
    button.setAttribute("aria-label", (expanded ? "Hide " : "Show ") + count + (count === 1 ? " page thumbnail" : " page thumbnails"));
    button.title = expanded ? "Hide page thumbnails" : "Show page thumbnails";
    button.querySelector("i").className = "ri-arrow-" + (expanded ? "down" : "up") + "-s-line";
  }

  function bindMobileLayoutToggle(buttonId, className, label) {
    const button = document.getElementById(buttonId);
    const icon = button.querySelector("i");
    function sync(collapsed) {
      button.setAttribute("aria-expanded", String(!collapsed));
      button.setAttribute("aria-label", (collapsed ? "Show " : "Hide ") + label);
      button.title = (collapsed ? "Show " : "Hide ") + label;
      icon.className = "ri-arrow-" + (collapsed ? "up" : "down") + "-s-line";
    }
    button.addEventListener("click", function () {
      const collapsed = document.getElementById("createLayout").classList.toggle(className);
      sync(collapsed);
    });
    sync(document.getElementById("createLayout").classList.contains(className));
  }
  bindMobileLayoutToggle("toggleMobileTools", "mobile-tools-collapsed", "tool bar");
  document.getElementById("togglePages").addEventListener("click", function () {
    setPageThumbnailsExpanded(document.getElementById("createLayout").classList.contains("pages-collapsed"), true);
  });
  setPageThumbnailsExpanded(settings.showPageThumbnails, false);
  document.getElementById("selectionToolbar").addEventListener("click", function (event) {
    const button = event.target.closest("[data-selection-action]");
    if (!button) return;
    if (button.dataset.selectionAction === "layers") openEditorToolsPane("layers");
    if (button.dataset.selectionAction === "edit-photo") openEditorToolsPane("photo");
  });
  document.getElementById("closeEditorToolsPanel").addEventListener("click", closeEditorToolsPanel);
  document.getElementById("editorToolsBackdrop").addEventListener("click", closeEditorToolsPanel);
  document.getElementById("editorToolsDragHandle").addEventListener("pointerdown", startEditorSheetDrag);
  document.addEventListener("pointermove", moveEditorSheetDrag, { passive: true });
  document.addEventListener("pointerup", endEditorSheetDrag);
  document.addEventListener("pointercancel", endEditorSheetDrag);
  document.getElementById("assetSearchForm").addEventListener("submit", searchAssets);
  document.getElementById("assetResults").addEventListener("click", async function (event) {
    const button = event.target.closest("[data-asset-index]");
    if (!button) return;
    const asset = assetSearchResults[Number(button.dataset.assetIndex)];
    if (!asset) return;
    button.disabled = true;
    button.classList.add("is-loading");
    try {
      await addAssetToPage(asset);
    } finally {
      button.classList.remove("is-loading");
      button.disabled = false;
    }
  });
  const layerList = document.getElementById("layerList");
  layerList.addEventListener("click", async function (event) {
    const target = event.target.closest("[data-layer-select], [data-layer-move], [data-layer-visibility], [data-layer-lock], [data-layer-delete]");
    if (!target) return;
    if (publishState || isAddingPage) {
      showToast("Finish the current page action before changing layers.");
      return;
    }
    const itemId = target.dataset.layerId || target.dataset.layerSelect ||
      target.dataset.layerVisibility || target.dataset.layerLock || target.dataset.layerDelete;
    const item = items.find(function (candidate) { return candidate.id === itemId; });
    if (!item) return;
    if (target.hasAttribute("data-layer-select")) {
      selectedItemId = item.id;
      syncSelectionControls();
      drawCanvas(true);
    } else if (target.hasAttribute("data-layer-move")) {
      const direction = target.dataset.layerMove === "up" ? 1 : -1;
      const index = items.indexOf(item);
      const next = index + direction;
      if (next >= 0 && next < items.length) {
        items.splice(index, 1);
        items.splice(next, 0, item);
        renderLayers();
        drawCanvas(true);
        saveDraft();
      }
    } else if (target.hasAttribute("data-layer-visibility")) {
      item.visible = item.visible === false;
      renderLayers();
      drawCanvas(true);
      saveDraft();
    } else if (target.hasAttribute("data-layer-lock")) {
      item.locked = !item.locked;
      syncSelectionControls();
      drawCanvas(true);
      saveDraft();
    } else if (target.hasAttribute("data-layer-delete")) {
      await removeCanvasItem(item.id);
    }
  });
  layerList.addEventListener("dragstart", function (event) {
    const row = event.target.closest(".layer-row");
    if (!row || !event.dataTransfer) return;
    draggedLayerId = row.dataset.layerId;
    row.classList.add("is-dragging");
    event.dataTransfer.setData("text/plain", draggedLayerId);
    event.dataTransfer.effectAllowed = "move";
  });
  layerList.addEventListener("dragend", function () {
    draggedLayerId = "";
    layerList.querySelectorAll(".is-dragging").forEach(function (row) { row.classList.remove("is-dragging"); });
  });
  layerList.addEventListener("dragover", function (event) {
    if (draggedLayerId) event.preventDefault();
  });
  layerList.addEventListener("drop", function (event) {
    const row = event.target.closest(".layer-row");
    if (!row || !draggedLayerId || draggedLayerId === row.dataset.layerId) return;
    event.preventDefault();
    reorderLayer(draggedLayerId, row.dataset.layerId);
  });
  document.getElementById("selectionToolbar").addEventListener("click", function (event) {
    const button = event.target.closest("[data-selection-action]");
    const selected = getSelectedItem();
    if (!button || !selected) return;
    const action = button.dataset.selectionAction;
    if (action === "layers" || action === "edit-photo") return;
    if (action === "replace") {
      document.getElementById("replaceImageInput").click();
      return;
    }
    if (action === "duplicate") {
      duplicateCanvasItem(selected);
      return;
    } else if (action === "lock") {
      selected.locked = !selected.locked;
    } else if (action === "delete") {
      document.getElementById("deleteSelected").click();
      return;
    }
    syncSelectionControls();
    drawCanvas(true);
    saveDraft();
  });
  canvas.parentElement.addEventListener("pointerdown", function (event) {
    const target = event.target;
    if (target.closest && target.closest("#selectionToolbar, #selectionBounds, #canvasTextEditor, #canvasTextMove")) return;
    if (target !== canvas && !canvas.contains(target)) return;
    if (activeInlineTextId) finishInlineTextEdit();
    const bounds = canvas.getBoundingClientRect();
    const x = (event.clientX - bounds.left) / bounds.width * A4_WIDTH;
    const y = (event.clientY - bounds.top) / bounds.height * A4_HEIGHT;
    const previouslySelected = getSelectedItem();
    const handle = previouslySelected && !previouslySelected.locked ? resizeHandleAt(previouslySelected, x, y) : "";
    const item = handle ? previouslySelected : canvasItemAt(x, y);
    selectedItemId = item ? item.id : null;
    if (item) {
      window.dispatchEvent(new Event("editor:manual-interaction"));
      const itemBounds = getItemBounds(item);
      const moveItems = getGroupItems(item);
      const moveBounds = getItemsBounds(moveItems);
      dragState = {
        mode: moveItems.some(function (member) { return member.locked; })
          ? "select" : handle ? "resize" : "move",
        item: item,
        moveItems: moveItems,
        moveBounds: moveBounds,
        initialPositions: moveItems.map(function (member) { return { x: member.x, y: member.y }; }),
        initialGroupX: item.groupX,
        initialGroupY: item.groupY,
        startX: x,
        startY: y,
        moved: false,
        offsetX: x - (handle ? itemBounds.x : moveBounds.x),
        offsetY: y - (handle ? itemBounds.y : moveBounds.y),
        handle: handle,
          x: item.x * A4_WIDTH, y: item.y * A4_HEIGHT,
        width: itemBounds.width, height: itemBounds.height, size: item.size
      };
      canvas.parentElement.setPointerCapture(event.pointerId);
    }
    syncSelectionControls();
    drawCanvas(true);
  });
  document.getElementById("selectionBounds").addEventListener("pointerdown", function (event) {
    const handle = event.target.closest("[data-resize-handle]");
    const item = getSelectedItem();
    if (!handle || !item || item.locked) return;
    const bounds = canvas.getBoundingClientRect();
    const x = (event.clientX - bounds.left) / bounds.width * A4_WIDTH;
    const y = (event.clientY - bounds.top) / bounds.height * A4_HEIGHT;
    const itemBounds = getItemBounds(item);
    dragState = {
      mode: "resize",
      item: item,
      moveItems: [item],
      moveBounds: itemBounds,
      initialPositions: [{ x: item.x, y: item.y }],
      startX: x,
      startY: y,
      moved: false,
      offsetX: 0,
      offsetY: 0,
      handle: handle.dataset.resizeHandle,
      x: item.x * A4_WIDTH,
      y: item.y * A4_HEIGHT,
      width: itemBounds.width,
      height: itemBounds.height,
      size: item.size
    };
    window.dispatchEvent(new Event("editor:manual-interaction"));
    handle.setPointerCapture(event.pointerId);
    event.preventDefault();
    event.stopPropagation();
  });
  canvas.parentElement.addEventListener("pointermove", function (event) {
    const bounds = canvas.getBoundingClientRect();
    const pointerX = (event.clientX - bounds.left) / bounds.width * A4_WIDTH;
    const pointerY = (event.clientY - bounds.top) / bounds.height * A4_HEIGHT;
    if (!dragState) {
      const selected = getSelectedItem();
      const handle = selected && !selected.locked ? resizeHandleAt(selected, pointerX, pointerY) : "";
      const cursor = handle
        ? resizeCursorForHandle(handle)
        : canvasItemAt(pointerX, pointerY) ? "grab" : "crosshair";
      canvas.style.cursor = cursor;
      canvas.parentElement.style.cursor = cursor;
      return;
    }
    const item = dragState.item;
    if (dragState.mode === "select") {
      if (Math.hypot(pointerX - dragState.startX, pointerY - dragState.startY) > 4) dragState.moved = true;
      return;
    }
    if (!dragState.moved && Math.hypot(pointerX - dragState.startX, pointerY - dragState.startY) <= 4) return;
    dragState.moved = true;
    if (dragState.mode === "resize") {
      resizeSelectedItem(dragState, pointerX, pointerY);
      syncSelectionControls();
    } else {
      const x = pointerX - dragState.offsetX;
      const y = pointerY - dragState.offsetY;
      const targetX = snapPosition(x / A4_WIDTH) * A4_WIDTH;
      const targetY = snapPosition(y / A4_HEIGHT) * A4_HEIGHT;
      const deltaX = targetX - dragState.moveBounds.x;
      const deltaY = targetY - dragState.moveBounds.y;
      dragState.moveItems.forEach(function (member, index) {
        member.x = dragState.initialPositions[index].x + deltaX / A4_WIDTH;
        member.y = dragState.initialPositions[index].y + deltaY / A4_HEIGHT;
      });
      if (dragState.item.groupType === "filmstrip" &&
          Number.isFinite(dragState.initialGroupX) && Number.isFinite(dragState.initialGroupY)) {
        dragState.moveItems.forEach(function (member) {
          member.groupX = dragState.initialGroupX + deltaX / A4_WIDTH;
          member.groupY = dragState.initialGroupY + deltaY / A4_HEIGHT;
        });
      }
    }
    drawCanvas(true);
  });
  canvas.parentElement.addEventListener("pointerup", function () {
    const finished = dragState;
    dragState = null;
    if (!finished) return;
    if (finished.moved) saveDraft();
    else if (finished.mode !== "resize" && finished.item.type === "text") startInlineTextEdit(finished.item);
  });
  canvas.parentElement.addEventListener("pointercancel", function () {
    if (dragState && dragState.moved) saveDraft();
    dragState = null;
  });
  canvas.parentElement.addEventListener("pointerdown", function (event) {
    const target = event.target;
    if (event.button !== 0 || target === canvas || canvas.contains(target) ||
        (target.closest && target.closest("#selectionToolbar, #selectionBounds, #canvasTextEditor, #canvasTextMove"))) return;
    if (!selectedItemId && !activeInlineTextId) return;
    if (activeInlineTextId) finishInlineTextEdit();
    selectedItemId = null;
    dragState = null;
    syncSelectionControls();
    drawCanvas(true);
  });
  canvas.parentElement.addEventListener("scroll", function () {
    syncSelectionToolbarPosition();
    syncInlineTextEditor();
  }, { passive: true });
  window.addEventListener("resize", function () {
    syncSelectionToolbarPosition();
    syncInlineTextEditor();
  });
  document.getElementById("bookTitle").addEventListener("input", saveDraft);
  document.getElementById("bookCategory").addEventListener("change", saveDraft);
  document.getElementById("publishPrivacy").addEventListener("change", saveDraft);
  document.getElementById("addToBatch").addEventListener("click", addCurrentPageToBatch);
  document.getElementById("quickBookButton").addEventListener("click", function () {
    if (publishState || isPublishing || isQuickGenerating || editingBatchPageId) return;
    document.getElementById("quickBookInput").click();
  });
  document.getElementById("quickBookInput").addEventListener("change", function (event) {
    const files = Array.from(event.currentTarget.files || []);
    event.currentTarget.value = "";
    generateQuickPhotoBook(files);
  });
  document.getElementById("pdfInput").addEventListener("change", function (event) { convertPdf(event.target.files && event.target.files[0]); });
  document.getElementById("publishBook").addEventListener("click", publishBook);
  document.getElementById("resumePublishButton").addEventListener("click", publishBook);
  document.getElementById("closeReader").addEventListener("click", function () { dialog.close(); });
  document.getElementById("previousPage").addEventListener("click", function () { turnPage(-1); });
  document.getElementById("nextPage").addEventListener("click", function () { turnPage(1); });
  document.getElementById("readerNext").addEventListener("click", function () {
    const total = activeBook && (Number(activeBook.pageCount) || activeBook.pages.length);
    if (activeBook && (pageFlipInstance ? activePage >= total - 1 : activePage + 2 >= total)) dialog.close();
    else turnPage(1);
  });
  document.getElementById("shareBook").addEventListener("click", shareBook);
  document.getElementById("focusBook").addEventListener("click", toggleBookFocus);
  document.querySelectorAll("#reactionBar button").forEach(function (button) {
    button.addEventListener("click", function () { toggleReaction(button.dataset.emoji, button); });
  });
  dialog.addEventListener("click", function (event) { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener("close", function () {
    bookOpenRequestId += 1;
    setAndroidKeepScreenOn(false);
    if (getBookFullscreenElement() === document.documentElement) {
      exitBookFullscreen().catch(function () {
        showToast("The reader closed, but full screen couldn't close. Press Esc to leave it.");
      });
    }
    dialog.classList.remove("focus-mode");
    syncFocusButton();
    destroyPageFlip();
    activeBook = null;
    isTurningPage = false;
    document.getElementById("bookSpread").classList.remove("turning-next", "turning-previous");
    document.getElementById("leftPage").classList.remove("page-turning");
    document.getElementById("rightPage").classList.remove("page-turning");
    renderNetworkActivity();
  });
  document.addEventListener("fullscreenchange", refreshReaderAfterFullscreenChange);
  document.addEventListener("webkitfullscreenchange", refreshReaderAfterFullscreenChange);
  document.addEventListener("keydown", function (event) {
    if (!dialog.open) return;
    if (event.key === "Escape" && dialog.classList.contains("focus-mode")) {
      event.preventDefault();
      toggleBookFocus();
      return;
    }
    if (event.key === "ArrowRight") turnPage(1);
    if (event.key === "ArrowLeft") turnPage(-1);
  });
  document.getElementById("accountAuthButton").addEventListener("click", function () { openAuth("login"); });
  document.addEventListener("click", function (event) {
    if (!isAndroidApp()) return;
    const target = event.target;
    const link = target && typeof target.closest === "function" ? target.closest("a[href]") : null;
    if (!link || link.hasAttribute("download")) return;
    let url;
    try {
      url = new URL(link.href, location.href);
    } catch (error) {
      return;
    }
    if ((url.protocol !== "http:" && url.protocol !== "https:") || url.origin === location.origin) return;
    const opened = callAndroidBridge("AndroidIntent", "openExternalUrl", [url.toString()]);
    if (opened.available) event.preventDefault();
  });
  document.querySelectorAll(".auth-tab").forEach(function (tab) {
    tab.addEventListener("click", function () { setAuthMode(tab.dataset.authMode); });
  });
  document.getElementById("loginForm").addEventListener("submit", function (event) {
    event.preventDefault();
    submitAuth("login", event.currentTarget);
  });
  document.getElementById("registerForm").addEventListener("submit", function (event) {
    event.preventDefault();
    submitAuth("register", event.currentTarget);
  });
  document.getElementById("upgradeForm").addEventListener("submit", function (event) {
    event.preventDefault();
    submitPasswordUpgrade(event.currentTarget);
  });
  document.querySelectorAll("[data-close-dialog]").forEach(function (button) {
    button.addEventListener("click", function () {
      const target = document.getElementById(button.dataset.closeDialog);
      if (target && target.open) target.close();
    });
  });
  document.getElementById("notificationButton").addEventListener("click", async function (event) {
    const button = event.currentTarget;
    if (isAndroidApp()) callAndroidBridge("AndroidPush", "requestPermission");
    document.getElementById("notificationDialog").showModal();
    renderNotifications();
    button.disabled = true;
    button.classList.add("is-loading");
    button.setAttribute("aria-busy", "true");
    try {
      await loadNotifications();
    } finally {
      button.disabled = false;
      button.classList.remove("is-loading");
      button.removeAttribute("aria-busy");
    }
  });
  document.getElementById("markNotificationsRead").addEventListener("click", markNotificationsRead);
  document.getElementById("copyShareLink").addEventListener("click", async function () {
    const button = document.getElementById("copyShareLink");
    const input = document.getElementById("shareLinkInput");
    button.disabled = true;
    button.classList.add("is-loading");
    button.setAttribute("aria-busy", "true");
    try {
      await copyTextToClipboard(input.value);
      document.getElementById("shareLinkDialog").close();
      showToast("Book link copied.");
    } catch (error) {
      input.focus();
      input.select();
      showToast("The link is selected. Use your device's Copy option.");
    } finally {
      button.disabled = false;
      button.classList.remove("is-loading");
      button.removeAttribute("aria-busy");
    }
  });
  document.getElementById("openCatalog").addEventListener("click", async function (event) {
    const button = event.currentTarget;
    button.disabled = true;
    button.classList.add("is-loading");
    button.setAttribute("aria-busy", "true");
    try {
      await openCatalog();
    } finally {
      button.disabled = false;
      button.classList.remove("is-loading");
      button.removeAttribute("aria-busy");
    }
  });
  document.getElementById("openWalkthrough").addEventListener("click", openWalkthrough);
  document.getElementById("closeWalkthrough").addEventListener("click", closeWalkthrough);
  document.getElementById("walkthroughPrevious").addEventListener("click", function () {
    if (walkthroughIndex === 0) return;
    walkthroughIndex -= 1;
    renderWalkthroughStep();
  });
  document.getElementById("walkthroughNext").addEventListener("click", function () {
    if (walkthroughIndex === walkthroughSteps.length - 1) {
      const returnView = walkthroughOriginView || "home";
      closeWalkthrough(false);
      switchView("create");
      createReturnView = returnView;
      document.getElementById("editorAddPage").focus({ preventScroll: true });
      return;
    }
    walkthroughIndex += 1;
    renderWalkthroughStep();
  });
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && !document.getElementById("walkthroughDialog").hidden) {
      event.preventDefault();
      closeWalkthrough();
    }
  });
  window.addEventListener("resize", positionWalkthrough);
  document.addEventListener("scroll", positionWalkthrough, true);
  document.querySelectorAll(".editor-tool-buttons, .horizontal-book-shelf, .bookshelf .book-grid, .batch-strip")
    .forEach(bindWheelToHorizontalScroll);
  document.getElementById("friendsFeedSearch").addEventListener("input", renderFriendsFeed);
  document.getElementById("clearFriendsFeedSearch").addEventListener("click", function () {
    const search = document.getElementById("friendsFeedSearch");
    search.value = "";
    renderFriendsFeed();
    search.focus();
  });
  document.getElementById("resetFriendsSearch").addEventListener("click", resetFriendsFilters);
  document.getElementById("friendsFeedChips").addEventListener("click", function (event) {
    const chip = event.target.closest("[data-feed-category]");
    if (!chip) return;
    friendsFeedCategory = chip.dataset.feedCategory;
    renderFriendsFeed();
  });
  document.getElementById("friendPeople").addEventListener("click", function (event) {
    const person = event.target.closest("[data-feed-person]");
    if (!person) return;
    const search = document.getElementById("friendsFeedSearch");
    search.value = search.value === person.dataset.feedPerson ? "" : person.dataset.feedPerson;
    renderFriendsFeed();
  });
  document.getElementById("friendBooks").addEventListener("click", function (event) {
    const button = event.target.closest("[data-feed-reaction], [data-feed-share]");
    if (!button) return;
    const postId = button.closest(".friend-post").dataset.postId;
    const book = friendsFeedBooks.find(function (entry) { return String(entry.id) === postId; });
    if (!book) return;
    if (button.dataset.feedShare) shareBookLink(book, button);
    else reactFromFeed(book, button.dataset.feedReaction, button);
  });
  document.getElementById("refreshFriendsFeed").addEventListener("click", function (event) {
    if (!account) {
      openAuth("login");
      return;
    }
    runWithButtonLoading(event.currentTarget, loadFriendsFeed);
  });
  document.getElementById("toggleFriendFinder").addEventListener("click", function () {
    setFriendFinderOpen(!document.getElementById("friendFinder").classList.contains("is-open"));
  });
  document.getElementById("friendsEmptyAction").addEventListener("click", function () {
    if (!account) {
      openAuth("login");
      return;
    }
    setFriendFinderOpen(true);
  });
  document.getElementById("friendAddForm").addEventListener("submit", async function (event) {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = form.querySelector('[type="submit"]');
    const username = document.getElementById("friendUsername").value.trim();
    if (!account) {
      openAuth("login");
      setFormMessage("friendMessage", "Log in before adding friends.");
      return;
    }
    if (!apiReady) {
      setFormMessage("friendMessage", "The secure account service is not available yet.");
      return;
    }
    submit.disabled = true;
    submit.classList.add("is-loading");
    submit.setAttribute("aria-busy", "true");
    try {
      await apiRequest("addFriend", { sessionToken: account.sessionToken, friendUsername: username });
      form.reset();
      setFormMessage("friendMessage", "Friend added. Their shared books will appear here.", true);
      await loadFriendsFeed();
      await loadNotifications();
    } catch (error) {
      setFormMessage("friendMessage", error.message || "Could not add that friend.");
    } finally {
      submit.disabled = false;
      submit.classList.remove("is-loading");
      submit.removeAttribute("aria-busy");
    }
  });
  document.getElementById("logout").addEventListener("click", async function () {
    if (!account) return;
    const button = document.getElementById("logout");
    const token = account.sessionToken;
    button.disabled = true;
    button.classList.add("is-loading");
    button.setAttribute("aria-busy", "true");
    try {
      if (!apiReady) throw new Error("The updated secure logout service isn't available. Reconnect and try again.");
      const logoutPayload = { sessionToken: token };
      if (isAndroidApp()) {
        const nativeToken = callAndroidBridge("AndroidPush", "getToken");
        logoutPayload.deviceKey = getAndroidDeviceKey();
        logoutPayload.deviceToken = pendingAndroidPushToken ||
          (typeof nativeToken.value === "string" ? nativeToken.value : "");
      }
      await apiRequest("logout", logoutPayload);
      const signedOutCacheScope = getApiCacheScope();
      try {
        await deleteApiCacheForScope(signedOutCacheScope);
      } catch (error) {
        console.error("Could not clear this account's saved data from the device.", error);
      }
      account = null;
      settings.displayName = "";
      persistSettings();
      saveAccount();
      notifications = [];
      notificationsError = "";
      friendsFeedBooks = [];
      friendsFeedLoading = false;
      notificationsRequestId += 1;
      notificationsLoading = false;
      books.splice(0, books.length);
      activeBook = null;
      if (dialog.open) dialog.close();
      renderProfile();
      renderNotifications();
      renderFilteredBooks();
      maybeResumePendingPublish();
      await Promise.allSettled([loadShelf(), loadFriendsFeed()]);
      showToast("You are signed out and this session was revoked.");
    } catch (error) {
      console.error("Could not revoke the account session.", error);
      showToast(error.message || "Sign out couldn't revoke your session. You remain signed in; try again.");
    } finally {
      button.disabled = false;
      button.classList.remove("is-loading");
      button.removeAttribute("aria-busy");
    }
  });
  document.querySelectorAll('input[name="privacy"]').forEach(function (input) {
    input.addEventListener("change", function () {
      const previous = settings.privacy;
      settings.privacy = input.value;
      persistSettings();
      renderProfile();
      if (account && apiReady) {
        const inputs = Array.from(document.querySelectorAll('input[name="privacy"]'));
        const selectedOption = input.closest(".privacy-option");
        inputs.forEach(function (choice) { choice.disabled = true; });
        selectedOption.classList.add("is-loading");
        selectedOption.setAttribute("aria-busy", "true");
        apiRequest("updateSettings", { sessionToken: account.sessionToken, defaultPrivacy: toApiPrivacy(settings.privacy) })
          .then(function () { showToast("Default visibility saved for new books."); })
          .catch(function (error) {
            settings.privacy = previous;
            persistSettings();
            renderProfile();
            showToast(error.message || "Could not save your visibility setting.");
          })
          .finally(function () {
            inputs.forEach(function (choice) { choice.disabled = false; });
            selectedOption.classList.remove("is-loading");
            selectedOption.removeAttribute("aria-busy");
          });
      } else {
        showToast("Default visibility saved on this device. Sign in to sync it.");
      }
    });
  });
  document.getElementById("soundSetting").addEventListener("change", function (event) {
    const previous = settings.sound;
    const input = event.currentTarget;
    const row = input.closest(".toggle-row");
    settings.sound = event.target.checked;
    persistSettings();
    if (account && apiReady) {
      input.disabled = true;
      row.classList.add("is-loading");
      row.setAttribute("aria-busy", "true");
      apiRequest("updateSettings", { sessionToken: account.sessionToken, soundEnabled: settings.sound })
        .catch(function (error) {
          settings.sound = previous;
          input.checked = previous;
          persistSettings();
          showToast(error.message || "Could not sync this preference.");
        })
        .finally(function () {
          input.disabled = false;
          row.classList.remove("is-loading");
          row.removeAttribute("aria-busy");
        });
    }
  });
  document.getElementById("motionSetting").addEventListener("change", function (event) { settings.reducedMotion = event.target.checked; persistSettings(); renderProfile(); });
  document.getElementById("bookCoversSetting").addEventListener("change", function (event) {
    settings.showBookCoversInEditor = event.currentTarget.checked;
    persistSettings();
    document.getElementById("createLayout").classList.toggle("book-covers-visible", settings.showBookCoversInEditor);
  });
  document.getElementById("checkUpdates").addEventListener("click", async function (event) {
    const button = event.currentTarget;
    button.disabled = true;
    button.classList.add("is-loading");
    button.setAttribute("aria-busy", "true");
    try {
      if (isAndroidApp()) callAndroidBridge("Android", "checkForUpdate");
      const version = await loadVersionInfo(true);
      if (!apiReady) renderBackendStatus();
      const installedVersion = (androidVersionInfo && androidVersionInfo.versionName) || version.versionName || "1.0.0";
      showToast("Version details refreshed · app " + installedVersion + ", website " + (version.appVersion || "1.0.0") + ".");
    } finally {
      button.disabled = false;
      button.classList.remove("is-loading");
      button.removeAttribute("aria-busy");
    }
  });

  document.querySelectorAll("form").forEach(function (form) { form.setAttribute("autocomplete", "off"); });
  document.querySelectorAll("input, textarea, select").forEach(function (field) {
    field.setAttribute("autocomplete", "off");
  });
  renderFilteredBooks();
  renderProfile();
  renderNotifications();
  document.getElementById("createLayout").setAttribute("aria-busy", "true");
  galleryReady.then(async function () {
    renderGallery();
    await restoreDraft();
    const hasSavedPageList = await restoreBatch();
    if (!hasSavedPageList && batch.length === 0 && !publishState) {
      const pageImages = [backgroundImage].concat(items.map(function (item) { return item.image; }))
        .filter(function (image) { return image && !image.complete; });
      await Promise.all(pageImages.map(function (image) {
        return new Promise(function (resolve) {
          image.addEventListener("load", resolve, { once: true });
          image.addEventListener("error", resolve, { once: true });
        });
      }));
      const initialPageSnapshot = createEditorHistorySnapshot();
      await appendBatch(await canvasToBlob(), "Page 1", initialPageSnapshot);
      await clearCurrentPage(false, true);
    }
    resetEditorHistory();
    try {
      await loadCustomPageTurnSound();
    } catch (error) {
      console.error("Could not load the custom page-turn sound.", error);
      showToast("Your saved page-turn sound couldn't be loaded.");
    }
    syncSelectionControls();
    drawCanvas(true);
  }).catch(function (error) {
    console.error("Could not finish loading the page editor.", error);
    showToast("The page editor couldn't finish loading.");
  }).finally(function () {
    document.getElementById("createLayout").removeAttribute("aria-busy");
  });
  updateBatchControls();
  setSidebarCollapsed(loadSidebarCollapsed(), false);
  window.addEventListener("online", function () {
    if (apiReady) maybeResumePendingPublish();
    else checkBackend();
  });
  const initialView = location.hash.slice(1);
  switchView(["home", "book", "create", "friends", "more"].includes(initialView) ? initialView : "home");
  const startupParams = new URLSearchParams(location.search);
  const sharedBookId = startupParams.get("book");
  const shareToken = startupParams.get("token");
  const sharedPageNumber = Number(startupParams.get("page") || startupParams.get("pageNumber"));
  const sharedPageIndex = Number.isInteger(sharedPageNumber) && sharedPageNumber > 0 ? sharedPageNumber - 1 : null;
  const hasPendingNativeOpen = initializeAndroidIntegration();
  const backendReadyPromise = checkBackend();
  if (sharedBookId && !hasPendingNativeOpen) {
    const isLocalBook = books.some(function (book) { return book.id === sharedBookId; });
    if (isLocalBook) {
      openBook(sharedBookId, startupParams.get("focus") === "1", shareToken, null, sharedPageIndex);
    } else {
      backendReadyPromise.then(function () {
        openBook(sharedBookId, startupParams.get("focus") === "1", shareToken, null, sharedPageIndex);
      });
    }
  }
  /* ───────── Editor: zoom, pan, fullscreen ───────── */
  (function setupEditorStage() {
    const workspace = canvas.parentElement;
    const view = document.getElementById("view-create");
    const rangeInput = document.getElementById("zoomRange");
    const valueLabel = document.getElementById("zoomValue");
    const A4_CSS_WIDTH = 794;
    const MIN_SCALE = .01, MAX_SCALE = 4;
    let scale = 0;
    let autoFit = true;

    function clamp(value) { return Math.max(MIN_SCALE, Math.min(MAX_SCALE, value)); }
    function afterZoom() {
      const percent = Math.round(scale * 100);
      valueLabel.textContent = percent + "%";
      rangeInput.value = String(Math.max(1, Math.min(400, percent)));
      if (typeof syncSelectionToolbarPosition === "function") syncSelectionToolbarPosition();
      if (typeof syncInlineTextEditor === "function") syncInlineTextEditor();
    }
    function fitScale() {
      const style = window.getComputedStyle(workspace);
      const padX = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
      const padY = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
      const availableWidth = workspace.clientWidth - padX;
      const availableHeight = workspace.clientHeight - padY;
      if (availableWidth < 40 || availableHeight < 40) return 0;
      const width = Math.min(availableWidth, availableHeight * canvas.width / canvas.height);
      return Math.min(MAX_SCALE, width / A4_CSS_WIDTH);
    }
    function applyScale(next, focusX, focusY) {
      next = clamp(next);
      const before = canvas.getBoundingClientRect();
      const hasFocus = Number.isFinite(focusX) && before.width > 0;
      const fx = hasFocus ? (focusX - before.left) / before.width : .5;
      const fy = hasFocus ? (focusY - before.top) / before.height : .5;
      scale = next;
      canvas.style.width = Math.round(A4_CSS_WIDTH * scale * 100) / 100 + "px";
      canvas.style.height = "auto";
      if (hasFocus) {
        const after = canvas.getBoundingClientRect();
        workspace.scrollLeft += after.left + fx * after.width - focusX;
        workspace.scrollTop += after.top + fy * after.height - focusY;
      }
      afterZoom();
    }
    function fit() {
      const next = fitScale();
      if (!next) return;
      autoFit = true;
      applyScale(next);
      workspace.scrollLeft = 0;
      workspace.scrollTop = 0;
    }
    window.addEventListener("editor:fit", fit);
    window.addEventListener("editor:manual-interaction", function () { autoFit = false; });
    function zoomBy(factor, x, y) {
      if (!scale) return;
      autoFit = false;
      const rect = workspace.getBoundingClientRect();
      applyScale(scale * factor, Number.isFinite(x) ? x : rect.left + rect.width / 2, Number.isFinite(y) ? y : rect.top + rect.height / 2);
    }

    document.getElementById("zoomIn").addEventListener("click", function () { zoomBy(1.2); });
    document.getElementById("zoomOut").addEventListener("click", function () { zoomBy(1 / 1.2); });
    document.getElementById("zoomFit").addEventListener("click", fit);
    rangeInput.addEventListener("input", function () {
      autoFit = false;
      const rect = workspace.getBoundingClientRect();
      applyScale(Number(rangeInput.value) / 100, rect.left + rect.width / 2, rect.top + rect.height / 2);
    });

    workspace.addEventListener("wheel", function (event) {
      event.preventDefault();
      zoomBy(Math.exp(-event.deltaY * (event.deltaMode === 1 ? .08 : .0022)), event.clientX, event.clientY);
    }, { passive: false });
    workspace.addEventListener("scroll", function () {
      if (typeof syncSelectionToolbarPosition === "function") syncSelectionToolbarPosition();
    }, { passive: true });

    /* space + drag, or middle mouse, pans around the page */
    let spaceDown = false, pan = null;
    function typing(event) {
      const target = event.target;
      return target && typeof target.closest === "function" && target.closest("input,textarea,select,[contenteditable=true]");
    }
    document.addEventListener("keydown", function (event) {
      if (view.hidden) return;
      if (event.code === "Space" && !typing(event) && !event.repeat) {
        spaceDown = true;
        workspace.classList.add("is-panning-ready");
        event.preventDefault();
      }
      const modifier = event.ctrlKey || event.metaKey;
      if (modifier && !typing(event)) {
        if (event.key === "+" || event.key === "=") { event.preventDefault(); zoomBy(1.2); }
        else if (event.key === "-" || event.key === "_") { event.preventDefault(); zoomBy(1 / 1.2); }
        else if (event.key === "0") { event.preventDefault(); fit(); }
      }
      if (event.key === "Escape" && !typing(event) && !document.querySelector("dialog[open]") &&
          view.classList.contains("editor-fullscreen") && !getBookFullscreenElement()) {
        event.preventDefault();
        switchView(createReturnView || "home");
      }
    });
    document.addEventListener("keyup", function (event) {
      if (event.code === "Space") { spaceDown = false; workspace.classList.remove("is-panning-ready"); }
    });
    workspace.addEventListener("pointerdown", function (event) {
      if (!(spaceDown || event.button === 1)) return;
      event.preventDefault();
      event.stopPropagation();
      pan = { x: event.clientX, y: event.clientY, left: workspace.scrollLeft, top: workspace.scrollTop, id: event.pointerId };
      workspace.setPointerCapture(event.pointerId);
      workspace.classList.add("is-panning");
    }, true);
    workspace.addEventListener("pointermove", function (event) {
      if (!pan || pan.id !== event.pointerId) return;
      workspace.scrollLeft = pan.left - (event.clientX - pan.x);
      workspace.scrollTop = pan.top - (event.clientY - pan.y);
    });
    function endPan(event) {
      if (!pan || (event && pan.id !== event.pointerId)) return;
      pan = null;
      workspace.classList.remove("is-panning");
    }
    workspace.addEventListener("pointerup", endPan);
    workspace.addEventListener("pointercancel", endPan);

    /* two-finger pinch zoom + pan on touch screens */
    let pinch = null;
    function touchInfo(touches) {
      const a = touches[0], b = touches[1];
      return { distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 };
    }
    workspace.addEventListener("touchstart", function (event) {
      if (event.touches.length === 2) {
        const info = touchInfo(event.touches);
        pinch = { distance: info.distance, scale: scale, x: info.x, y: info.y };
      }
    }, { passive: true });
    workspace.addEventListener("touchmove", function (event) {
      if (!pinch || event.touches.length !== 2) return;
      event.preventDefault();
      const info = touchInfo(event.touches);
      autoFit = false;
      applyScale(pinch.scale * info.distance / pinch.distance, info.x, info.y);
      workspace.scrollLeft -= info.x - pinch.x;
      workspace.scrollTop -= info.y - pinch.y;
      pinch.x = info.x; pinch.y = info.y;
    }, { passive: false });
    workspace.addEventListener("touchend", function (event) { if (event.touches.length < 2) pinch = null; }, { passive: true });

    document.getElementById("editorExitCreate").addEventListener("click", function () {
      switchView(createReturnView || "home");
    });

    if (window.ResizeObserver) {
      new ResizeObserver(function () {
        if (autoFit || !scale) fit();
        else afterZoom();
      }).observe(workspace);
    } else window.addEventListener("resize", function () { if (autoFit || !scale) fit(); });
    window.requestAnimationFrame(fit);

    /* top bar "add page" mirrors the book-pane button */
    document.getElementById("editorAddPage").addEventListener("click", function () {
      const real = document.getElementById("addToBatch");
      if (real && !real.disabled) real.click();
      else showToast("This book is full or being published.");
    });
  })();

  /* ───────── Mandatory covers: live previews + counters ───────── */
  (function setupCoverPreviews() {
    const frontImage = document.getElementById("frontCoverPreview");
    const backImage = document.getElementById("backCoverPreview");
    const chipText = document.getElementById("editorBookChipText");
    let timer = 0, token = 0, frontUrl = "", backUrl = "";
    async function refresh() {
      const mine = ++token;
      const title = document.getElementById("bookTitle").value.trim() || "Your book title";
      const creator = getBookCreatorName();
      const date = new Date();
      try {
        const front = await createBookFrontCover(title, creator, date);
        const back = await createBookBackCover(title, creator, date);
        if (mine !== token) return;
        if (frontUrl) URL.revokeObjectURL(frontUrl);
        if (backUrl) URL.revokeObjectURL(backUrl);
        frontUrl = URL.createObjectURL(front);
        backUrl = URL.createObjectURL(back);
        frontImage.src = frontUrl;
        backImage.src = backUrl;
      } catch (error) {
        console.error("Could not refresh the book cover previews.", error);
        showToast(error.message || "The book cover preview couldn't be updated.");
      }
    }
    function schedule() { window.clearTimeout(timer); timer = window.setTimeout(refresh, 350); }
    ["bookTitle", "bookAuthor", "bookSubtitle", "bookCategory"].forEach(function (id) {
      document.getElementById(id).addEventListener(id === "bookCategory" ? "change" : "input", schedule);
    });
    document.getElementById("editFrontCover").addEventListener("click", function () {
      document.getElementById("bookTitle").focus();
    });
    document.getElementById("editBackCover").addEventListener("click", function () {
      document.getElementById("bookAuthor").focus();
    });
    document.querySelectorAll('[data-editor-pane="book"]').forEach(function (button) {
      button.addEventListener("click", schedule);
    });
    function updateChip() {
      const count = batch.length;
      chipText.textContent = count ? count + (count === 1 ? " page" : " pages") : "Book";
    }
    updateChip();
    new MutationObserver(updateChip).observe(document.getElementById("batchCount"), { childList: true, characterData: true, subtree: true });
    window.setTimeout(refresh, 600);
  })();

  loadVersionInfo(false);
})();