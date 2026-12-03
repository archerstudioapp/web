const APP = {
  NAME: 'Lagalag ni Karl',
  VERSION: '1.3.0',
  AUTH_FAILURE_LIMIT: 5,
  AUTH_FAILURE_WINDOW_SECONDS: 900,
  MAX_BATCH_PAGES: 50,
  MAX_PAGE_CHUNK: 2,
  MAX_PAGE_BYTES: 10485760,
  MAX_PDF_BYTES: 34000000
};

const TABLE_HEADERS = {
  Users: ['userId', 'Username', 'FullName', 'Email', 'Birthday', 'PasswordHash', 'PasswordSalt', 'CreatedTs', 'UpdatedTs', 'defaultPrivacy', 'soundEnabled', 'notifKey'],
  Books: ['bookId', 'ownerId', 'ownerUsername', 'ownerName', 'title', 'category', 'coverUrl', 'folderId', 'pageCount', 'privacy', 'updatedAt', 'shareToken', 'pdfFileId', 'pdfUrl'],
  Pages: ['pageId', 'bookId', 'pageNumber', 'fileId', 'imageUrl', 'createdAt'],
  Friends: ['pairId', 'userId', 'friendId', 'status', 'createdAt'],
  BookReactions: ['reactionId', 'bookId', 'username', 'emoji', 'createdAt'],
  Notifications: ['notifId', 'recipientUsername', 'actorUsername', 'type', 'title', 'message', 'targetId', 'isRead', 'createdAt'],
  Sessions: ['tokenHash', 'userId', 'passwordUpgradeRequired', 'createdTs']
};

function doGet(e) {
  const action = e && e.parameter && e.parameter.action;
  if (action !== 'ping') return jsonResponse_({ ok: false, error: 'Use POST for API actions.' });
  return jsonResponse_({
    ok: true,
    service: APP.NAME,
    version: APP.VERSION,
    features: ['sessions', 'persistentSessions', 'shelf', 'privacy', 'reactions', 'friends', 'notifications', 'pdfArchiveChunks', 'illustrationProxy'],
    timestamp: new Date().toISOString()
  });
}

function doPost(e) {
  let body;
  try {
    body = JSON.parse(e && e.postData && e.postData.contents || '{}');
  } catch (error) {
    return jsonResponse_({ ok: false, error: 'Invalid JSON payload.' });
  }
  try {
    return jsonResponse_(handleRequest_(String(body.action || ''), body));
  } catch (error) {
    console.error('Lagalag API request failed: ' + (error && error.message || error));
    return jsonResponse_({ ok: false, error: error && error.message || 'Request failed.' });
  }
}

function handleRequest_(action, body) {
  switch (action) {
    case 'auth':
      return withLock_(function () { return handleAuth_(body); });
    case 'logout':
      return withLock_(function () { return handleLogout_(body); });
    case 'changePassword':
      return withLock_(function () { return handleChangePassword_(body); });
    case 'getShelf':
      return handleGetShelf_(body);
    case 'getBook':
      return handleGetBook_(body);
    case 'createBookBatch':
      return withLock_(function () { return handleCreateBookBatch_(body); });
    case 'updateBookPrivacy':
      return withLock_(function () { return handleUpdateBookPrivacy_(body); });
    case 'deleteBook':
      return withLock_(function () { return handleDeleteBook_(body); });
    case 'reactBook':
      return withLock_(function () { return handleReactBook_(body); });
    case 'getFriendsFeed':
      return handleGetFriendsFeed_(body);
    case 'addFriend':
      return withLock_(function () { return handleAddFriend_(body); });
    case 'updateSettings':
      return withLock_(function () { return handleUpdateSettings_(body); });
    case 'getNotifications':
      return handleGetNotifications_(body);
    case 'markNotificationsRead':
      return withLock_(function () { return handleMarkNotificationsRead_(body); });
    case 'searchIllustrations':
      return handleSearchIllustrations_(body);
    case 'getIllustrationSvg':
      return handleGetIllustrationSvg_(body);
    case 'getIllustrationImage':
      return handleGetIllustrationImage_(body);
    default:
      throw new Error('Unknown action.');
  }
}

function handleSearchIllustrations_(body) {
  const auth = requireUser_(body);
  const query = String(body.query || '').trim().slice(0, 100);
  if (query.length < 2) throw new Error('Type at least two letters to search.');
  const type = String(body.type || 'all');
  if (['all', 'icon', 'illustration'].indexOf(type) < 0) throw new Error('Choose a valid illustration type.');
  const limit = Math.max(1, Math.min(24, Number(body.limit) || 24));
  const cache = CacheService.getScriptCache();
  const rateKey = 'illustration-search:' + String(auth.user.userId || '');
  const count = Number(cache.get(rateKey) || 0);
  if (count >= 30) throw new Error('You have searched a lot just now. Please try again in a minute.');
  cache.put(rateKey, String(count + 1), 60);
  const url = 'https://getillustrations.com/api/v1/plugin/search?q=' +
    encodeURIComponent(query) + '&type=' + encodeURIComponent(type) + '&limit=' + limit;
  return getIllustrationApiResponse_(url);
}

function handleGetIllustrationSvg_(body) {
  requireUser_(body);
  const type = String(body.type || '');
  const id = String(body.id || '');
  if (['icon', 'illustration'].indexOf(type) < 0 || !/^[A-Za-z0-9_-]{1,100}$/.test(id)) {
    throw new Error('That illustration link is not valid.');
  }
  const url = 'https://getillustrations.com/api/v1/plugin/svg/' +
    encodeURIComponent(type) + '/' + encodeURIComponent(id) + '?json=true';
  return getIllustrationApiResponse_(url);
}

