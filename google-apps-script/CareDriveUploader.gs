/**
 * Care App — Google Drive Uploader (Google Apps Script Web App)
 * =============================================================
 * Deploy this script under: admin11008@gmail.com
 * Folder: Care (App)
 *
 * Setup (one-time, ~1 minute):
 * 1. Open https://script.google.com while signed in as admin11008@gmail.com
 * 2. Click "New project", name it "Care Drive Uploader", paste this entire file.
 * 3. (Optional) Change SECRET_KEY below to your own private key (must match Admin -> Drive Storage).
 * 4. Click "Deploy" -> "New deployment" -> Type: "Web app"
 *    - Execute as: Me (admin11008@gmail.com)
 *    - Who has access: Anyone
 * 5. Authorize permissions & copy the Web App URL (ends with /exec).
 * 6. Paste the URL + Secret Key inside Care App -> Admin -> Drive Storage -> Save & Test.
 */

var CARE_FOLDER_NAME = 'Care (App)';
var SECRET_KEY = ''; // Set a custom secret key here AND in Care Admin -> Drive Storage (recommended!)

function getOrCreateFolder_(name, parent) {
  var search = parent ? parent.getFoldersByName(name) : DriveApp.getFoldersByName(name);
  if (search.hasNext()) {
    return search.next();
  }
  return parent ? parent.createFolder(name) : DriveApp.createFolder(name);
}

function sanitizeFileName_(name) {
  return String(name || 'Care_File')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140) || 'Care_File';
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  var folder = getOrCreateFolder_(CARE_FOLDER_NAME, null);
  return jsonOut_({
    ok: true,
    service: 'Care Drive Uploader',
    folderName: CARE_FOLDER_NAME,
    folderId: folder.getId(),
    folderUrl: folder.getUrl()
  });
}

function doPost(e) {
  try {
    var raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    var data = JSON.parse(raw);

    var expectedSecret = PropertiesService.getScriptProperties().getProperty('CARE_SECRET') || SECRET_KEY;
    if (expectedSecret && String(data.secret || '') !== String(expectedSecret)) {
      return jsonOut_({ ok: false, error: 'Unauthorized: Secret key mismatch.' });
    }

    var action = String(data.action || 'upload');
    var rootName = sanitizeFileName_(data.folderName || CARE_FOLDER_NAME);
    var rootFolder = getOrCreateFolder_(rootName, null);

    if (action === 'ping') {
      return jsonOut_({
        ok: true,
        folderName: rootName,
        folderId: rootFolder.getId(),
        folderUrl: rootFolder.getUrl(),
        ownerEmail: Session.getEffectiveUser().getEmail()
      });
    }

    if (action === 'delete') {
      var delId = String(data.fileId || '').trim();
      if (!delId) return jsonOut_({ ok: false, error: 'Missing fileId.' });
      try {
        DriveApp.getFileById(delId).setTrashed(true);
      } catch (err) {
        // Already deleted/missing — ignore
      }
      return jsonOut_({ ok: true, deletedFileId: delId });
    }

    if (action === 'upload') {
      var base64 = String(data.base64 || '');
      if (!base64) return jsonOut_({ ok: false, error: 'Missing file data (base64).' });

      var mimeType = String(data.mimeType || 'image/jpeg');
      var fileName = sanitizeFileName_(data.fileName || 'Member Photo.jpg');
      var subFolder = data.subFolder ? getOrCreateFolder_(sanitizeFileName_(data.subFolder), rootFolder) : rootFolder;

      // Replace previous file for the same member so Drive stays clean
      var existingId = String(data.existingFileId || '').trim();
      if (existingId) {
        try {
          DriveApp.getFileById(existingId).setTrashed(true);
        } catch (err) {
          // Ignore if old file was already removed
        }
      }

      var decoded = Utilities.base64Decode(base64);
      var blob = Utilities.newBlob(decoded, mimeType, fileName);
      var file = subFolder.createFile(blob);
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

    return jsonOut_({ ok: false, error: 'Unknown action: ' + action });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}
