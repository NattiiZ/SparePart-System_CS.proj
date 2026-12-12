"""Dump all public tables' data as INSERT statements (FK-safe order)."""
import os, sys, datetime
import psycopg
from psycopg import sql
from dotenv import load_dotenv
from psycopg.types.json import Jsonb
def adapt(v):
    if isinstance(v, dict) or (isinstance(v, list) and any(isinstance(x, (dict, list)) for x in v)):
        return Jsonb(v)
    return v

load_dotenv(os.path.join(os.path.dirname(__file__), "..", "backend", ".env"))
url = os.environ["DATABASE_URL"].replace("postgresql+psycopg://", "postgresql://")
out = sys.argv[1]

with psycopg.connect(url) as conn, conn.cursor() as cur:
    cur.execute("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename")
    tables = [r[0] for r in cur.fetchall()]
    cur.execute("""
        SELECT tc.table_name, ccu.table_name FROM information_schema.table_constraints tc
        JOIN information_schema.constraint_column_usage ccu ON tc.constraint_name=ccu.constraint_name
        WHERE tc.constraint_type='FOREIGN KEY' AND tc.table_schema='public'""")
    deps = {t: set() for t in tables}
    for child, parent in cur.fetchall():
        if child != parent and parent in deps:
            deps[child].add(parent)
    order, seen = [], set()
    def visit(t):
        if t in seen: return
        seen.add(t)
        for p in sorted(deps[t]): visit(p)
        order.append(t)
    for t in tables: visit(t)

    with open(out, "w", encoding="utf-8") as f:
        f.write(f"-- Data backup {datetime.datetime.now():%Y-%m-%d %H:%M}\n")
        f.write("BEGIN;\nSET session_replication_role = replica;\n\n")
        for t in order:
            cur.execute(sql.SQL("SELECT * FROM {}").format(sql.Identifier(t)))
            cols = [d.name for d in cur.description]
            rows = cur.fetchall()
            f.write(f"-- {t}: {len(rows)} rows\n")
            collist = ", ".join(f'"{c}"' for c in cols)
            for r in rows:
                vals = ", ".join(sql.Literal(adapt(v)).as_string(conn) for v in r)
                f.write(f'INSERT INTO "{t}" ({collist}) VALUES ({vals}) ON CONFLICT DO NOTHING;\n')
            print(f"{t}: {len(rows)}")
            f.write("\n")
        # reset sequences
        cur.execute("""SELECT s.relname, t.relname, a.attname FROM pg_class s
            JOIN pg_depend d ON d.objid=s.oid JOIN pg_class t ON d.refobjid=t.oid
            JOIN pg_attribute a ON a.attrelid=t.oid AND a.attnum=d.refobjsubid
            WHERE s.relkind='S'""")
        for seq, t, c in cur.fetchall():
            f.write(f"SELECT setval('\"{seq}\"', COALESCE((SELECT MAX(\"{c}\") FROM \"{t}\"), 1));\n")
        f.write("\nSET session_replication_role = DEFAULT;\nCOMMIT;\n")