function handleGetIllustrationImage_(body) {
  requireUser_(body);
  const url = String(body.url || '');
  if (!/^https:\/\/([A-Za-z0-9-]+\.)*getillustrations\.com\//i.test(url)) {
    throw new Error('That illustration link is not valid.');
  }
  let response;
  try {
    response = UrlFetchApp.fetch(url, {
      method: 'get',
      headers: { Authorization: 'Bearer ' + illustrationApiKey_() },
      muteHttpExceptions: true,
      followRedirects: false
    });
  } catch (error) {
    throw new Error('This illustration could not be opened. Try another one.');
  }
  if (response.getResponseCode() < 200 || response.getResponseCode() >= 300) {
    throw new Error('This illustration could not be opened. Try another one.');
  }
  const blob = response.getBlob();
  const contentType = String(blob.getContentType() || '').toLowerCase();
  const bytes = blob.getBytes();
  if (contentType.indexOf('image/') !== 0 || bytes.length > 5242880) {
    throw new Error('This picture is too large or uses an unsupported format.');
  }
  return {
    dataUrl: 'data:' + contentType + ';base64,' + Utilities.base64Encode(bytes)
  };
}

function getIllustrationApiResponse_(url) {
  const apiKey = illustrationApiKey_();
  let response;
  try {
    response = UrlFetchApp.fetch(url, {
      method: 'get',
      headers: { Authorization: 'Bearer ' + apiKey, Accept: 'application/json' },
      muteHttpExceptions: true,
      followRedirects: false
    });
  } catch (error) {
    throw new Error('Illustration search is temporarily unavailable. Please try again.');
  }
  const status = response.getResponseCode();
  const content = response.getContentText();
  if (status < 200 || status >= 300) {
    if (status === 401 || status === 403) throw new Error('Illustration search is not set up for this account yet.');
    if (status === 429) throw new Error('Illustration search is busy. Please try again later.');
    throw new Error('Illustration search is temporarily unavailable. Please try again.');
  }
  let result;
  try {
    result = JSON.parse(content);
  } catch (error) {
    throw new Error('The illustration library returned an unreadable response.');
  }
  if (!result || typeof result !== 'object') throw new Error('The illustration library returned no results.');
  return result;
}

function illustrationApiKey_() {
  try {
    return config_('GETILLUSTRATIONS_API_KEY');
  } catch (error) {
    throw new Error('The app owner has not connected the illustration library yet.');
  }
}

function config_(key) {
  const value = PropertiesService.getScriptProperties().getProperty(key);
  if (!value) throw new Error('Backend setup required: set Script Property ' + key + '.');
  if (key === 'PASSWORD_PEPPER' && value.length < 32) {
    throw new Error('PASSWORD_PEPPER must be a randomly generated value with at least 32 characters.');
  }
  return value;
}

function getDb_() {
  const spreadsheet = SpreadsheetApp.openById(config_('SPREADSHEET_ID'));
  Object.keys(TABLE_HEADERS).forEach(function (name) {
    let sheet = spreadsheet.getSheetByName(name);
    if (!sheet) {
      sheet = spreadsheet.insertSheet(name);
      sheet.appendRow(TABLE_HEADERS[name]);
      sheet.setFrozenRows(1);
      return;
    }
    if (!sheet.getLastColumn()) {
      sheet.appendRow(TABLE_HEADERS[name]);
      sheet.setFrozenRows(1);
      return;
    }
    const current = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
    TABLE_HEADERS[name].forEach(function (header) {
      if (current.indexOf(header) === -1) {
        sheet.getRange(1, sheet.getLastColumn() + 1).setValue(header);
        current.push(header);
      }
    });
    sheet.setFrozenRows(1);
  });
  return spreadsheet;
}

function table_(spreadsheet, name) {
  const sheet = spreadsheet.getSheetByName(name);
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
  const values = sheet.getLastRow() > 1
    ? sheet.getRange(2, 1, sheet.getLastRow() - 1, headers.length).getValues()
    : [];
  return { sheet: sheet, headers: headers, rows: values };
}

function object_(headers, row) {
  const result = {};
  headers.forEach(function (header, index) { result[header] = row[index]; });
  return result;
}

function rowIndex_(table, header, value) {
  const column = table.headers.indexOf(header);
  if (column < 0) throw new Error('Backend table is missing column ' + header + '.');
  for (let index = 0; index < table.rows.length; index += 1) {
    if (String(table.rows[index][column]) === String(value)) return index + 2;
  }
  return -1;
}

function write_(table, rowNumber, header, value) {
  const column = table.headers.indexOf(header);
  if (column < 0) throw new Error('Backend table is missing column ' + header + '.');
  table.sheet.getRange(rowNumber, column + 1).setValue(value);
}

function append_(table, record) {
  table.sheet.appendRow(table.headers.map(function (header) {
    return Object.prototype.hasOwnProperty.call(record, header) ? record[header] : '';
  }));
}

function rowsAsObjects_(table) {
  return table.rows.map(function (row) { return object_(table.headers, row); });
}

function withLock_(callback) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(12000)) throw new Error('Server busy. Please try again.');
  try {
    return callback();
  } finally {
    lock.releaseLock();
  }
}

function uuid_() {
  return Utilities.getUuid().replace(/-/g, '');
}

function hex_(bytes) {
  return bytes.map(function (byte) {
    return ('0' + (byte & 255).toString(16)).slice(-2);
  }).join('');
}

function passwordHash_(password, salt) {
  const pepper = config_('PASSWORD_PEPPER');
  const signature = Utilities.computeHmacSha256Signature(String(password) + ':' + salt, pepper);
  return hex_(signature);
}

function legacyPasswordHash_(password) {
  const bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(password) + '_ARTCHER_SALT'
  );
  return hex_(bytes);
}

function constantTimeEqual_(left, right) {
  const a = String(left || '');
  const b = String(right || '');
  let difference = a.length ^ b.length;
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    difference |= (a.charCodeAt(index) || 0) ^ (b.charCodeAt(index) || 0);
  }
  return difference === 0;
}

function rateKey_(username) {
  return 'auth-fail:' + hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, username)).slice(0, 40);
}

