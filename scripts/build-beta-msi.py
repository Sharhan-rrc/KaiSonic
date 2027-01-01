"""Build the private, per-user Windows x64 beta installer from the verified ZIP.
Requires the Windows Python 3.12 msilib module. Never reads a listener profile.
"""
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import json, os, uuid, msilib as m
from msilib import schema, sequence

root = Path(__file__).resolve().parents[1]
version = json.loads((root/'package.json').read_text())['version']
basename = f'KaiSonic-Private-Beta-{version}-Windows-x64'
dest = root/(basename+'.msi')
if not m.AMD64 or dest.exists():
    raise SystemExit('Use x64 Python and a new output filename')
os.environ['TMP'] = os.environ['TEMP'] = str(root/'.runtime'/'tmp')
def guid(label):
    return '{'+str(uuid.uuid5(uuid.NAMESPACE_URL,'com.kaisonic.desktop/beta/'+label)).upper()+'}'

files = [
    ('Player','KaiSonic.exe','KAISONIC.EXE'),
    ('Loader','WebView2Loader.dll','WV2LOAD.DLL'),
    ('Guide','START HERE.txt','START.TXT'),
    ('Feedback','TESTING AND FEEDBACK.txt','FEEDBACK.TXT'),
    ('License','LICENSE.txt','LICENSE.TXT'),
    ('Notices','THIRD-PARTY NOTICES.txt','NOTICES.TXT'),
]

def build(folder):
    package=folder/'setup.msi'
    db=m.init_database(str(package),schema,'KaiSonic Private Beta',guid('product/'+version),version,'Sharhan Kaji')
    def add(table,*rows):
        m.add_data(db,table,list(rows))
    for table in ['InstallExecuteSequence','InstallUISequence','AdminExecuteSequence','AdminUISequence','AdvtExecuteSequence']:
        entries=[row for row in getattr(sequence,table) if row[2]>0]
        if table.startswith('Install'):
            entries=[(action,condition,250 if action=='LaunchConditions' else 1501 if action=='RemoveExistingProducts' else n)
                     for action,condition,n in entries]
        add(table,*entries)
    add('Property',('UpgradeCode',guid('upgrade')),('DefaultUIFont','Body'),('ARPPRODUCTICON','KaiSonic.ico'),
        ('SecureCustomProperties','EARLIERBETA;LATERBETA'),('ARPNOMODIFY','1'),('INSTALLLEVEL','1'))
    add('Upgrade',(guid('upgrade'),None,version,None,1,None,'EARLIERBETA'),
        (guid('upgrade'),version,None,None,2,None,'LATERBETA'))
    add('LaunchCondition',('Installed OR NOT LATERBETA','A newer KaiSonic beta is already installed.'),
        ('Installed OR VersionNT64','KaiSonic needs 64-bit Windows.'))
    add('Directory',('TARGETDIR',None,'SourceDir'),('LocalAppDataFolder','TARGETDIR','.'),
        ('AppsDir','LocalAppDataFolder','Programs'),('INSTALLDIR','AppsDir','KAIBETA|KaiSonic Beta'),
        ('ProgramMenuFolder','TARGETDIR','.'))
    add('Feature',('Main',None,'KaiSonic','Music player and guides',1,1,'INSTALLDIR',0))
    add('Icon',('KaiSonic.ico',m.Binary(str(root/'src-tauri/icons/icon.ico'))))
    cab=m.CAB('KaiFiles')
    with ZipFile(root/(basename+'.zip')) as source:
        if set(source.namelist())!={f[1] for f in files}:
            raise ValueError('Unexpected ZIP contents')
        for key,name,short in files:
            data=source.read(name)
            if key in ('Player','Loader') and data!=(root/'src-tauri/target/release'/name).read_bytes():
                raise ValueError('Stale release files')
            actual=folder/name
            actual.write_bytes(data)
            seq,_=cab.append(str(actual),name,key)
            add('Component',(key,guid('component/'+key),'INSTALLDIR',256,None,key))
            add('FeatureComponents',('Main',key))
            add('File',(key,key,short+'|'+name,len(data),version+'.0' if key=='Player' else None,None,512,seq))
    add('Component',('Launch',guid('component/launch'),'ProgramMenuFolder',260,None,'BetaVersion'))
    add('Registry',('BetaVersion',1,r'Software\KaiSonic\Beta','Version',version,'Launch'))
    add('FeatureComponents',('Main','Launch'))
    add('Shortcut',('LaunchApp','ProgramMenuFolder','KAIBETA|KaiSonic Beta','Launch','[#Player]',None,
                    'Open KaiSonic',None,'KaiSonic.ico',0,1,'INSTALLDIR'))
    add('TextStyle',('Body','Segoe UI',9,None,0),('Heading','Segoe UI',16,None,1))
    add('InstallUISequence',('Welcome','NOT Installed',1250),('Done','NOT REMOVE',-1))
    dlg=m.Dialog(db,'Welcome',50,50,355,206,3,'KaiSonic Setup','Install','Install','Cancel')
    dlg.text('Title',19,14,316,26,3,'{\\Heading}KaiSonic  /  Private Beta')
    dlg.text('Intro',20,51,311,37,3,'Install version [ProductVersion] for this Windows account. Open KaiSonic Beta from the Start menu after setup.')
    dlg.text('Path',20,91,311,31,3,'[INSTALLDIR]')
    dlg.text('Note',20,130,311,32,3,'Requires Microsoft Edge WebView2 Runtime. Your music stays in its original folders. Close KaiSonic before updating.')
    dlg.line('Divider',0,165,355,1)
    dlg.pushbutton('Install',188,175,72,21,3,'&Install','Cancel').event('EndDialog','Return')
    dlg.pushbutton('Cancel',266,175,72,21,3,'Cancel','Install').event('EndDialog','Exit')
    done=m.Dialog(db,'Done',50,50,330,132,3,'KaiSonic Setup','Close','Close','Close')
    done.text('Title',17,12,292,27,3,'{\\Heading}KaiSonic is ready')
    done.text('Intro',18,47,290,36,3,'Open KaiSonic Beta from Start, then choose your audio files or explore Discover.')
    done.pushbutton('Close',239,96,72,21,3,'&Finish','Close').event('EndDialog','Return')
    cab.commit(db)
    db.Commit()
    return package

with TemporaryDirectory(dir=root/'.runtime') as temp:
    package=build(Path(temp))
    package.rename(dest)
    print(dest)
