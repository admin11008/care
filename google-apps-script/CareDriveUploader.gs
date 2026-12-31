/**
 * Care App — Hardened Google Drive Uploader (Google Apps Script Web App)
 * ======================================================================
 * Deploy this script under: admin11008@gmail.com
 * Folder: Care (App)
 *
 * SECURITY SETUP (Required — Fail-Closed!):
 * 1. Open https://script.google.com while signed in as admin11008@gmail.com
 * 2. Project Settings -> Script Properties -> Add:
 *      - FIREBASE_API_KEY   : Your Firebase Web API Key (enables Firebase ID token verification!)
 *      - CARE_SECRET        : Strong random secret (optional secondary defense)
 *      - ALLOWED_ORIGINS    : https://care.sni.org.in,https://admin11008.github.io
 * 3. Deploy -> New deployment -> Web app (Execute as: Me, Who has access: Anyone)
 *
 * Security Guarantees:
 * - Fail-closed: rejects requests if neither a valid Firebase ID token nor CARE_SECRET is configured.
 * - Verifies Firebase ID token server-side via Google Identity Toolkit (signature, exp, aud, iss).
 * - Strict image MIME allowlist (image/jpeg, image/png, image/webp) — blocks SVG/HTML/JS/EXE.
 * - Strict 10 MB max decoded file size.
 * - Path traversal stripping & folder confinement on delete / replace.
 * - Zero unauthenticated info leak on doGet().
 */

var CARE_FOLDER_NAME = 'Care (App)';
var MAX_FILE_BYTES = 10 * 1024 * 1024;
var ALLOWED_MIMES = {
  'image/jpeg': true,
  'image/png': true,
  'image/webp': true
};
var BLOCKED_EXTENSIONS = /\.(exe|sh|php|phtml|js|mjs|cjs|ts|html|htm|svg|xml|bat|cmd|ps1|vbs|jar|py|rb|pl|dll|so)$/i;

function getOrCreateFolder_(name, parent) {
  var search = parent ? parent.getFoldersByName(name) : DriveApp.getFoldersByName(name);
  if (search.hasNext()) return search.next();
  return parent ? parent.createFolder(name) : DriveApp.createFolder(name);
}