function checkAuthRate_(username) {
  const raw = CacheService.getScriptCache().get(rateKey_(username));
  if (!raw) return;
  const entry = JSON.parse(raw);
  if (entry.count >= APP.AUTH_FAILURE_LIMIT) {
    throw new Error('Too many sign-in attempts. Try again in 15 minutes.');
  }
}

function recordAuthFailure_(username) {
  const cache = CacheService.getScriptCache();
  const key = rateKey_(username);
  const prior = cache.get(key);
  const entry = prior ? JSON.parse(prior) : { count: 0 };
  entry.count += 1;
  cache.put(key, JSON.stringify(entry), APP.AUTH_FAILURE_WINDOW_SECONDS);
}

function clearAuthFailures_(username) {
  CacheService.getScriptCache().remove(rateKey_(username));
}

function createSession_(userId, passwordUpgradeRequired) {
  const token = uuid_() + uuid_();
  const tokenHash = hex_(Utilities.computeHmacSha256Signature(token, config_('PASSWORD_PEPPER')));
  const sessions = table_(getDb_(), 'Sessions');
  append_(sessions, {
    tokenHash: tokenHash,
    userId: String(userId),
    passwordUpgradeRequired: Boolean(passwordUpgradeRequired),
    createdTs: new Date().toISOString()
  });
  return token;
}

function requireUser_(body, allowPasswordUpgrade) {
  const token = String(body.sessionToken || '');
  if (!token || token.length > 100) throw new Error('Sign in to continue.');
  const tokenHash = hex_(Utilities.computeHmacSha256Signature(token, config_('PASSWORD_PEPPER')));
  const spreadsheet = getDb_();
  const sessions = table_(spreadsheet, 'Sessions');
  let sessionRow = rowIndex_(sessions, 'tokenHash', tokenHash);
  let session;
  if (sessionRow >= 0) {
    session = object_(sessions.headers, sessions.rows[sessionRow - 2]);
  } else {
    const legacySession = CacheService.getScriptCache().get('session:' + tokenHash);
    if (!legacySession) throw new Error('This sign-in was revoked. Please sign in again.');
    try {
      session = JSON.parse(legacySession);
    } catch (error) {
      session = { userId: legacySession, passwordUpgradeRequired: false };
    }
    if (!session || !session.userId) throw new Error('This sign-in was revoked. Please sign in again.');
    append_(sessions, {
      tokenHash: tokenHash,
      userId: String(session.userId),
      passwordUpgradeRequired: String(session.passwordUpgradeRequired) === 'true',
      createdTs: new Date().toISOString()
    });
    sessionRow = sessions.sheet.getLastRow();
    CacheService.getScriptCache().remove('session:' + tokenHash);
  }
  if (String(session.passwordUpgradeRequired) === 'true' && !allowPasswordUpgrade) {
    throw new Error('Update your password before continuing.');
  }
  const users = table_(spreadsheet, 'Users');
  const row = rowIndex_(users, 'userId', session.userId);
  if (row < 0) throw new Error('Account not found. Please sign in again.');
  return {
    spreadsheet: spreadsheet,
    users: users,
    row: row,
    user: object_(users.headers, users.rows[row - 2]),
    sessions: sessions,
    sessionRow: sessionRow,
    tokenHash: tokenHash
  };
}

function publicUser_(user) {
  return {
    userId: String(user.userId || ''),
    username: String(user.Username || ''),
    displayName: String(user.FullName || user.Username || ''),
    email: String(user.Email || ''),
    birthday: String(user.Birthday || ''),
    defaultPrivacy: String(user.defaultPrivacy || 'PUBLIC'),
    soundEnabled: user.soundEnabled !== false && String(user.soundEnabled).toUpperCase() !== 'FALSE'
  };
}

