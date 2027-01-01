from pathlib import Path
import zipfile, re, json, hashlib, tempfile
root=Path(__file__).resolve().parents[1]
work=root/'.runtime'
name='KaiSonic-Private-Beta-0.3.0-Windows-x64'
out=root/(name+'.zip')
release=root/'src-tauri/target/release'
docs={'START HERE.txt':"""KaiSonic  |  Private Beta 0.3.0  |  Windows x64
Created by Sharhan Kaji (Kaiser)

Thanks for trying KaiSonic. Try listening as you normally would, then send
your thoughts to the person who shared this beta with you.

GET STARTED
If you used the MSI, launch KaiSonic Beta from Start and go to step 3.
For a portable copy, keep a separate data folder for each installation.

1. Right-click the ZIP and choose Extract All. Pick a new folder you can
   write to, such as a KaiSonic folder under Documents.
2. Keep KaiSonic.exe and WebView2Loader.dll together. Open KaiSonic.exe
   from the extracted folder. No developer tools or account are needed.
3. Select Choose audio files or Add music, or My Music > Add folders
   to remember a folder. Start a song and try the Themes page.

This beta is unsigned. Windows may show an unknown publisher warning.
Only use a copy from someone you trust. If blocked, leave security
settings on and report the exact message. If WebView2 Runtime is missing,
get the Evergreen Runtime from Microsoft, then restart KaiSonic.
https://developer.microsoft.com/microsoft-edge/webview2/

WHAT TO EXPECT
Local playback works offline. Online discovery needs an internet connection
and sends searches to the selected providers. A suggested song may only
have a catalog link. Smart Detect compares clips with imported tracks.
Only record with permission from everyone who could be heard.

KEEP YOUR DATA
The app creates KaiSonic Data next to the executable. Keep this folder
private. It contains preferences, local file references, history and caches.
Your music stays in its original location. For a new beta, close KaiSonic,
back up KaiSonic Data and replace the app files, keeping your data folder.
For the installed edition use Windows Settings > Apps to uninstall.
Uninstalling keeps your KaiSonic Data folder.
There is no automatic updater. To share the beta, send the original ZIP.

See TESTING AND FEEDBACK.txt for a five-minute listening test.
""",
'TESTING AND FEEDBACK.txt':"""KaiSonic  |  Private Beta 0.3.0  |  Listener checklist

Try the welcome screen and tell us what you would do first. What took too many clicks?

[ ] Add your own tracks and play, pause, skip and seek.
[ ] Favorite a song. Make a playlist, add a track and pin it on Home.
[ ] Use the three-dot menu to play a song next and check the queue.
[ ] Try two themes. Minimize and return using the compact controls.
[ ] Search My Music in Discover. Try All sources if you are online.
[ ] Optional. In Smart Detect, choose a short clip of an imported track.
[ ] Close and reopen. Check your playlist, favorites and theme.

Copy the lines below into a message to the person who sent the ZIP.
Do not send your library folder, private recordings or personal file paths.

Windows version and audio device
What I liked most
What was confusing
Steps to repeat a problem
What I expected
What happened instead
One thing I would change
""", 'LICENSE.txt':(root/'LICENSE').read_text(encoding='utf-8-sig')}
import subprocess
(work/'beta-notices.txt').write_text(subprocess.check_output(['cargo','tree','--locked','--offline','--manifest-path',str(root/'src-tauri/Cargo.toml'),'--prefix','none','--edges','normal','--format','{p}|{l}'],text=True),encoding='utf8')
notes=['KaiSonic 0.3.0  |  Third-party components','Microsoft Edge WebView2 Loader  |  Microsoft Corporation','https://developer.microsoft.com/microsoft-edge/webview2/']
def add(label,d):
 notes.append('\n'+'='*68+'\n'+label)
 for f in sorted(d.iterdir()):
  if f.is_file() and re.match(r'^(licen[cs]e|notice|copyright|unlicense|copying)([._-].*)?$',f.name,re.I):
   notes.append(f.name+'\n'+f.read_text(encoding='utf-8-sig',errors='replace'))
for pkg in ['react','react-dom','lucide-react','scheduler']:
 d=root/'node_modules'/pkg
 obj=json.loads((d/'package.json').read_text())
 add(pkg+' '+obj['version']+' | '+obj['license'],d)
for line in sorted(set((work/'beta-notices.txt').read_text(encoding='utf-8-sig').replace(' (*)','').splitlines())):
 if line.startswith('kaisonic '):continue
 m=re.match(r'([\w-]+) v([^ |]+)',line)
 if not m or ':\\' in line:raise ValueError(line)
 add(line,work/'vendor'/(m[1]+'-'+m[2]))
docs['THIRD-PARTY NOTICES.txt']='\n'.join(notes)
files={k:v.replace('\r\n','\n').replace('\n','\r\n').encode('utf8') for k,v in docs.items()}
for f in ['KaiSonic.exe','WebView2Loader.dll']:
 files[f]=(release/f).read_bytes()
with zipfile.ZipFile(out,'x',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
 for k,v in files.items():z.writestr(k,v)
with zipfile.ZipFile(out) as z:
 assert z.testzip() is None and set(z.namelist())==set(files)
 assert all(z.read(k)==v for k,v in files.items())
 print(z.namelist(),out.stat().st_size,hashlib.sha256(out.read_bytes()).hexdigest())
