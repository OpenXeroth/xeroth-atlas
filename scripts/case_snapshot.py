"""Transfer the case database between portable SQL and the authenticated Atlas writer."""

import gzip
import sqlite3

SCHEMA = """SELECT type,name,tbl_name,sql FROM sqlite_master
WHERE sql IS NOT NULL AND substr(tbl_name,1,7) != 'sqlite_'
AND tbl_name != '__miniflare_do_name' AND substr(tbl_name,1,4) != '_cf_' AND substr(tbl_name,1,14) != 'catalogue_fts_'
ORDER BY type,name"""


def identifier(name):
    return '"' + name.replace('"', '""') + '"'


def read_sql(packed):
    with sqlite3.connect(":memory:") as db:
        db.row_factory = sqlite3.Row
        db.executescript(gzip.decompress(packed).decode())
        schema = [dict(r) for r in db.execute(SCHEMA)]
        data = {
            item["name"]: [
                dict(row)
                for row in db.execute(
                    "SELECT * FROM " + identifier(item["name"]) + " ORDER BY rowid"
                )
            ]
            for item in schema
            if item["type"] == "table" and item["name"] != "catalogue_fts"
        }
    return dict(schema=schema, data=data)


def write_sql(snapshot):
    schema = snapshot["schema"]
    lines = [item["sql"] + ";" for item in schema if item["type"] == "table"]
    with sqlite3.connect(":memory:") as db:
        for name, rows in snapshot["data"].items():
            for row in rows:
                values = [
                    (
                        "CAST(X'" + v.encode().hex() + "' AS TEXT)"
                        if isinstance(v, str) and "\0" in v
                        else db.execute("SELECT quote(?)", (v,)).fetchone()[0]
                    )
                    for v in row.values()
                ]
                lines.append(
                    "INSERT INTO "
                    + identifier(name)
                    + " ("
                    + ",".join(map(identifier, row))
                    + ") VALUES ("
                    + ",".join(values)
                    + ");"
                )
    lines.append("INSERT INTO catalogue_fts(catalogue_fts) VALUES('rebuild');")
    lines.extend(item["sql"] + ";" for item in schema if item["type"] != "table")
    packed = gzip.compress("\n".join(lines).encode(), mtime=0)
    if read_sql(packed) != snapshot:
        raise ValueError("Case recovery differs from the writer snapshot")
    return packed


if __name__ == "__main__":
    import argparse
    import zipfile

    from native_operator import call

    parser = argparse.ArgumentParser(
        description="Restore and verify cases in an empty Atlas case writer"
    )
    parser.add_argument("--config", required=True)
    parser.add_argument("--recovery", required=True, help="Private desk-recovery.zip")
    args = parser.parse_args()
    with zipfile.ZipFile(args.recovery) as recovery:
        source = read_sql(recovery.read("cases.sql.gz"))
    receipt = call(args.config, "cases-migrate", source)
    if call(args.config, "cases-backup") != source:
        raise RuntimeError("Restored case writer differs from the recovery copy")
    print("Verified case data and schema", receipt["digest"])