function handleAuth_(body) {
  const mode = String(body.mode || 'login');
  const username = String(body.username || '').trim().toLowerCase();
  const password = String(body.password || '');
  if (!/^[a-z0-9_.-]{3,24}$/.test(username)) throw new Error('Username must be 3–24 letters, numbers, dots, underscores or hyphens.');
  if (password.length > 128 || password.length < (mode === 'register' ? 12 : 4)) {
    throw new Error(mode === 'register' ? 'Password must be 12–128 characters.' : 'Enter a valid password.');
  }
  checkAuthRate_(username);

  const spreadsheet = getDb_();
  const users = table_(spreadsheet, 'Users');
  const now = new Date().toISOString();
  let userRow = rowIndex_(users, 'Username', username);
  let user;
  let passwordUpgradeRequired = false;

  if (mode === 'register') {
    if (userRow > 0) throw new Error('Username already taken.');
    const fullName = String(body.fullName || body.displayName || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const birthday = String(body.birthday || '').trim();
    if (!fullName || fullName.length > 60) throw new Error('Enter your full name (up to 60 characters).');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Enter a valid email address.');
    if (rowIndex_(users, 'Email', email) > 0) throw new Error('An account already uses this email.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birthday)) throw new Error('Enter a valid birthday.');
    const salt = uuid_() + uuid_();
    user = {
      userId: 'USR_' + uuid_().slice(0, 12).toUpperCase(),
      Username: username,
      FullName: fullName,
      Email: email,
      Birthday: birthday,
      PasswordHash: passwordHash_(password, salt),
      PasswordSalt: salt,
      CreatedTs: now,
      UpdatedTs: now,
      defaultPrivacy: 'PUBLIC',
      soundEnabled: true,
      notifKey: uuid_()
    };
    append_(users, user);
    userRow = users.sheet.getLastRow();
    clearAuthFailures_(username);
  } else if (mode === 'login') {
    if (userRow < 0) {
      recordAuthFailure_(username);
      throw new Error('Invalid username or password.');
    }
    user = object_(users.headers, users.rows[userRow - 2]);
    let valid = false;
    if (user.PasswordHash && user.PasswordSalt) {
      valid = constantTimeEqual_(user.PasswordHash, passwordHash_(password, String(user.PasswordSalt)));
    } else if (user.Hash) {
      valid = constantTimeEqual_(user.Hash, legacyPasswordHash_(password));
      if (valid && password.length >= 12) {
        const salt = uuid_() + uuid_();
        write_(users, userRow, 'PasswordSalt', salt);
        write_(users, userRow, 'PasswordHash', passwordHash_(password, salt));
        write_(users, userRow, 'Hash', '');
        user.PasswordSalt = salt;
        user.PasswordHash = passwordHash_(password, salt);
      }
    }
    if (!valid) {
      recordAuthFailure_(username);
      throw new Error('Invalid username or password.');
    }
    passwordUpgradeRequired = password.length < 12;
    if (!passwordUpgradeRequired) write_(users, userRow, 'UpdatedTs', now);
    clearAuthFailures_(username);
    user.UpdatedTs = now;
  } else {
    throw new Error('Invalid authentication mode.');
  }

  return {
    ok: true,
    user: publicUser_(user),
    sessionToken: createSession_(String(user.userId), passwordUpgradeRequired),
    passwordUpgradeRequired: passwordUpgradeRequired
  };
}

function handleChangePassword_(body) {
  const auth = requireUser_(body, true);
  const password = String(body.newPassword || '');
  if (password.length < 12 || password.length > 128) {
    throw new Error('Password must be 12–128 characters.');
  }
  const salt = uuid_() + uuid_();
  write_(auth.users, auth.row, 'PasswordSalt', salt);
  write_(auth.users, auth.row, 'PasswordHash', passwordHash_(password, salt));
  if (auth.users.headers.indexOf('Hash') >= 0) write_(auth.users, auth.row, 'Hash', '');
  write_(auth.users, auth.row, 'UpdatedTs', new Date().toISOString());
  write_(auth.sessions, auth.sessionRow, 'passwordUpgradeRequired', false);
  return { ok: true, user: publicUser_(auth.user) };
}

function handleLogout_(body) {
  const token = String(body.sessionToken || '');
  if (token) {
    if (token.length > 100) throw new Error('Invalid sign out request.');
    const tokenHash = hex_(Utilities.computeHmacSha256Signature(token, config_('PASSWORD_PEPPER')));
    const sessions = table_(getDb_(), 'Sessions');
    for (let index = sessions.rows.length - 1; index >= 0; index -= 1) {
      if (String(sessions.rows[index][sessions.headers.indexOf('tokenHash')]) === tokenHash) {
        sessions.sheet.deleteRow(index + 2);
      }
    }
    CacheService.getScriptCache().remove('session:' + tokenHash);
  }
  return { ok: true };
}

function privacy_(value) {
  return ['PUBLIC', 'FRIENDS', 'ONLY_ME'].indexOf(String(value || '').toUpperCase()) >= 0
    ? String(value).toUpperCase()
    : 'PUBLIC';
}

function reactionsMap_(spreadsheet) {
  const table = table_(spreadsheet, 'BookReactions');
  const map = {};
  rowsAsObjects_(table).forEach(function (row) {
    const id = String(row.bookId || '');
    const emoji = String(row.emoji || '❤️');
    if (!id) return;
    if (!map[id]) map[id] = { total: 0, counts: {}, reactedBy: [] };
    map[id].total += 1;
    map[id].counts[emoji] = (map[id].counts[emoji] || 0) + 1;
  });
  return map;
}

function bookObject_(row, reactions, isOwner) {
  const book = {
    bookId: String(row.bookId || ''),
    ownerId: String(row.ownerId || ''),
    ownerUsername: String(row.ownerUsername || ''),
    ownerName: String(row.ownerName || ''),
    title: String(row.title || ''),
    category: String(row.category || 'General'),
    coverUrl: String(row.coverUrl || ''),
    pageCount: Number(row.pageCount) || 0,
    privacy: privacy_(row.privacy),
    updatedAt: String(row.updatedAt || ''),
    reactions: reactions[row.bookId] || { total: 0, counts: {}, reactedBy: [] }
  };
  if (isOwner) book.shareToken = String(row.shareToken || '');
  return book;
}

function handleGetShelf_(body) {
  const spreadsheet = getDb_();
  const books = rowsAsObjects_(table_(spreadsheet, 'Books'));
  const reactions = reactionsMap_(spreadsheet);
  let ownerId = '';
  if (body.sessionToken) ownerId = requireUser_(body).user.userId;
  const mine = [];
  const publicBooks = [];
  books.forEach(function (row) {
    const isOwner = ownerId && String(row.ownerId) === String(ownerId);
    const book = bookObject_(row, reactions, Boolean(isOwner));
    if (isOwner) mine.push(book);
    else if (privacy_(row.privacy) === 'PUBLIC') publicBooks.push(book);
  });
  return { ok: true, myBooks: mine.reverse(), publicBooks: publicBooks.reverse() };
}

function friendIds_(spreadsheet, userId) {
  const result = new Set();
  rowsAsObjects_(table_(spreadsheet, 'Friends')).forEach(function (row) {
    if (String(row.userId) === String(userId)) result.add(String(row.friendId));
    if (String(row.friendId) === String(userId)) result.add(String(row.userId));
  });
  return result;
}

function getDriveFileData_(fileId) {
  const blob = DriveApp.getFileById(String(fileId)).getBlob();
  return 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes());
}

function handleGetBook_(body) {
  if (!body.bookId) throw new Error('Missing bookId.');
  const spreadsheet = getDb_();
  const booksTable = table_(spreadsheet, 'Books');
  const bookRow = rowIndex_(booksTable, 'bookId', body.bookId);
  if (bookRow < 0) throw new Error('Book not found.');
  const bookRowObject = object_(booksTable.headers, booksTable.rows[bookRow - 2]);
  const shareToken = String(body.shareToken || '');
  const isSharedLink = shareToken && constantTimeEqual_(shareToken, String(bookRowObject.shareToken || ''));
  let userId = '';
  if (body.sessionToken) userId = requireUser_(body).user.userId;
  const isOwner = userId && String(userId) === String(bookRowObject.ownerId);
  const visibility = privacy_(bookRowObject.privacy);
  if (!isOwner && !isSharedLink && visibility !== 'PUBLIC') {
    if (visibility !== 'FRIENDS' || !userId || !friendIds_(spreadsheet, bookRowObject.ownerId).has(String(userId))) {
      throw new Error('This book is not available to your account.');
    }
  }
  const pageRows = rowsAsObjects_(table_(spreadsheet, 'Pages'))
    .filter(function (page) { return String(page.bookId) === String(body.bookId); })
    .sort(function (left, right) { return Number(left.pageNumber) - Number(right.pageNumber); });
  const needsPrivateImage = visibility !== 'PUBLIC';
  const requestedOffset = Number(body.pageOffset);
  const pageOffset = isFinite(requestedOffset) ? Math.max(0, Math.floor(requestedOffset)) : 0;
  const hasPageLimit = body.pageLimit !== undefined && body.pageLimit !== null && body.pageLimit !== '';
  const requestedLimit = Number(body.pageLimit);
  if (hasPageLimit && (!isFinite(requestedLimit) || requestedLimit < 1)) {
    throw new Error('Choose at least one page to load.');
  }
  const maxResponsePages = visibility === 'PUBLIC' ? APP.MAX_BATCH_PAGES : 4;
  const pageLimit = hasPageLimit ? Math.min(maxResponsePages, Math.max(1, Math.floor(requestedLimit))) : Math.min(maxResponsePages, pageRows.length);
  const pages = pageRows.slice(pageOffset, pageOffset + pageLimit).map(function (page) {
    return {
      pageId: String(page.pageId || ''),
      pageNumber: Number(page.pageNumber) || 0,
      imageUrl: needsPrivateImage ? getDriveFileData_(page.fileId) : String(page.imageUrl || '')
    };
  });
  const book = bookObject_(bookRowObject, reactionsMap_(spreadsheet), Boolean(isOwner));
  return { ok: true, book: book, pages: pages, pageOffset: pageOffset, pageCount: pageRows.length };
}

function driveFolder_(folderId) {
  return folderId ? DriveApp.getFolderById(String(folderId)) : DriveApp.getFolderById(config_('ROOT_FOLDER_ID'));
}

function setFolderVisibility_(folder, files, isPublic) {
  const access = isPublic ? DriveApp.Access.ANYONE_WITH_LINK : DriveApp.Access.PRIVATE;
  const permission = DriveApp.Permission.VIEW;
  folder.setSharing(access, permission);
  files.forEach(function (file) { file.setSharing(access, permission); });
}

function handleCreateBookBatch_(body) {
  const auth = requireUser_(body);
  if (body.existingBookId) return appendBookPageChunk_(body, auth);
  if (body.pdfDataUrl) return createBookArchive_(body, auth);
  return createLegacyBookBatch_(body, auth);
}

function createBookArchive_(body, auth) {
  const pages = body.pages;
  const title = String(body.title || '').trim().slice(0, 80);
  if (!title) throw new Error('Give your book a title.');
  if (!Array.isArray(pages) || pages.length !== 0) throw new Error('Start your book with an empty page list.');
  const match = String(body.pdfDataUrl || '').match(/^data:application\/pdf;base64,([A-Za-z0-9+/=]+)$/);
  if (!match) throw new Error('The book file could not be prepared.');
  const estimatedBytes = Math.floor(match[1].length * 0.75);
  if (estimatedBytes > APP.MAX_PDF_BYTES) throw new Error('This book file is too large to save. Try making two smaller books.');

  const spreadsheet = auth.spreadsheet;
  const user = auth.user;
  const visibility = privacy_(body.privacy || user.defaultPrivacy);
  const root = driveFolder_('');
  const safeTitle = title.replace(/[^\w\s-]/g, '').trim() || 'Lagalag Book';
  const folder = root.createFolder('Lagalag_' + uuid_().slice(0, 10) + '_' + safeTitle);
  const bookId = 'BK_' + uuid_().slice(0, 12).toUpperCase();
  const shareToken = uuid_() + uuid_();
  const now = new Date().toISOString();
  let pdfFile;
  try {
    pdfFile = folder.createFile(Utilities.newBlob(
      Utilities.base64Decode(match[1]),
      'application/pdf',
      safeTitle + '.pdf'
    ));
    setFolderVisibility_(folder, [pdfFile], visibility === 'PUBLIC');
    append_(table_(spreadsheet, 'Books'), {
      bookId: bookId,
      ownerId: user.userId,
      ownerUsername: user.Username,
      ownerName: user.FullName,
      title: title,
      category: String(body.category || 'Travel').slice(0, 32),
      coverUrl: '',
      folderId: folder.getId(),
      pageCount: 0,
      privacy: visibility,
      updatedAt: now,
      shareToken: shareToken,
      pdfFileId: pdfFile.getId(),
      pdfUrl: pdfFile.getUrl()
    });
  } catch (error) {
    try { folder.setTrashed(true); } catch (cleanupError) {
      console.error('Could not remove the incomplete book folder: ' + cleanupError.message);
    }
    throw error;
  }
  return {
    ok: true,
    bookId: bookId,
    pdfUrl: pdfFile.getUrl(),
    shareUrlSuffix: '?book=' + encodeURIComponent(bookId) + '&focus=1&token=' + encodeURIComponent(shareToken)
  };
}

function appendBookPageChunk_(body, auth) {
  const spreadsheet = auth.spreadsheet;
  const books = table_(spreadsheet, 'Books');
  const bookRow = rowIndex_(books, 'bookId', body.existingBookId);
  if (bookRow < 0) throw new Error('This book could not be found.');
  const book = object_(books.headers, books.rows[bookRow - 2]);
  if (String(book.ownerId) !== String(auth.user.userId)) throw new Error('You cannot add pages to this book.');
  const pages = body.pages;
  if (!Array.isArray(pages) || !pages.length || pages.length > APP.MAX_PAGE_CHUNK) {
    throw new Error('Add one or two pages at a time.');
  }
  const pageTable = table_(spreadsheet, 'Pages');
  const existingPages = rowsAsObjects_(pageTable).filter(function (page) {
    return String(page.bookId) === String(body.existingBookId);
  });
  const existingNumbers = {};
  let pageCount = Number(book.pageCount) || 0;
  existingPages.forEach(function (page) {
    const number = Number(page.pageNumber) || 0;
    existingNumbers[number] = true;
    pageCount = Math.max(pageCount, number);
  });
  const newPages = [];
  let expectedNumber = pageCount + 1;
  let totalBytes = 0;
  pages.forEach(function (page) {
    const pageNumber = Number(page.pageNumber);
    if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > APP.MAX_BATCH_PAGES) {
      throw new Error('One of these pages is out of order.');
    }
    if (existingNumbers[pageNumber]) return;
    if (pageNumber !== expectedNumber) throw new Error('Please retry the last page before continuing.');
    const dataUrl = String(page.dataUrl || '');
    const match = dataUrl.match(/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/);
    if (!match) throw new Error('One of these pages could not be prepared.');
    const mimeType = match[1] === 'jpeg' ? 'image/jpeg' : 'image/png';
    const extension = match[1] === 'jpeg' ? 'jpg' : 'png';
    const estimatedBytes = Math.floor(match[2].length * 0.75);
    totalBytes += estimatedBytes;
    if (estimatedBytes > APP.MAX_PAGE_BYTES || totalBytes > 20000000) {
      throw new Error('These pages are too large to send together. Try a smaller picture.');
    }
    newPages.push({
      pageNumber: pageNumber,
      blob: Utilities.newBlob(
        Utilities.base64Decode(match[2]),
        mimeType,
        'page_' + ('000' + pageNumber).slice(-3) + '.' + extension
      ),
      mimeType: mimeType
    });
    expectedNumber += 1;
  });
  if (pageCount + newPages.length > APP.MAX_BATCH_PAGES) throw new Error('A book can have up to 50 pages.');
  if (!newPages.length) return { ok: true, bookId: body.existingBookId, uploadedPages: 0, pageCount: pageCount };

  const folder = DriveApp.getFolderById(String(book.folderId));
  const madeFiles = [];
  const records = [];
  const now = new Date().toISOString();
  try {
    newPages.forEach(function (page) {
      const file = folder.createFile(page.blob);
      madeFiles.push(file);
      records.push({
        pageId: 'PG_' + uuid_().slice(0, 12).toUpperCase(),
        bookId: body.existingBookId,
        pageNumber: page.pageNumber,
        fileId: file.getId(),
        imageUrl: 'https://lh3.googleusercontent.com/d/' + file.getId() + '=w1240',
        createdAt: now
      });
    });
    setFolderVisibility_(folder, madeFiles, privacy_(book.privacy) === 'PUBLIC');
    records.forEach(function (record) { append_(pageTable, record); });
    pageCount += records.length;
    write_(books, bookRow, 'pageCount', pageCount);
    write_(books, bookRow, 'coverUrl', String(book.coverUrl || records[0].imageUrl));
    write_(books, bookRow, 'updatedAt', now);
  } catch (error) {
    madeFiles.forEach(function (file) {
      try { file.setTrashed(true); } catch (cleanupError) {
        console.error('Could not clean up an incomplete page upload: ' + cleanupError.message);
      }
    });
    throw error;
  }
  return {
    ok: true,
    bookId: body.existingBookId,
    uploadedPages: records.length,
    pageCount: pageCount
  };
}

