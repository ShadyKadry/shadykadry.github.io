// Saves the app's data, and says so when that fails. The browser gives all the
// apps on this site about 5 MB together; when it's full, a save throws, and
// without this the change would look saved but be gone after a reload.
// This file is the same in every app.

/** Runs save(); shows or clears the warning. Returns whether it worked. */
export function safeSave(save) {
  const shown = document.getElementById('save-alert');
  try {
    save();
    shown?.remove();
    return true;
  } catch (err) {
    console.error('Not saved', err);
    if (!shown) {
      const el = document.createElement('div');
      el.id = 'save-alert';
      el.className = 'sync-alert';
      el.setAttribute('role', 'alert');
      el.textContent = 'Your last change isn’t saved: this browser’s storage is full. Export a backup under Settings before you close this page.';
      document.getElementById('app').before(el);
    }
    return false;
  }
}
