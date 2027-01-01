"""Read the embedded Windows manifest as data, without executing the app."""
from pathlib import Path
from ctypes import WinDLL, c_void_p, c_wchar_p, c_uint, string_at
from xml.etree import ElementTree as XML
dll = WinDLL('kernel32',use_last_error=True)
def bind(name,returns,*args):
    fn=getattr(dll,name)
    fn.argtypes=args
    fn.restype=returns
    return fn
load=bind('LoadLibraryExW',c_void_p,c_wchar_p,c_void_p,c_uint)
find=bind('FindResourceW',c_void_p,c_void_p,c_void_p,c_void_p)
size=bind('SizeofResource',c_uint,c_void_p,c_void_p)
read=bind('LoadResource',c_void_p,c_void_p,c_void_p)
lock=bind('LockResource',c_void_p,c_void_p)
free=bind('FreeLibrary',c_uint,c_void_p)
root=Path(__file__).resolve().parents[1]
for profile in ['debug','release']:
    path=root/'src-tauri'/'target'/profile/'kaisonic.exe'
    handle=load(str(path),None,2)
    assert handle, path
    try:
        resource=find(handle,1,24)
        assert resource, 'Missing Windows executable manifest'
        contents=string_at(lock(read(handle,resource)),size(handle,resource))
        xml=XML.fromstring(contents.rstrip(b'\0'))
        dependencies=[e.attrib for e in xml.iter() if e.tag.endswith('assemblyIdentity')]
        assert any(d.get('name')=='Microsoft.Windows.Common-Controls' and d.get('version')=='6.0.0.0' for d in dependencies)
        print(profile,'PASS embedded manifest, Common Controls 6')
    finally:
        free(handle)
