"""Reject a stale or mismatched public VSIX artifact without repackaging in CI."""
from pathlib import Path
import json
import zipfile
import xml.etree.ElementTree as ET

root = Path(__file__).resolve().parents[1]
extension = root / "extension"
manifest = json.loads((extension / "package.json").read_text())
package = root / "client/public" / f"{manifest['name']}-{manifest['version']}.vsix"
with zipfile.ZipFile(package) as archive:
    assert archive.testzip() is None
    contents = set(archive.namelist())
    expected = {"[Content_Types].xml", "extension.vsixmanifest", "extension/package.json", "extension/readme.md"}
    expected.update(f"extension/{p.relative_to(extension).as_posix()}" for p in (extension / "src").rglob("*.js"))
    assert contents == expected, contents ^ expected
    packaged_manifest = json.loads(archive.read("extension/package.json"))
    assert packaged_manifest == manifest
    for path in (extension / "src").rglob("*.js"):
        assert archive.read(f"extension/{path.relative_to(extension).as_posix()}") == path.read_bytes(), path
    identity = ET.fromstring(archive.read("extension.vsixmanifest")).find(".//{*}Identity")
    assert identity is not None
    assert identity.attrib["Id"] == manifest["name"]
    assert identity.attrib["Version"] == manifest["version"]
    assert identity.attrib["Publisher"] == manifest["publisher"]
print(f"Verified {package.name}: all runtime sources and manifest match.")