function createLegacyBookBatch_(body, auth) {
  const pages = body.pages;
  const title = String(body.title || '').trim().slice(0, 80);
  if (!title) throw new Error('Add a title for this book.');
  if (!Array.isArray(pages) || !pages.length || pages.length > APP.MAX_BATCH_PAGES) {
    throw new Error('A book must contain 1–' + APP.MAX_BATCH_PAGES + ' pages.');
  }
  const spreadsheet = auth.spreadsheet;
  const user = auth.user;
  const visibility = privacy_(body.privacy || user.defaultPrivacy);
  const root = driveFolder_('');
  const safeTitle = title.replace(/[^\w\s-]/g, '').trim() || 'Lagalag Book';
  const folder = root.createFolder('Lagalag_' + uuid_().slice(0, 10) + '_' + safeTitle);
  const bookId = 'BK_' + uuid_().slice(0, 12).toUpperCase();
  const shareToken = uuid_() + uuid_();
  const now = new Date().toISOString();
  const pageTable = table_(spreadsheet, 'Pages');
  const bookTable = table_(spreadsheet, 'Books');
  const madeFiles = [];
  const pageRecords = [];
  let totalBytes = 0;
  try {
    pages.forEach(function (page, index) {
      const dataUrl = String(page.dataUrl || '');
      const match = dataUrl.match(/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/);
      if (!match) throw new Error('A page could not be prepared.');
      const mimeType = match[1] === 'jpeg' ? 'image/jpeg' : 'image/png';
      const extension = match[1] === 'jpeg' ? 'jpg' : 'png';
      const estimatedBytes = Math.floor(match[2].length * 0.75);
      totalBytes += estimatedBytes;
      if (estimatedBytes > APP.MAX_PAGE_BYTES || totalBytes > 25000000) {
        throw new Error('These pages are too large to send. Try making two smaller books.');
      }
      const pageNumber = index + 1;
      const blob = Utilities.newBlob(
        Utilities.base64Decode(match[2]),
        mimeType,
        'page_' + ('000' + pageNumber).slice(-3) + '.' + extension
      );
      const file = folder.createFile(blob);
      madeFiles.push(file);
      const imageUrl = 'https://lh3.googleusercontent.com/d/' + file.getId() + '=w1240';
      pageRecords.push({
        pageId: 'PG_' + uuid_().slice(0, 12).toUpperCase(),
        bookId: bookId,
        pageNumber: pageNumber,
        fileId: file.getId(),
        imageUrl: imageUrl,
        createdAt: now
      });
    });
    setFolderVisibility_(folder, madeFiles, visibility === 'PUBLIC');
    pageRecords.forEach(function (record) { append_(pageTable, record); });
    append_(bookTable, {
      bookId: bookId,
      ownerId: user.userId,
      ownerUsername: user.Username,
      ownerName: user.FullName,
      title: title,
      category: String(body.category || 'Travel').slice(0, 32),
      coverUrl: pageRecords.length ? pageRecords[0].imageUrl : '',
      folderId: folder.getId(),
      pageCount: pageRecords.length,
      privacy: visibility,
      updatedAt: now,
      shareToken: shareToken
    });
  } catch (error) {
    madeFiles.forEach(function (file) {
      try { file.setTrashed(true); } catch (cleanupError) {
        console.error('Could not clean up an incomplete upload: ' + cleanupError.message);
      }
    });
    try { folder.setTrashed(true); } catch (cleanupError) {
      console.error('Could not remove the incomplete book folder: ' + cleanupError.message);
    }
    throw error;
  }
  return {
    ok: true,
    bookId: bookId,
    totalPages: pageRecords.length,
    shareUrlSuffix: '?book=' + encodeURIComponent(bookId) + '&focus=1&token=' + encodeURIComponent(shareToken)
  };
}

