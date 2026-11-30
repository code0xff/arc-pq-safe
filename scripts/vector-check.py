"""Verify the captured Arc fixture with an independent OpenSSL 3.5+ implementation."""
import json
import subprocess
import tempfile
from pathlib import Path
v = json.loads(Path("probe-result.json").read_text())
with tempfile.TemporaryDirectory() as directory:
    root = Path(directory)
    for name in ("message", "publicKey", "signature"):
        value = bytes.fromhex(v[name][2:])
        if name == "publicKey":
            # RFC 9909 SubjectPublicKeyInfo, id-slh-dsa-sha2-128s, absent parameters.
            value = bytes.fromhex("3030300b0609608648016503040314032100") + value
        (root / name).write_bytes(value)
    subprocess.run(["openssl","pkeyutl","-verify","-rawin","-pubin","-keyform","DER",
                    "-inkey",root/"publicKey","-in",root/"message","-sigfile",root/"signature"],check=True)