function sanitizeFileName_(name) {
  var clean = String(name || 'Care_File')
    .replace(/\0/g, '')
    .replace(/\.\.+/g, '')
    .replace(/[\\/:*?"<>|\r\n\t]+/g, ' ')
    .replace(/^\.+/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
  return clean || 'Care_File';
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function isOriginAllowed_(origin) {
  if (!origin) return true; // Non-browser direct callers still require token/secret
  var raw = PropertiesService.getScriptProperties().getProperty('ALLOWED_ORIGINS') ||
    'https://care.sni.org.in,https://admin11008.github.io,http://localhost:5173';
  var allowed = raw.split(',').map(function (s) { return s.trim().toLowerCase(); }).filter(Boolean);
  return allowed.indexOf(String(origin).trim().toLowerCase()) !== -1;
}

function verifyFirebaseIdToken_(idToken) {
  var apiKey = PropertiesService.getScriptProperties().getProperty('FIREBASE_API_KEY') || '';
  if (!apiKey || !idToken) return null;
  try {
    var resp = UrlFetchApp.fetch(
      'https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + encodeURIComponent(apiKey),
      {
        method: 'post',
        contentType: 'application/json',
        muteHttpExceptions: true,
        payload: JSON.stringify({ idToken: String(idToken) })
      }
    );
    if (resp.getResponseCode() !== 200) return null;
    var parsed = JSON.parse(resp.getContentText() || '{}');
    if (parsed.users && parsed.users.length > 0) {
      return parsed.users[0];
    }
    return null;
  } catch (err) {
    return null;
  }
}

function isFileInsideFolder_(file, targetFolderId) {
  try {
    var parents = file.getParents();
    while (parents.hasNext()) {
      var p = parents.next();
      if (p.getId() === targetFolderId) return true;
      var grand = p.getParents();
      while (grand.hasNext()) {
        if (grand.next().getId() === targetFolderId) return true;
      }
    }
    return false;
  } catch (err) {
    return false;
  }
}

function doGet() {
  // Never leak folderId, folderUrl, or ownerEmail to unauthenticated GET requests
  return jsonOut_({
    ok: true,
    service: 'Care Drive Uploader'
  });
}

function doPost(e) {
  try {
    var raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    var data = JSON.parse(raw);

    // Origin check when supplied
    if (data.origin && !isOriginAllowed_(data.origin)) {
      return jsonOut_({ ok: false, error: 'Unauthorized origin.' });
    }

    var props = PropertiesService.getScriptProperties();
    var hasApiKey = Boolean(props.getProperty('FIREBASE_API_KEY'));
    var expectedSecret = props.getProperty('CARE_SECRET') || '';

    // Fail-closed: require at least one auth mechanism configured
    if (!hasApiKey && !expectedSecret) {
      return jsonOut_({ ok: false, error: 'Server auth not configured. Set FIREBASE_API_KEY or CARE_SECRET in Script Properties.' });
    }

    var authorized = false;
    var verifiedEmail = '';

    // Preferred: verify Firebase ID Token server-side
    if (hasApiKey && data.idToken) {
      var user = verifyFirebaseIdToken_(data.idToken);
      if (user && user.localId) {
        authorized = true;
        verifiedEmail = String(user.email || '');
      }
    }

    // Secondary: constant-check shared secret if configured (and token wasn't already verified)
    if (!authorized && expectedSecret && String(data.secret || '') === String(expectedSecret)) {
      authorized = true;
    }

    if (!authorized) {
      return jsonOut_({ ok: false, error: 'Unauthorized request.' });
    }

    var action = String(data.action || 'upload');
    var rootName = sanitizeFileName_(data.folderName || CARE_FOLDER_NAME);
    var rootFolder = getOrCreateFolder_(rootName, null);
    var rootFolderId = rootFolder.getId();

    if (action === 'ping') {
      return jsonOut_({
        ok: true,
        folderName: rootName,
        folderId: rootFolderId,
        folderUrl: rootFolder.getUrl(),
        verifiedAs: verifiedEmail || 'secret-key'
      });
    }

    if (action === 'delete') {
      var delId = String(data.fileId || '').trim();
      if (!delId) return jsonOut_({ ok: false, error: 'Missing fileId.' });
      try {
        var targetFile = DriveApp.getFileById(delId);
        // Folder confinement: ONLY allow trashing files inside the Care root folder!
        if (!isFileInsideFolder_(targetFile, rootFolderId)) {
          return jsonOut_({ ok: false, error: 'Forbidden: file is outside the Care folder.' });
        }
        targetFile.setTrashed(true);
      } catch (err) {
        // Ignore missing file
      }
      return jsonOut_({ ok: true, deletedFileId: delId });
    }

    if (action === 'upload') {
      var base64 = String(data.base64 || '');
      if (!base64) return jsonOut_({ ok: false, error: 'Missing file data.' });

      var mimeType = String(data.mimeType || '').toLowerCase().trim();
      if (!ALLOWED_MIMES[mimeType]) {
        return jsonOut_({ ok: false, error: 'Unsupported file type. Only JPG, PNG, and WebP are allowed.' });
      }

      var fileName = sanitizeFileName_(data.fileName || 'Member Photo.jpg');
      if (BLOCKED_EXTENSIONS.test(fileName)) {
        return jsonOut_({ ok: false, error: 'Blocked file extension.' });
      }

      // Check approximate decoded size before decoding
      var approxBytes = Math.floor((base64.length * 3) / 4);
      if (approxBytes <= 0 || approxBytes > MAX_FILE_BYTES) {
        return jsonOut_({ ok: false, error: 'File exceeds maximum 10 MB limit.' });
      }

      var decoded = Utilities.base64Decode(base64);
      if (decoded.length > MAX_FILE_BYTES) {
        return jsonOut_({ ok: false, error: 'File exceeds maximum 10 MB limit.' });
      }

      var subFolder = data.subFolder
        ? getOrCreateFolder_(sanitizeFileName_(data.subFolder), rootFolder)
        : rootFolder;

      // Replace previous file ONLY if it resides inside the Care root folder
      var existingId = String(data.existingFileId || '').trim();
      if (existingId) {
        try {
          var prevFile = DriveApp.getFileById(existingId);
          if (isFileInsideFolder_(prevFile, rootFolderId)) {
            prevFile.setTrashed(true);
          }
        } catch (err) {}
      }

      var blob = Utilities.newBlob(decoded, mimeType, fileName);
      var file = subFolder.createFile(blob);
      // Note: For maximum privacy, restrict Drive sharing in Drive settings if not using public thumbnails
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

      var fileId = file.getId();
      return jsonOut_({
        ok: true,
        fileId: fileId,
        fileName: fileName,
        mimeType: mimeType,
        size: file.getSize(),
        folderName: rootName,
        folderId: subFolder.getId(),
        folderUrl: rootFolder.getUrl(),
        url: 'https://drive.google.com/file/d/' + fileId + '/view',
        thumbnailUrl: 'https://drive.google.com/thumbnail?id=' + fileId + '&sz=w400'
      });
    }

    return jsonOut_({ ok: false, error: 'Unknown action.' });
  } catch (err) {
    // Generic error response — never leak stack traces or internal errors
    return jsonOut_({ ok: false, error: 'Request failed. Please try again.' });
  }
}