function handleUpdateBookPrivacy_(body) {
  const auth = requireUser_(body);
  const visibility = String(body.privacy || '').toUpperCase();
  if (['PUBLIC', 'FRIENDS', 'ONLY_ME'].indexOf(visibility) < 0) throw new Error('Invalid visibility setting.');
  const spreadsheet = auth.spreadsheet;
  const books = table_(spreadsheet, 'Books');
  const rowNumber = rowIndex_(books, 'bookId', body.bookId);
  if (rowNumber < 0) throw new Error('Book not found.');
  const book = object_(books.headers, books.rows[rowNumber - 2]);
  if (String(book.ownerId) !== String(auth.user.userId)) throw new Error('You cannot change this book.');
  const folder = DriveApp.getFolderById(String(book.folderId));
  const files = [];
  const pages = rowsAsObjects_(table_(spreadsheet, 'Pages'));
  pages.filter(function (page) { return String(page.bookId) === String(body.bookId); })
    .forEach(function (page) { files.push(DriveApp.getFileById(String(page.fileId))); });
  if (book.pdfFileId) files.push(DriveApp.getFileById(String(book.pdfFileId)));
  setFolderVisibility_(folder, files, visibility === 'PUBLIC');
  write_(books, rowNumber, 'privacy', visibility);
  write_(books, rowNumber, 'updatedAt', new Date().toISOString());
  return { ok: true };
}

