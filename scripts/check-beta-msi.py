"""Test the MSI's administrative image without installing on this PC."""
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import os, json, subprocess, msilib
root=Path(__file__).resolve().parents[1]
version=json.loads((root/'package.json').read_text())['version']
base=root/f'KaiSonic-Private-Beta-{version}-Windows-x64'
msi=Path(str(base)+'.msi')
db=msilib.OpenDatabase(str(msi),msilib.MSIDBOPEN_READONLY)
def rows(query):
    view=db.OpenView(query)
    view.Execute(None)
    values=[]
    while True:
        row=view.Fetch()
        if not row:break
        values.append(row.GetString(1))
    view.Close()
    return values
assert rows("SELECT `Value` FROM `Property` WHERE `Property`='ProductVersion'")==[version]
assert rows('SELECT `Target` FROM `Shortcut`')==['[#Player]']
assert len(rows('SELECT `File` FROM `File`'))==6
assert not rows('SELECT `Action` FROM `CustomAction`')
del db
log=root/'.runtime'/'v3-admin-image.log'
with TemporaryDirectory(dir=root/'.runtime') as folder:
    command=[str(Path(os.environ['SystemRoot'])/'System32'/'msiexec.exe'),'/a',str(msi),'/qn','/norestart','TARGETDIR='+folder,'/L*v',str(log)]
    result=subprocess.run(command,timeout=150)
    if result.returncode:
        raise SystemExit(f'MSI administrative extraction failed ({result.returncode}). See {log}')
    with ZipFile(str(base)+'.zip') as archive:
        for name in archive.namelist():
            matches=list(Path(folder).rglob(name))
            assert len(matches)==1 and matches[0].read_bytes()==archive.read(name),name
print('PASS Windows Installer extracted all six files byte-for-byte. Version and Start menu target checked.')
