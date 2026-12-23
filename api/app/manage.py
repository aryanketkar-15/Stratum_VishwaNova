"""Create a user or change a password: python -m app.manage <username> <role> [plant name]"""
import getpass
import sys

from . import auth, db, demo

if __name__ == "__main__":
    if len(sys.argv) < 3 or sys.argv[2] not in demo.USERS:
        sys.exit(f"{__doc__}\nRoles: {', '.join(demo.USERS)}")
    username, role, plant = sys.argv[1], sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else None
    if role == "plant" and not plant:
        sys.exit("A plant user needs the plant name.")
    password = getpass.getpass("New password (10+ characters): ")
    if len(password) < 10:
        sys.exit("Too short.")
    with db.connect() as conn:
        conn.execute(db.SCHEMA)
        conn.execute("INSERT INTO users (username, password, role, plant) VALUES (%s,%s,%s,%s) ON CONFLICT (username) "
                     "DO UPDATE SET password=EXCLUDED.password, role=EXCLUDED.role, plant=EXCLUDED.plant",
                     (username, auth.hash_password(password), role, plant))
    print(f"Saved {username} ({role})")
