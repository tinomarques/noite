#!/bin/zsh
# Installs noite into every installed Vivaldi version: builds dist/noite.js, copies it next to window.html and loads it
# from there. Re-run after each Vivaldi update (updates replace the versioned folder). `--uninstall` reverts it.
# Needs the App Management permission (System Settings › Privacy & Security) for the app running this script.
# The mod also edits two Vivaldi settings that uninstalling leaves as they are: Vivaldi's own bindings for the shortcuts
# it takes over are removed (restore in Settings › Keyboard), and new tabs open last (Settings › Tabs › New Tab Position).
set -e
cd ${0:a:h}
[[ $1 == --uninstall ]] || node dev.mjs
for dir in /Applications/Vivaldi.app/Contents/Frameworks/Vivaldi\ Framework.framework/Versions/*/Resources/vivaldi; do
  perl -0pi -e 's#\s*<script src="noite.js"></script>##' "$dir/window.html"
  if [[ $1 == --uninstall ]]; then rm -f "$dir/noite.js"; echo "Removed from $dir"; continue; fi
  cp dist/noite.js "$dir/noite.js"
  perl -0pi -e 's#</body>#  <script src="noite.js"></script>\n</body>#' "$dir/window.html"
  echo "Installed into $dir (restart Vivaldi)"
done