function handleDeleteBook_(body) {
  const auth = requireUser_(body);
  const spreadsheet = auth.spreadsheet;
  const books = table_(spreadsheet, 'Books');
  const rowNumber = rowIndex_(books, 'bookId', body.bookId);
  if (rowNumber < 0) throw new Error('Book not found.');
  const book = object_(books.headers, books.rows[rowNumber - 2]);
  if (String(book.ownerId) !== String(auth.user.userId)) throw new Error('You cannot delete this book.');
  DriveApp.getFolderById(String(book.folderId)).setTrashed(true);
  const pages = table_(spreadsheet, 'Pages');
  for (let index = pages.rows.length - 1; index >= 0; index -= 1) {
    if (String(pages.rows[index][pages.headers.indexOf('bookId')]) === String(body.bookId)) {
      pages.sheet.deleteRow(index + 2);
    }
  }
  books.sheet.deleteRow(rowNumber);
  return { ok: true };
}

function handleReactBook_(body) {
  const bookId = String(body.bookId || '');
  const emoji = String(body.emoji || '');
  if (!bookId || ['❤️', '⭐', '🔥'].indexOf(emoji) < 0) throw new Error('Choose a valid book reaction.');
  const spreadsheet = getDb_();
  const books = table_(spreadsheet, 'Books');
  const bookRow = rowIndex_(books, 'bookId', bookId);
  if (bookRow < 0) throw new Error('Book not found.');
  const book = object_(books.headers, books.rows[bookRow - 2]);
  const auth = body.sessionToken ? requireUser_(body) : null;
  const validShare = body.shareToken && constantTimeEqual_(String(body.shareToken), String(book.shareToken || ''));
  if (!auth && privacy_(book.privacy) !== 'PUBLIC' && !validShare) throw new Error('Sign in to react to this book.');
  const actor = auth
    ? String(auth.user.Username)
    : 'guest-' + hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(body.visitorId || uuid_()))).slice(0, 16);
  const reactions = table_(spreadsheet, 'BookReactions');
  const match = reactions.rows.findIndex(function (row) {
    return String(row[reactions.headers.indexOf('bookId')]) === bookId &&
      String(row[reactions.headers.indexOf('username')]).toLowerCase() === actor.toLowerCase() &&
      String(row[reactions.headers.indexOf('emoji')]) === emoji;
  });
  let toggledOff = false;
  if (match >= 0) {
    reactions.sheet.deleteRow(match + 2);
    toggledOff = true;
  } else {
    append_(reactions, {
      reactionId: 'RCT_' + uuid_().slice(0, 12).toUpperCase(),
      bookId: bookId,
      username: actor,
      emoji: emoji,
      createdAt: new Date().toISOString()
    });
    if (String(book.ownerUsername).toLowerCase() !== actor.toLowerCase()) {
      addNotification_(spreadsheet, book.ownerUsername, actor, 'BOOK_REACTION', 'New book reaction',
        '@' + actor + ' reacted ' + emoji + ' to "' + String(book.title) + '".', bookId);
    }
  }
  return { ok: true, toggledOff: toggledOff, reactions: reactionsSummaryForBook_(spreadsheet, bookId) };
}

