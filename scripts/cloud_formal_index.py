"""Build a name index from the exact Git blobs of a published Formalpedia export."""

import gzip
import hashlib
import io
import json
from pathlib import Path
import re
import sqlite3
import sys
import tempfile
from urllib.parse import urlencode
from urllib.request import Request, urlopen

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from atlas.formalpedia import RAW, check_uuid, fetch, formal_path, stream_blob, tree

ORIGIN = "https://atlas.xeroth.ai"
ROUTE = "/internal/formal-index/"
BUCKET = "aether-xeroth-atlas-public-formal-index"


def packed(value):
    return json.dumps(value,ensure_ascii=False,separators=(",",":")).encode()


def encode(row,env):
    uid=check_uuid(row["id"])
    if row["env"]!=env or row["url"]!="https://prove2.me/theorems/"+uid:
        raise ValueError("Environment or theorem identity mismatch")
    group="Definitions" if row["status"]=="Definition" else "Theorems"
    path=formal_path(row["statement_path"],env,group,uid)
    proofs=[]
    for sol in row["solutions"]:
        original,exported=sol["sha256"],sol.get("exported_sha256",sol["sha256"])
        if not all(re.fullmatch(r"[0-9a-f]{64}",h) for h in (original,exported)):
            raise ValueError("Invalid solution digest")
        sid=check_uuid(sol["id"])
        if sol["url"]!="https://prove2.me/submissions/"+sid:
            raise ValueError("Invalid solution URL")
        proofs.append([sid,original,exported,formal_path(sol["path"],env,"Solutions",uid),sol["status"],sol["proof_type"],sol["author"]])
    return [row["theorem_name"],env,uid,row["status"],path,proofs]


def build(snapshot,upload):
    root=tree(snapshot)
    with fetch(f"{RAW}/{snapshot}/MANIFEST.json") as r:
        raw=r.read()
    expected=hashlib.sha1(f"blob {len(raw)}\0".encode()+raw,usedforsecurity=False).hexdigest()
    if expected!=root["MANIFEST.json"]["sha"]:
        raise ValueError("Manifest Git blob differs")
    manifest=json.loads(raw)
    envs=tree(root["envs"]["sha"])
    blocks,parts=[],[]
    part=io.BytesIO()
    def flush_part():
        payload=part.getvalue()
        h=hashlib.sha256(payload).hexdigest()
        upload("parts/"+h,payload)
        parts.append(h)
        part.seek(0)
        part.truncate()
    with tempfile.TemporaryDirectory() as tmp, sqlite3.connect(Path(tmp)/"items.db") as db:
        db.execute("CREATE TABLE items(name TEXT,env TEXT,id TEXT,body BLOB,PRIMARY KEY(name,env),UNIQUE(env,id)) WITHOUT ROWID")
        total=0
        for env in manifest["environments"]:
            tag=env["dir"]
            objects=tree(envs[tag]["sha"])
            # Ordered by number: index-1000 follows index-999, not index-100.
            shards=sorted((n for n in objects if re.fullmatch(r"index-[0-9]{3,}\.jsonl",n)),key=lambda n:int(n[6:-6]))
            counts=[0,0,0]
            for ordinal,name in enumerate(shards):
                if int(name[6:-6])!=ordinal: raise ValueError("Missing index shard")
                for source in stream_blob(snapshot,f"envs/{tag}/{name}",objects[name]):
                    with db:
                        for line in source:
                            item=encode(json.loads(line),tag)
                            counts[int(item[3]=="Definition")]+=1
                            counts[2]+=len(item[5])
                            db.execute("INSERT INTO items VALUES(?,?,?,?)",(item[0],tag,item[2],packed(item)))
            if counts!=[env["theorems"],env["definitions"],env["solutions"]]: raise ValueError("Export counts differ")
            print(json.dumps({"env":tag,"verified":counts}),flush=True)
            total+=sum(counts[:2])
        cursor=db.execute("SELECT name,body FROM items ORDER BY name,env")
        while rows:=cursor.fetchmany(192):
            data=gzip.compress(b"\n".join(row[1] for row in rows),compresslevel=3,mtime=0)
            blocks.append([rows[0][0],rows[-1][0],len(parts),part.tell(),len(data),hashlib.sha256(data).hexdigest()])
            part.write(data)
            if part.tell()>=6*1024*1024:flush_part()
        if part.tell():flush_part()
    result={"snapshot":snapshot,"total":total,"environments":manifest["environments"],"blocks":blocks,"parts":parts}
    upload("manifests/"+snapshot,packed(result))
    return {"snapshot":snapshot,"records":total,"blocks":len(blocks),"parts":len(parts)}


def main():
    from google.cloud import storage
    from google.api_core.exceptions import PreconditionFailed
    bucket=storage.Client().bucket(BUCKET)
    with fetch(ORIGIN+"/api/v1/imports/formalpedia") as r: snap=json.load(r)["latest_export"]["snapshot"]
    if not re.fullmatch(r"[0-9a-f]{40}",snap):raise ValueError("Invalid observed snapshot")
    metadata="http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity?"
    with urlopen(Request(metadata+urlencode({"audience":ORIGIN+ROUTE}),headers={"Metadata-Flavor":"Google"}),timeout=15) as r:
        token=r.read().decode()
    headers={"Authorization":"Bearer "+token,"User-Agent":"Xeroth-Atlas-Formal-Index/1"}
    if bucket.blob("published/"+snap).exists():
        print(json.dumps({"already_published":snap}));return
    def upload(key,data):
        blob=bucket.blob(key)
        try:blob.upload_from_string(data,if_generation_match=0)
        except PreconditionFailed:
            if hashlib.sha256(blob.download_as_bytes()).digest()!=hashlib.sha256(data).digest():raise ValueError("Index object conflict")
        with urlopen(Request(ORIGIN+ROUTE+key,headers=headers,data=data,method="POST"),timeout=120) as r:r.read()
    receipt=build(snap,upload)
    try:bucket.blob("published/"+snap).upload_from_string(packed(receipt),if_generation_match=0)
    except PreconditionFailed:pass
    print(json.dumps(receipt),flush=True)


if __name__=="__main__":
    main()