function reactionsSummaryForBook_(spreadsheet, bookId) {
  const summary = { total: 0, counts: {}, reactedBy: [] };
  rowsAsObjects_(table_(spreadsheet, 'BookReactions')).forEach(function (row) {
    if (String(row.bookId) !== String(bookId)) return;
    const emoji = String(row.emoji);
    summary.total += 1;
    summary.counts[emoji] = (summary.counts[emoji] || 0) + 1;
  });
  return summary;
}

function handleGetFriendsFeed_(body) {
  const auth = requireUser_(body);
  const spreadsheet = auth.spreadsheet;
  const friends = friendIds_(spreadsheet, auth.user.userId);
  const users = rowsAsObjects_(table_(spreadsheet, 'Users'));
  const friendInfo = users.filter(function (user) { return friends.has(String(user.userId)); }).map(publicUser_);
  const reactions = reactionsMap_(spreadsheet);
  const books = rowsAsObjects_(table_(spreadsheet, 'Books')).filter(function (book) {
    return friends.has(String(book.ownerId)) && ['PUBLIC', 'FRIENDS'].indexOf(privacy_(book.privacy)) >= 0;
  }).map(function (book) { return bookObject_(book, reactions, false); }).reverse();
  return { ok: true, friends: friendInfo, books: books };
}

function handleAddFriend_(body) {
  const auth = requireUser_(body);
  const spreadsheet = auth.spreadsheet;
  const friendUsername = String(body.friendUsername || '').trim().toLowerCase();
  if (!/^[a-z0-9_.-]{3,24}$/.test(friendUsername)) throw new Error('Enter a valid friend username.');
  const users = rowsAsObjects_(table_(spreadsheet, 'Users'));
  const friend = users.find(function (user) { return String(user.Username).toLowerCase() === friendUsername; });
  if (!friend) throw new Error('That username was not found.');
  if (String(friend.userId) === String(auth.user.userId)) throw new Error('You cannot add yourself.');
  const friendTable = table_(spreadsheet, 'Friends');
  if (friendIds_(spreadsheet, auth.user.userId).has(String(friend.userId))) throw new Error('You are already connected.');
  append_(friendTable, {
    pairId: 'FR_' + uuid_().slice(0, 12).toUpperCase(),
    userId: auth.user.userId,
    friendId: friend.userId,
    status: 'ACCEPTED',
    createdAt: new Date().toISOString()
  });
  addNotification_(spreadsheet, friend.Username, auth.user.Username, 'FRIEND_ADDED', 'New friend',
    '@' + auth.user.Username + ' added you as a friend.', auth.user.userId);
  return { ok: true, friend: publicUser_(friend) };
}

function handleUpdateSettings_(body) {
  const auth = requireUser_(body);
  const user = auth.user;
  const allowed = ['PUBLIC', 'FRIENDS', 'ONLY_ME'];
  if (body.defaultPrivacy && allowed.indexOf(String(body.defaultPrivacy).toUpperCase()) < 0) {
    throw new Error('Invalid default visibility.');
  }
  if (body.displayName !== undefined) {
    const name = String(body.displayName).trim();
    if (!name || name.length > 60) throw new Error('Display name must be 1–60 characters.');
    write_(auth.users, auth.row, 'FullName', name);
  }
  if (body.email !== undefined) {
    const email = String(body.email).trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Enter a valid email address.');
    write_(auth.users, auth.row, 'Email', email);
  }
  if (body.birthday !== undefined) write_(auth.users, auth.row, 'Birthday', String(body.birthday));
  if (body.defaultPrivacy) write_(auth.users, auth.row, 'defaultPrivacy', String(body.defaultPrivacy).toUpperCase());
  if (typeof body.soundEnabled === 'boolean') write_(auth.users, auth.row, 'soundEnabled', body.soundEnabled);
  write_(auth.users, auth.row, 'UpdatedTs', new Date().toISOString());
  return { ok: true };
}

function addNotification_(spreadsheet, recipient, actor, type, title, message, targetId) {
  const notifications = table_(spreadsheet, 'Notifications');
  append_(notifications, {
    notifId: 'NTF_' + uuid_().slice(0, 12).toUpperCase(),
    recipientUsername: String(recipient || '').toLowerCase(),
    actorUsername: String(actor || 'system').toLowerCase(),
    type: String(type || 'INFO'),
    title: String(title || 'Notification').slice(0, 100),
    message: String(message || '').slice(0, 300),
    targetId: String(targetId || ''),
    isRead: false,
    createdAt: new Date().toISOString()
  });
}

function handleGetNotifications_(body) {
  const auth = requireUser_(body);
  const username = String(auth.user.Username).toLowerCase();
  const notifications = rowsAsObjects_(table_(auth.spreadsheet, 'Notifications'))
    .filter(function (item) { return String(item.recipientUsername).toLowerCase() === username; })
    .reverse()
    .slice(0, 100)
    .map(function (item) {
      return {
        notifId: String(item.notifId),
        title: String(item.title),
        message: String(item.message),
        type: String(item.type),
        targetId: String(item.targetId),
        isRead: item.isRead === true || String(item.isRead).toUpperCase() === 'TRUE',
        createdAt: String(item.createdAt)
      };
    });
  return { ok: true, notifications: notifications, unreadCount: notifications.filter(function (item) { return !item.isRead; }).length };
}

function handleMarkNotificationsRead_(body) {
  const auth = requireUser_(body);
  const notifications = table_(auth.spreadsheet, 'Notifications');
  let updated = 0;
  notifications.rows.forEach(function (row, index) {
    const item = object_(notifications.headers, row);
    if (String(item.recipientUsername).toLowerCase() !== String(auth.user.Username).toLowerCase()) return;
    if (body.notifId && String(item.notifId) !== String(body.notifId)) return;
    write_(notifications, index + 2, 'isRead', true);
    updated += 1;
  });
  return { ok: true, updated: updated };
}

function jsonResponse_(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}
